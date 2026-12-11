import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = await readFile(
  new URL("../../src/features/catalog/store-live-refresh.tsx", import.meta.url),
  "utf8",
);

test("a blocked WebSocket does not stop catalog version polling or cleanup", async () => {
  let poll;
  let refreshTimeout;
  let cleanup;
  let version = 12;
  let refreshes = 0;
  let removedChannel;
  const channel = {
    on() {
      return this;
    },
    subscribe() {
      throw new Error("WebSocket not available: The operation is insecure.");
    },
  };
  const document = {
    visibilityState: "visible",
    addEventListener() {},
    removeEventListener() {},
  };
  const client = {
    channel: () => channel,
    async removeChannel(current) {
      removedChannel = current;
    },
    from(table) {
      assert.equal(table, "store_catalog_version");
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        abortSignal() {
          return this;
        },
        async single() {
          return { data: { version }, error: null };
        },
      };
    },
  };
  const imports = {
    react: { useEffect: (effect) => (cleanup = effect()) },
    "@/components/motion/use-motion-router": {
      useRouter: () => ({ refresh: () => refreshes++ }),
    },
    "@/lib/supabase/client": { getClient: () => client },
  };
  const exports = {};
  runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    {
      exports,
      require: (name) => imports[name],
      process: {
        env: {
          NEXT_PUBLIC_SUPABASE_URL: "https://fixture.example.test",
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "fixture",
        },
      },
      AbortSignal,
      document,
      window: document,
      setInterval(callback, interval) {
        assert.equal(interval, 15_000);
        poll = callback;
        return 1;
      },
      clearInterval() {
        poll = undefined;
      },
      setTimeout(callback) {
        refreshTimeout = callback;
        return 1;
      },
      clearTimeout() {},
    },
  );
  exports.StoreLiveRefresh();
  await poll();
  assert.equal(refreshes, 0);
  assert.equal(refreshTimeout, undefined);

  version++;
  await poll();
  refreshTimeout();
  assert.equal(refreshes, 1);
  cleanup();
  assert.equal(poll, undefined);
  assert.equal(removedChannel, channel);
});
