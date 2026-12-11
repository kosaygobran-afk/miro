import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

async function freePort() {
  const listener = createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  await new Promise((resolve, reject) => {
    listener.close((error) => (error ? reject(error) : resolve()));
  });
  return port;
}

async function webdriver(base, path, method = "GET", body, timeout = 30_000) {
  const response = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  // The session may already be gone after Safari loses its WebContent process.
  if (
    method === "DELETE" &&
    response.status === 404 &&
    /^\/session\/[^/]+$/.test(path)
  )
    return null;
  const { value } = await response.json();
  if (!response.ok) {
    const endpoint = path.replace(/^\/session\/[^/]+/, "/session/<id>");
    throw new Error(
      `Safari WebDriver ${method} ${endpoint}: ${value?.message || `HTTP ${response.status}`}`,
    );
  }
  return value;
}

const readPage = `
  const root = document.documentElement;
  const nav = performance.getEntriesByType("navigation")[0];
  return {
    url: location.href,
    ready: document.readyState,
    title: document.title,
    language: root.lang,
    direction: getComputedStyle(root).direction,
    theme: root.dataset.theme,
    viewport: {
      width: innerWidth, height: innerHeight, visualWidth: visualViewport.width,
      visualHeight: visualViewport.height, scrollWidth: root.scrollWidth,
      devicePixelRatio,
    },
    headings: Array.from(document.querySelectorAll("h1"), node => node.innerText),
    images: Array.from(document.images, img => {
      const url = new URL(img.currentSrc || img.src);
      return { path: url.pathname, alt: img.alt, naturalWidth: img.naturalWidth };
    }),
    timing: nav && {
      responseEndMs: Math.round(nav.responseEnd), loadEndMs: Math.round(nav.loadEventEnd),
      resources: performance.getEntriesByType("resource").length,
    },
  };
`;

export async function waitForSafari(description, check, timeout = 20_000) {
  const deadline = Date.now() + timeout;
  do {
    const value = await check();
    if (value) return value;
    await delay(250);
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for ${description} in Safari.`);
}

export async function withSafari(udid, run) {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const driver = spawn("safaridriver", ["--port", String(port)], {
    stdio: "ignore",
  });
  const stop = () => driver.kill("SIGTERM");
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  let sessionPath;
  try {
    await once(driver, "spawn");
    for (let attempt = 0; ; attempt += 1) {
      if (driver.exitCode !== null)
        throw new Error("safaridriver exited before startup.");
      try {
        await webdriver(base, "/status");
        break;
      } catch (error) {
        if (attempt === 20) throw error;
        await delay(150);
      }
    }
    const session = await webdriver(base, "/session", "POST", {
      capabilities: {
        alwaysMatch: {
          browserName: "safari",
          platformName: "iOS",
          "safari:useSimulator": true,
          "safari:deviceUDID": udid,
        },
      },
    });
    sessionPath = `/session/${encodeURIComponent(session.sessionId)}`;
    const capabilities = session.capabilities;
    assert.equal(capabilities.platformName, "iOS");
    assert.equal(capabilities["safari:useSimulator"], true);
    assert.equal(
      capabilities["safari:deviceUDID"].toLowerCase(),
      udid.toLowerCase(),
    );
    const request = (path, method, body, timeout) =>
      webdriver(base, sessionPath + path, method, body, timeout);
    const evaluate = (script, ...args) =>
      request("/execute/sync", "POST", { script, args });
    return await run({
      capabilities,
      navigate: (url) => request("/url", "POST", { url }, 90_000),
      evaluate,
      readPage: () => evaluate(readPage),
      screenshot: () => request("/screenshot"),
      actions: (actions) => request("/actions", "POST", { actions }),
      releaseActions: () => request("/actions", "DELETE"),
    });
  } finally {
    try {
      if (sessionPath && driver.exitCode === null) {
        await webdriver(base, sessionPath, "DELETE");
      }
    } finally {
      stop();
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
    }
  }
}

export function inspectSafari(udid, url) {
  return withSafari(udid, async (browser) => {
    await browser.navigate(url);
    const page = await waitForSafari(url, async () => {
      const current = await browser.readPage();
      return current.url === url && current.ready === "complete" && current;
    });
    return { capabilities: browser.capabilities, page };
  });
}
