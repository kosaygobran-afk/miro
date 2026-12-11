import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { createClient } from "@supabase/supabase-js";
import ts from "typescript";

async function loadModule(path, imports, globals = {}) {
  const source = await readFile(
    new URL(`../../src/lib/${path}.ts`, import.meta.url),
    "utf8",
  );
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {};
  runInNewContext(compiled, {
    exports,
    require: (name) => imports[name],
    ...globals,
  });
  return exports;
}

test("a lost draft upload acknowledgement aborts I/O and retry registers the same immutable object", async () => {
  const id = "ee760000-0000-4000-8000-000000000001";
  const key = `documents/${id}/fixture-hash-fixture-template-a4.pdf`;
  const storagePath = `/storage/v1/object/commerce-private/${key}`;
  const pdfBytes = Buffer.from("%PDF-synthetic draft artifact");
  const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const started = Promise.withResolvers();
  let object;
  let artifact;
  let abortedUploads = 0;
  let uploadRequests = 0;
  let reads = 0;
  let registrations = 0;
  const document = {
    id,
    state: "draft",
    document_type: "proforma",
    created_at: "2026-12-01T12:00:00.123456+00:00",
    business_snapshot: { legal_name: "Synthetic document fixture" },
  };
  const transport = await loadModule(
    "supabase/fetch",
    {},
    {
      AbortSignal,
      DOMException,
      Request,
      async fetch(input, init) {
        const { pathname } = new URL(input);
        if (pathname === "/rest/v1/fiscal_documents")
          return Response.json([document]);
        if (pathname === "/rest/v1/fiscal_document_artifacts")
          return Response.json(artifact ? [artifact] : []);
        if (pathname === storagePath && init.method === "POST") {
          uploadRequests++;
          assert.equal(new Headers(init.headers).get("x-upsert"), "false");
          if (object)
            return Response.json(
              { message: "Object already exists" },
              { status: 409 },
            );
          object = Buffer.from(init.body);
          started.resolve();
          // Simulate Storage committing the immutable object before the caller
          // receives any HTTP response. Only the real installed client's fetch
          // signal can terminate this waiting upload.
          await new Promise((_, reject) => {
            const abort = () => {
              clearTimeout(timer);
              abortedUploads++;
              reject(init.signal.reason);
            };
            const timer = setTimeout(() => {
              init.signal.removeEventListener("abort", abort);
              reject(new Error("Upload did not receive the job cancellation"));
            }, 500);
            if (init.signal.aborted) abort();
            else init.signal.addEventListener("abort", abort, { once: true });
          });
        }
        if (pathname === storagePath && init.method === "GET") {
          reads++;
          return new Response(object, {
            headers: { "Content-Type": "application/pdf" },
          });
        }
        if (pathname === "/rest/v1/rpc/commerce_register_document_artifact") {
          registrations++;
          const { p_payload: payload } = JSON.parse(init.body);
          assert.equal(payload.storage_key, key);
          assert.equal(payload.sha256, hash(pdfBytes));
          assert.equal(payload.byte_size, pdfBytes.length);
          artifact = {
            id: "artifact-fixture",
            sha256: payload.sha256,
            storage_key: key,
          };
          return Response.json(artifact);
        }
        throw new Error(`Unexpected request ${init.method} ${pathname}`);
      },
    },
  );
  const admin = await loadModule(
    "supabase/admin",
    {
      "@supabase/supabase-js": { createClient },
      "./fetch": transport,
    },
    {
      AbortSignal,
      Request,
      process: {
        env: {
          NEXT_PUBLIC_SUPABASE_URL: "https://outbox.example.invalid",
          SUPABASE_SECRET_KEY: "sb_secret_outbox_fixture",
        },
      },
    },
  );
  const service = await loadModule("commerce/document-service", {
    "@/lib/supabase/admin": admin,
    "./http": {
      checkRpcError: (error) => {
        if (error) throw error;
      },
    },
    "./attachments": { COMMERCE_PRIVATE_BUCKET: "commerce-private" },
    "./documents/paper-artwork": { PAPER_TEMPLATE_VERSION: "fixture-template" },
    "./documents/renderer": {
      renderDraftDocument: async () => ({
        pdfBytes,
        sourceHash: "fixture-hash",
      }),
      pdfSha256: hash,
    },
  });

  const caller = new AbortController();
  const first = service.persistDraftArtifact(id, "a4", caller.signal);
  await Promise.race([started.promise, first]);
  caller.abort(new DOMException("Worker budget elapsed", "TimeoutError"));
  await assert.rejects(first, { name: "TimeoutError" });
  assert.equal(abortedUploads, 1);
  assert.equal(registrations, 0);
  assert.equal(transport.isSupabaseUnavailable(), false);

  const retrySignal = new AbortController().signal;
  assert.deepEqual(
    await service.persistDraftArtifact(id, "a4", retrySignal),
    artifact,
  );
  assert.deepEqual(
    await service.persistDraftArtifact(id, "a4", retrySignal),
    artifact,
  );
  assert.equal(uploadRequests, 2);
  assert.equal(reads, 1);
  assert.equal(registrations, 1);
});
