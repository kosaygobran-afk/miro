import { randomUUID, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { reconcileAttempt } from "@/lib/commerce/checkout-service";
import { reconcileRefund } from "@/lib/commerce/refund-service";
import { persistDraftArtifact } from "@/lib/commerce/document-service";
import {
  CommerceError,
  commerceFailure,
  commerceJson,
  checkRpcError,
} from "@/lib/commerce/http";

export const runtime = "nodejs";
export const maxDuration = 60;

// Keep a bounded window to return or defer the current lease after work stops.
const LEASE_FINALIZATION_MS = 5_000;

function boundedSetting(
  value: string | undefined,
  fallback: number,
  maximum: number,
) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0
    ? Math.min(parsed, maximum)
    : fallback;
}

export async function GET(request: Request) {
  try {
    // Two scheduler origins are accepted: an external runner presenting
    // COMMERCE_JOB_AUTH_SECRET, and Vercel Cron, which itself sends
    // `Authorization: Bearer ${CRON_SECRET}` when that variable is configured.
    const candidates = [
      process.env.COMMERCE_JOB_AUTH_SECRET,
      process.env.CRON_SECRET,
    ].filter(
      (value): value is string =>
        typeof value === "string" && value.length >= 32,
    );
    const presented = request.headers.get("authorization") ?? "";
    const authorized = candidates.some(
      (candidate) =>
        Buffer.byteLength(presented) ===
          Buffer.byteLength(`Bearer ${candidate}`) &&
        timingSafeEqual(
          Buffer.from(presented),
          Buffer.from(`Bearer ${candidate}`),
        ),
    );
    if (!authorized) throw new CommerceError("unauthorized", 401);
    request.signal.throwIfAborted();
    const batchSize = boundedSetting(
      process.env.COMMERCE_JOBS_BATCH_SIZE,
      5,
      10,
    );
    const budgetMs = boundedSetting(
      process.env.COMMERCE_JOBS_BUDGET_MS,
      45_000,
      50_000,
    );
    const operationBudgetMs = boundedSetting(
      process.env.COMMERCE_JOB_OPERATION_BUDGET_MS,
      20_000,
      30_000,
    );
    const deadline = performance.now() + budgetMs;
    const workSignal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(budgetMs),
    ]);
    const admin = createAdminClient();
    const expired = await admin
      .rpc("commerce_expire_intents", { p_limit: 500 })
      .abortSignal(workSignal);
    checkRpcError(expired.error);
    const workerId = randomUUID();
    let claimed = 0;
    let completed = 0;
    let deferred = 0;
    while (
      claimed < batchSize &&
      !workSignal.aborted &&
      performance.now() < deadline
    ) {
      // If the claim acknowledgement is lost, the lease expires in PostgreSQL.
      const claim = await admin
        .rpc("commerce_claim_outbox", {
          p_worker_id: workerId,
          p_limit: 1,
          p_lease_seconds: 120,
        })
        .abortSignal(workSignal);
      checkRpcError(claim.error);
      const jobs = Array.isArray(claim.data)
        ? claim.data
        : (claim.data?.rows ?? []);
      const job = jobs[0];
      if (!job) break;
      claimed++;
      let success = false;
      let code = "unsupported_effect";
      const beganAt = performance.now();
      const operationDeadline = Math.min(deadline, beganAt + operationBudgetMs);
      const operationSignal = AbortSignal.any([
        workSignal,
        AbortSignal.timeout(operationBudgetMs),
      ]);
      try {
        if (beganAt >= deadline)
          throw new CommerceError("worker_budget_exhausted", 503);
        operationSignal.throwIfAborted();
        if (job.effect_type === "payment.query") {
          const result = await reconcileAttempt(
            job.payload?.attempt_id ?? job.aggregate_id,
            operationSignal,
          );
          success = [
            "captured",
            "declined",
            "voided",
            "refunded",
            "partially_refunded",
          ].includes(result?.state);
          code = "payment_pending";
        } else if (job.effect_type === "payment.refund.reconcile") {
          const result = await reconcileRefund(
            job.payload?.refund_id ?? job.aggregate_id,
            operationSignal,
          );
          success = ["succeeded", "failed"].includes(result?.state);
          code = "refund_pending";
        } else if (
          job.effect_type === "document.render_preview" ||
          (job.effect_type === "document.create" &&
            job.aggregate_type === "fiscal_document")
        ) {
          await persistDraftArtifact(
            job.payload?.document_id ?? job.aggregate_id,
            "a4",
            operationSignal,
          );
          success = true;
        } else if (job.effect_type === "document.create") {
          const draftQuery = admin.rpc(
            "commerce_create_document_draft_for_order",
            { p_order_id: job.aggregate_id },
          );
          const draft = await draftQuery.abortSignal(operationSignal);
          checkRpcError(draft.error);
          success = true;
        }
        operationSignal.throwIfAborted();
        if (performance.now() >= operationDeadline)
          throw new CommerceError("effect_outcome_unknown", 503);
      } catch (error) {
        success = false;
        code =
          !operationSignal.aborted && error instanceof CommerceError
            ? error.code
            : "effect_outcome_unknown";
      }

      // A scheduler disconnect can abort work, but the current lease still
      // needs a separate, bounded finalization attempt with its original token.
      const remainingMs = Math.floor(
        deadline + LEASE_FINALIZATION_MS - performance.now(),
      );
      if (remainingMs <= 0)
        throw new CommerceError("worker_budget_exhausted", 503);
      const finished = await admin
        .rpc("commerce_finish_outbox", {
          p_outbox_id: job.id,
          p_lease_token: job.lease_token,
          p_success: success,
          p_error_code: success ? null : code,
        })
        .abortSignal(
          AbortSignal.timeout(Math.min(remainingMs, LEASE_FINALIZATION_MS)),
        );
      checkRpcError(finished.error);
      if (success) completed++;
      else deferred++;
    }
    return commerceJson({ claimed, completed, deferred });
  } catch (error) {
    return commerceFailure(error, "outbox_worker");
  }
}
