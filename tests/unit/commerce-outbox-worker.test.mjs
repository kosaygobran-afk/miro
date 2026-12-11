import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { randomUUID, timingSafeEqual } from "node:crypto";
import ts from "typescript";

function waitForCancellation(signal) {
  return new Promise((_, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      reject(new Error("The operation never received its deadline"));
    }, 500);
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
}

async function loadWorker({
  batchSize = "2",
  budgetMs = "45000",
  operationBudgetMs = "20000",
  clockStep = 0,
  jobs = [],
  slowRpc,
  onReconcile,
} = {}) {
  const source = await readFile(
    new URL("../../src/app/api/commerce/jobs/route.ts", import.meta.url),
    "utf8",
  );
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {};
  const claims = [];
  const finishes = [];
  const operationSignals = [];
  const effects = [];
  const rpcCalls = [];
  const timeouts = [];
  let now = 0;
  let offset = 0;
  let adminCreated = false;
  const admin = {
    rpc(name, args) {
      return {
        async abortSignal(signal) {
          rpcCalls.push({ name, args, signal });
          if (name === slowRpc) await waitForCancellation(signal);
          if (name === "commerce_expire_intents")
            return { data: 0, error: null };
          if (name === "commerce_claim_outbox") {
            claims.push(args);
            const job = jobs[offset++];
            return { data: job ? [job] : [], error: null };
          }
          if (name === "commerce_finish_outbox") {
            finishes.push(args);
            return {
              data: { state: args.p_success ? "done" : "pending" },
              error: null,
            };
          }
          throw new Error(`Unexpected RPC ${name}`);
        },
      };
    },
  };
  const imports = {
    "node:crypto": { randomUUID, timingSafeEqual },
    "@/lib/supabase/admin": {
      createAdminClient: () => {
        adminCreated = true;
        return admin;
      },
    },
    "@/lib/commerce/checkout-service": {
      reconcileAttempt: async (attemptId, signal) => {
        operationSignals.push(signal);
        onReconcile?.();
        const job = jobs[offset - 1];
        if (job?.slow) await waitForCancellation(signal);
        effects.push(attemptId);
        return { state: job.state ?? "captured" };
      },
    },
    "@/lib/commerce/refund-service": {
      reconcileRefund: async () => ({ state: "succeeded" }),
    },
    "@/lib/commerce/document-service": {
      persistDraftArtifact: async () => ({}),
    },
    "@/lib/commerce/http": {
      CommerceError: class CommerceError extends Error {
        constructor(code, status = 400) {
          super(code);
          this.code = code;
          this.status = status;
        }
      },
      commerceFailure: (error) => ({ status: error.status ?? 503 }),
      commerceJson: (body) => ({ status: 200, body }),
      checkRpcError(error) {
        if (error) throw new Error("rpc_failed");
      },
    },
  };
  runInNewContext(compiled, {
    exports,
    require: (name) => imports[name],
    process: {
      env: {
        COMMERCE_JOB_AUTH_SECRET: "a".repeat(32),
        COMMERCE_JOBS_BATCH_SIZE: batchSize,
        COMMERCE_JOBS_BUDGET_MS: budgetMs,
        COMMERCE_JOB_OPERATION_BUDGET_MS: operationBudgetMs,
      },
    },
    Buffer,
    AbortSignal: {
      any: (signals) => AbortSignal.any(signals),
      timeout(ms) {
        timeouts.push(ms);
        return AbortSignal.timeout(ms);
      },
    },
    performance: {
      now() {
        const value = now;
        now += clockStep;
        return value;
      },
    },
  });
  return {
    get: exports.GET,
    claims,
    finishes,
    operationSignals,
    effects,
    rpcCalls,
    timeouts,
    adminCreated: () => adminCreated,
  };
}

function workerRequest(signal) {
  return new Request("https://miro.example/api/commerce/jobs", {
    headers: { authorization: `Bearer ${"a".repeat(32)}` },
    signal,
  });
}

function job(id) {
  return {
    id,
    lease_token: `lease-${id}`,
    effect_type: "payment.query",
    aggregate_id: id,
    payload: { attempt_id: id },
  };
}

test("worker claims and finishes one job at a time up to its configured cap", async () => {
  const worker = await loadWorker({ jobs: [job("a"), job("b"), job("c")] });
  const response = await worker.get(workerRequest());

  assert.deepEqual(
    { ...response.body },
    { claimed: 2, completed: 2, deferred: 0 },
  );
  assert.equal(worker.claims.length, 2);
  assert.deepEqual(
    worker.claims.map((claim) => claim.p_limit),
    [1, 1],
  );
  assert.equal(worker.finishes.length, 2);
  assert.equal(worker.claims[0].p_worker_id, worker.claims[1].p_worker_id);
  assert.deepEqual(
    worker.rpcCalls.map(({ name }) => name),
    [
      "commerce_expire_intents",
      "commerce_claim_outbox",
      "commerce_finish_outbox",
      "commerce_claim_outbox",
      "commerce_finish_outbox",
    ],
  );
});

