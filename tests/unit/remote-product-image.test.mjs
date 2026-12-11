import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import { BlockList, isIP } from "node:net";
import { PassThrough } from "node:stream";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = await readFile(
  new URL("../../src/lib/remote-product-image.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const maxBytes = 5 * 1024 * 1024;
const host = "media.example.invalid";
const address = "93.184.216.34";

function harness(dns, replies) {
  const exchanges = [];
  const resolved = [];
  const exports = {};
  const imports = {
    "node:net": { BlockList, isIP },
    "./image-safety": { PRODUCT_MEDIA_MAX_BYTES: maxBytes },
    "node:dns/promises": {
      async lookup(name) {
        resolved.push(name);
        return dns[name];
      },
    },
    "node:https": {
      request(url, options, receive) {
        const exchange = new EventEmitter();
        exchanges.push({ url: url.href, options });
        exchange.end = () => {
          const reply = replies.shift();
          const response = new PassThrough();
          response.statusCode = reply.status;
          response.headers = reply.headers;
          receive(response);
          if (!response.destroyed) response.end(reply.bytes);
        };
        return exchange;
      },
    },
  };
  runInNewContext(compiled, {
    exports,
    URL,
    Buffer,
    AbortSignal,
    require: (name) => imports[name],
  });
  return { ...exports, exchanges, resolved };
}

test("remote image import connects only to a validated pinned public address", async () => {
  const fixture = harness({ [host]: [{ address, family: 4 }] }, [
    {
      status: 200,
      headers: { "content-type": "image/png" },
      bytes: Buffer.from("fixture"),
    },
  ]);
  assert.equal(
    (
      await fixture.downloadProductImage(`https://${host}/fixture.png`)
    ).toString(),
    "fixture",
  );
  assert.equal(fixture.exchanges.length, 1);
  const { options } = fixture.exchanges[0];
  assert.equal(options.agent, false);
  assert.ok(options.signal instanceof AbortSignal);
  options.lookup(host, {}, (error, result, family) => {
    assert.ifError(error);
    assert.equal(result, address);
    assert.equal(family, 4);
  });
});

test("remote image import validates redirected destinations before opening another connection", async () => {
  const destination = "nonpublic.example.invalid";
  const fixture = harness(
    {
      [host]: [{ address, family: 4 }],
      [destination]: [{ address: "127.0.0.1", family: 4 }],
    },
    [
      {
        status: 302,
        headers: { location: `https://${destination}/fixture.png` },
      },
    ],
  );
  await assert.rejects(
    fixture.downloadProductImage(`https://${host}/fixture.png`),
    /public internet addresses/,
  );
  assert.deepEqual(fixture.resolved, [host, destination]);
  assert.equal(fixture.exchanges.length, 1);
});

test("remote image import caps the actual response stream without a declared length", async () => {
  const fixture = harness({ [host]: [{ address, family: 4 }] }, [
    {
      status: 200,
      headers: { "content-type": "image/png" },
      bytes: Buffer.alloc(maxBytes + 1),
    },
  ]);
  await assert.rejects(
    fixture.downloadProductImage(`https://${host}/fixture.png`),
    /Image exceeds/,
  );
});
