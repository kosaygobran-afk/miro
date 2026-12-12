import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { runInNewContext } from "node:vm";
import { randomUUID, timingSafeEqual } from "node:crypto";
import ts from "typescript";

async function loadWorker({
  batchSize = "2",
  budgetMs = "45000",
  operationBudgetMs = "20000",
  clockStep = 0,
  jobs = [],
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
  let now = 0;
  let offset = 0;
  let adminCreated = false;
  const admin = {
    async rpc(name, args) {
      if (name === "commerce_expire_intents") return { data: 0, error: null };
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
  const imports = {
    "node:crypto": { randomUUID, timingSafeEqual },
    "@/lib/supabase/admin": {
      createAdminClient: () => {
        adminCreated = true;
        return admin;
      },
    },
    "@/lib/commerce/checkout-service": {
      reconcileAttempt: async (_attemptId, signal) => {
        operationSignals.push(signal);
        if (jobs[offset - 1]?.slow) {
          // AbortSignal.timeout alone does not keep Node 22 running. Model
          // an outstanding request that would complete if never canceled.
          await delay(1_000, undefined, { signal });
        }
        return { state: "captured" };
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
    AbortSignal,
    Date: {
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
    adminCreated: () => adminCreated,
  };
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
  const response = await worker.get(
    new Request("https://miro.example/api/commerce/jobs", {
      headers: { authorization: `Bearer ${"a".repeat(32)}` },
    }),
  );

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
});

test("worker stops claiming when the invocation budget is reached", async () => {
  const worker = await loadWorker({
    jobs: [job("a"), job("b")],
    budgetMs: "100",
    clockStep: 45,
  });
  const response = await worker.get(
    new Request("https://miro.example/api/commerce/jobs", {
      headers: { authorization: `Bearer ${"a".repeat(32)}` },
    }),
  );

  assert.deepEqual(
    { ...response.body },
    { claimed: 1, completed: 1, deferred: 0 },
  );
  assert.equal(worker.claims.length, 1);
});

test("worker aborts a slow active reconciliation and defers its lease", async () => {
  const worker = await loadWorker({
    jobs: [{ ...job("slow"), slow: true }],
    operationBudgetMs: "1",
  });
  const response = await worker.get(
    new Request("https://miro.example/api/commerce/jobs", {
      headers: { authorization: `Bearer ${"a".repeat(32)}` },
    }),
  );

  assert.deepEqual(
    { ...response.body },
    { claimed: 1, completed: 0, deferred: 1 },
  );
  assert.equal(worker.operationSignals.length, 1);
  assert.equal(worker.operationSignals[0].reason?.name, "TimeoutError");
  assert.equal(worker.finishes[0].p_success, false);
  assert.equal(worker.finishes[0].p_error_code, "effect_outcome_unknown");
});

test("unauthorized invocation fails before creating the privileged client", async () => {
  const worker = await loadWorker();
  const response = await worker.get(
    new Request("https://miro.example/api/commerce/jobs"),
  );

  assert.equal(response.status, 401);
  assert.equal(worker.adminCreated(), false);
});