test("worker stops claiming when the invocation budget is reached", async () => {
  const worker = await loadWorker({
    jobs: [job("a"), job("b")],
    budgetMs: "100",
    clockStep: 30,
  });
  const response = await worker.get(workerRequest());

  assert.deepEqual(
    { ...response.body },
    { claimed: 1, completed: 1, deferred: 0 },
  );
  assert.equal(worker.claims.length, 1);
});

test("large settings retain the work, active-operation and lease-finalization limits", async () => {
  const worker = await loadWorker({
    jobs: Array.from({ length: 11 }, (_, index) => job(String(index))),
    batchSize: "1000",
    budgetMs: "500000",
    operationBudgetMs: "500000",
  });
  const response = await worker.get(workerRequest());

  assert.deepEqual(
    { ...response.body },
    { claimed: 10, completed: 10, deferred: 0 },
  );
  assert.equal(worker.timeouts[0], 50_000);
  assert.deepEqual(
    worker.timeouts.slice(1),
    Array.from({ length: 10 }, () => [30_000, 5_000]).flat(),
  );
  assert.ok(
    worker.claims.every(({ p_lease_seconds }) => p_lease_seconds === 120),
  );
});

test("worker aborts a slow active reconciliation and defers its lease", async () => {
  const worker = await loadWorker({
    jobs: [{ ...job("slow"), slow: true }],
    operationBudgetMs: "1",
  });
  const response = await worker.get(workerRequest());

  assert.deepEqual(
    { ...response.body },
    { claimed: 1, completed: 0, deferred: 1 },
  );
  assert.equal(worker.operationSignals.length, 1);
  assert.equal(worker.operationSignals[0].aborted, true);
  assert.deepEqual(worker.effects, []);
  assert.equal(worker.finishes[0].p_success, false);
  assert.equal(worker.finishes[0].p_error_code, "effect_outcome_unknown");
});

test("batch deadline cancels an active operation and stops further claims", async () => {
  const worker = await loadWorker({
    jobs: [{ ...job("slow"), slow: true }, job("untouched")],
    budgetMs: "15",
    operationBudgetMs: "30000",
  });
  const response = await worker.get(workerRequest());

  assert.deepEqual(
    { ...response.body },
    { claimed: 1, completed: 0, deferred: 1 },
  );
  assert.equal(worker.operationSignals[0].aborted, true);
  assert.deepEqual(worker.effects, []);
  assert.equal(worker.claims.length, 1);
  assert.equal(worker.finishes[0].p_lease_token, "lease-slow");
  assert.equal(worker.rpcCalls.at(-1).signal.aborted, false);
});

test("an interrupted scheduler still defers its known lease with a fresh signal", async () => {
  const caller = new AbortController();
  const worker = await loadWorker({
    jobs: [{ ...job("interrupted"), slow: true }, job("untouched")],
    onReconcile: () => caller.abort(),
  });
  const response = await worker.get(workerRequest(caller.signal));

  assert.deepEqual(
    { ...response.body },
    { claimed: 1, completed: 0, deferred: 1 },
  );
  assert.deepEqual(worker.effects, []);
  assert.equal(worker.claims.length, 1);
  assert.equal(worker.finishes[0].p_lease_token, "lease-interrupted");
  assert.equal(worker.operationSignals[0].aborted, true);
  assert.equal(worker.rpcCalls.at(-1).signal.aborted, false);
});

test("a timed-out claim has no known lease and starts no effect", async () => {
  const worker = await loadWorker({
    jobs: [job("unacknowledged")],
    budgetMs: "15",
    slowRpc: "commerce_claim_outbox",
  });
  const response = await worker.get(workerRequest());

  assert.equal(response.status, 503);
  assert.deepEqual(worker.effects, []);
  assert.deepEqual(worker.finishes, []);
  assert.equal(worker.rpcCalls.at(-1).name, "commerce_claim_outbox");
  assert.equal(worker.rpcCalls.at(-1).signal.aborted, true);
});

test("a nonterminal payment query remains deferred while the next job is processed", async () => {
  const worker = await loadWorker({
    jobs: [{ ...job("unknown"), state: "unknown" }, job("known")],
  });
  const response = await worker.get(workerRequest());

  assert.deepEqual(
    { ...response.body },
    { claimed: 2, completed: 1, deferred: 1 },
  );
  assert.equal(worker.finishes[0].p_success, false);
  assert.equal(worker.finishes[0].p_error_code, "payment_pending");
  assert.equal(worker.finishes[1].p_success, true);
});

test("unauthorized invocation fails before creating the privileged client", async () => {
  const worker = await loadWorker();
  const response = await worker.get(
    new Request("https://miro.example/api/commerce/jobs"),
  );

  assert.equal(response.status, 401);
  assert.equal(worker.adminCreated(), false);
});
