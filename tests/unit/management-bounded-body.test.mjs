import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = await readFile(
  new URL("../../src/app/api/management/_shared.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const exports = {};
runInNewContext(compiled, { exports, require: () => ({}) });

function request(body, headers = {}) {
  return new Request("http://127.0.0.1/upload", {
    method: "POST",
    headers,
    body,
    duplex: "half",
  });
}

test("bounded management body accepts payloads at the streaming limit", async () => {
  const body = await exports.readBoundedManagementBody(
    request(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("123"));
          controller.enqueue(new TextEncoder().encode("456"));
          controller.close();
        },
      }),
    ),
    6,
  );

  assert.equal(new TextDecoder().decode(body), "123456");
});

test("bounded management body rejects chunked payloads above the limit", async () => {
  await assert.rejects(
    exports.readBoundedManagementBody(
      request(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("1234"));
            controller.enqueue(new TextEncoder().encode("5678"));
            controller.close();
          },
        }),
      ),
      6,
    ),
    exports.ManagementBodyTooLargeError,
  );
});

test("bounded management body rejects an oversized declared length early", async () => {
  const body = new ReadableStream({
    pull(controller) {
      controller.enqueue(new TextEncoder().encode("x"));
    },
    cancel() {},
  });
  const upload = request(body, { "content-length": "100" });

  await assert.rejects(
    exports.readBoundedManagementBody(upload, 6),
    exports.ManagementBodyTooLargeError,
  );
  assert.equal(upload.bodyUsed, false);
});
