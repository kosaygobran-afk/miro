import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { startFixture } from "./fixture.mjs";
import { verifyStorefront } from "./storefront.mjs";
import { inspectSafari } from "./webdriver.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const outputDir = join(root, "test-results", "ios-simulator");
const idbPath = process.env.IOS_SIMULATOR_MCP_IDB_PATH || "idb";
const requestedUdid = process.env.MIRO_SIM_UDID;
const port = process.env.MIRO_SIM_PORT || "3210";
const [command = "help", argument] = process.argv.slice(2);

function run(file, args, options = {}) {
  return execFileSync(file, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    timeout: 90_000,
    maxBuffer: 4 * 1024 * 1024,
    ...options,
  }).trim();
}

const sim = (...args) => run("xcrun", ["simctl", ...args]);
const idb = (...args) => run(idbPath, args, { timeout: 30_000 });

function device(target = requestedUdid, boot = false) {
  const devices = Object.entries(
    JSON.parse(sim("list", "devices", "-j")).devices,
  )
    .sort(([left], [right]) =>
      right.localeCompare(left, undefined, { numeric: true }),
    )
    .flatMap(([, entries]) => entries);
  const booted = devices.filter(
    ({ state }) => state === "Booted" || state === "Booting",
  );
  assert.ok(
    booted.length <= 1,
    "More than one simulator is active. Shut down unused devices first.",
  );
  const phone = devices.find(
    ({ isAvailable, deviceTypeIdentifier }) =>
      isAvailable && deviceTypeIdentifier?.includes(".iPhone-"),
  );
  const selected = target
    ? devices.find(({ udid }) => udid.toLowerCase() === target.toLowerCase())
    : (booted[0] ?? (boot ? phone : undefined));
  assert.ok(
    selected?.isAvailable,
    "Select an available simulator with boot [UDID] or MIRO_SIM_UDID.",
  );
  assert.ok(
    !booted[0] || booted[0].udid === selected.udid,
    `${booted[0]?.name} is already active. Shut it down before changing targets.`,
  );
  if (boot && selected.state === "Shutdown") sim("boot", selected.udid);
  else assert.ok(booted[0], "Run npm run simulator -- boot first.");
  if (boot) sim("bootstatus", selected.udid);
  return selected;
}

function safariUrl(route = "/he") {
  assert.match(
    route,
    /^\/(?:he|en)(?:[/?#]|$)/,
    "Use a local /he or /en route.",
  );
  const origin = new URL(
    process.env.MIRO_SIM_ORIGIN || `http://127.0.0.1:${port}`,
  );
  assert.ok(
    ["http:", "https:"].includes(origin.protocol) &&
      ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname) &&
      !origin.username &&
      !origin.password &&
      origin.href === origin.origin + "/",
    "MIRO_SIM_ORIGIN must be a loopback HTTP(S) origin.",
  );
  const url = new URL(route, origin);
  assert.equal(url.origin, origin.origin);
  return url.href;
}

async function capture(udid, filename, directory = outputDir) {
  assert.match(filename, /^[a-zA-Z0-9][a-zA-Z0-9._-]*\.png$/);
  await mkdir(directory, { recursive: true });
  const path = join(directory, filename);
  sim("io", udid, "screenshot", path);
  console.log(path);
}

function showSimulator() {
  const developerDir = process.env.DEVELOPER_DIR || run("xcode-select", ["-p"]);
  const deviceHub = resolve(developerDir, "../Applications/DeviceHub.app");
  try {
    run("open", ["-a", deviceHub], { stdio: "pipe" });
  } catch {
    run("open", ["-a", join(developerDir, "Applications/Simulator.app")]);
  }
}

async function serve(production = false) {
  assert.ok(
    Number.isInteger(Number(port)) &&
      Number(port) >= 1024 &&
      Number(port) <= 65535,
    "MIRO_SIM_PORT must be a port from 1024 to 65535.",
  );
  await mkdir(outputDir, { recursive: true });
  const app = await mkdtemp(join(outputDir, "next-"));
  let backend;
  try {
    // Snapshot current working files without repository env files or build output.
    for (const entry of [
      "src",
      "public",
      "assets",
      "package.json",
      "tsconfig.json",
      "postcss.config.mjs",
    ]) {
      await cp(join(root, entry), join(app, entry), { recursive: true });
    }
    await symlink(join(root, "node_modules"), join(app, "node_modules"), "dir");
    const config = await readFile(join(root, "next.config.ts"), "utf8");
    const anchor = "const nextConfig: NextConfig = {";
    assert.ok(
      config.includes(anchor),
      "Update the fixture config injection for the current Next config.",
    );
    await writeFile(
      join(app, "next.config.ts"),
      config.replace(
        anchor,
        `${anchor}\n  turbopack: { root: ${JSON.stringify(resolve(root))} },`,
      ),
    );
    const appOrigin = `http://127.0.0.1:${port}`;
    backend = await startFixture({ appOrigin });
    if (production) {
      // Permit the synthetic HTTP API and keep Safari from upgrading loopback
      // assets. Only the disposable app copy receives these CSP changes.
      const policyPath = join(app, "src/lib/security-policy.ts");
      const policy = await readFile(policyPath, "utf8");
      const upgrade =
        '    ...(development ? [] : ["upgrade-insecure-requests"]),\n';
      assert.equal(
        policy.split(upgrade).length,
        2,
        "Check the fixture's CSP adjustment.",
      );
      const vitalsOrigin = "https://vitals.vercel-insights.com";
      assert.equal(
        policy.split(vitalsOrigin).length,
        2,
        "Check the fixture's connect-src adjustment.",
      );
      await writeFile(
        policyPath,
        policy
          .replace(upgrade, "")
          .replace(vitalsOrigin, `${vitalsOrigin} ${backend.origin}`),
      );
    }
    const env = Object.fromEntries(
      ["PATH", "HOME", "TMPDIR", "LANG", "LC_ALL"]
        .filter((key) => process.env[key] !== undefined)
        .map((key) => [key, process.env[key]]),
    );
    const next = async (args) => {
      const child = spawn(
        process.execPath,
        [join(root, "node_modules/next/dist/bin/next"), ...args],
        {
          cwd: app,
          stdio: "inherit",
          env: {
            ...env,
            NEXT_TELEMETRY_DISABLED: "1",
            NEXT_PUBLIC_SITE_URL: appOrigin,
            NEXT_PUBLIC_SUPABASE_URL: backend.origin,
            NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
              "sb_publishable_simulator_fixture",
            SUPABASE_SECRET_KEY: "sb_secret_simulator_fixture",
          },
        },
      );
      const stop = () => child.kill("SIGTERM");
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
      try {
        const [code, signal] = await once(child, "exit");
        if (code) process.exitCode = code;
        else if (signal && !["SIGINT", "SIGTERM"].includes(signal))
          process.exitCode = 1;
        return code;
      } finally {
        process.off("SIGINT", stop);
        process.off("SIGTERM", stop);
      }
    };
    console.log(
      `MIRO ${production ? "production " : ""}fixture ${appOrigin} · synthetic backend ${backend.origin}`,
    );
    if (production && (await next(["build"])) !== 0) return;
    await next([
      production ? "start" : "dev",
      "--hostname",
      "127.0.0.1",
      "--port",
      port,
    ]);
  } finally {
    backend?.close();
    await rm(app, { recursive: true, force: true });
  }
}

async function until(description, check) {
  const end = Date.now() + 15_000;
  do {
    const result = check();
    if (result) return result;
    await delay(300);
  } while (Date.now() < end);
  throw new Error(`No simulator evidence for ${description}`);
}

async function smoke(udid) {
  await mkdir(outputDir, { recursive: true });
  const evidence = await mkdtemp(join(outputDir, "smoke-"));
  console.log(`Smoke evidence ${evidence}`);
  const backend = await startFixture();
  const ui = (action, ...args) =>
    idb("ui", action, "--udid", udid, ...args.map(String));
  const tree = () =>
    JSON.parse(ui("describe-all", "--json", "--api", "axbridge"));
  const element = (label, matches = () => true) =>
    until(
      label,
      () =>
        tree().find(
          (node) =>
            node.AXLabel === label &&
            node.frame?.width > 0 &&
            node.frame.height > 0 &&
            matches(node),
        )?.frame,
    );
  const tapFrame = ({ x, y, width, height }) =>
    ui("tap", Math.round(x + width / 2), Math.round(y + height / 2));
  const tap = async (label, matches) => tapFrame(await element(label, matches));
  try {
    idb("rotation", "PORTRAIT", "--udid", udid);
    sim("openurl", udid, `${backend.origin}/simulator-smoke`);
    const { width, height } = await until(
      "Safari loaded the loopback page",
      () => {
        const state = backend.smoke();
        return state.width && state;
      },
    );
    await element("Simulator smoke form");
    const initialTree = tree();
    if (
      initialTree.some(
        ({ AXLabel }) =>
          AXLabel === "View Bookmarks, Share Menu, and Open Tabs",
      )
    ) {
      await tap("Close", ({ role }) => role === "Button");
    }
    await writeFile(
      join(evidence, "accessibility.json"),
      JSON.stringify(tree(), null, 2),
    );
    await capture(udid, "01-form.png", evidence);
    const initialClicks = backend.smoke().clicks;
    await tap("Confirm smoke tap");
    await until(
      "the button received a native tap",
      () => backend.smoke().clicks === initialClicks + 1,
    );
    await tap("Smoke input", ({ traits }) => traits?.includes("TextEntry"));
    ui("text", "MIRO simulator input");
    await until(
      "Safari received the typed text",
      () => backend.smoke().value === "MIRO simulator input",
    );
    await capture(udid, "02-typed.png", evidence);
    await tap("Confirm smoke tap");
    await until(
      "the form closed the keyboard",
      () => backend.smoke().clicks === initialClicks + 2,
    );

    const swipe = (from, to) =>
      ui(
        "swipe",
        Math.round(width / 2),
        Math.round(height * from),
        Math.round(width / 2),
        Math.round(height * to),
        "--duration",
        "0.5",
      );
    swipe(0.76, 0.26);
    const down = await until("the page scrolled down", () => {
      const state = backend.smoke();
      return state.y > 40 && state.y;
    });
    await capture(udid, "03-scrolled.png", evidence);
    swipe(0.26, 0.76);
    const up = await until("the page scrolled back up", () => {
      const state = backend.smoke();
      return state.y < 5 && state;
    });
    await tap(
      "Continue smoke test",
      ({ frame }) => frame.y > 60 && frame.y + frame.height < height - 45,
    );
    await until("Safari followed the link", () => backend.smoke().visitedDone);
    await element("Simulator smoke complete");
    await capture(udid, "04-complete.png", evidence);
    await writeFile(
      join(evidence, "results.json"),
      JSON.stringify(
        {
          udid,
          ...backend.smoke(),
          scrollDown: down,
          scrollUp: up.y,
        },
        null,
        2,
      ),
    );
    console.log("Safari smoke passed.");
  } finally {
    backend.close();
  }
}

async function main() {
  switch (command) {
    case "doctor":
      console.log(run("sw_vers"));
      console.log(run("uname", ["-m"]));
      console.log(run("xcode-select", ["-p"]));
      console.log(run("xcodebuild", ["-version"]));
      run("xcodebuild", ["-checkFirstLaunchStatus"]);
      console.log(sim("list", "runtimes"));
      console.log(sim("list", "devices", "available"));
      console.log(`Node ${process.version}`);
      idb("--help");
      console.log(run("idb_companion", ["--version"]));
      return;
    case "list":
      console.log(sim("list", "devices", "available"));
      return;
    case "boot": {
      const { name, udid } = device(argument, true);
      console.log(`${name} · ${udid}`);
      return;
    }
    case "show":
      return showSimulator();
    case "serve":
      return serve(argument === "--production");
    case "open":
      sim("openurl", device().udid, safariUrl(argument));
      return;
    case "inspect":
      console.log(
        JSON.stringify(
          await inspectSafari(device().udid, safariUrl(argument)),
          null,
          2,
        ),
      );
      return;
    case "screenshot":
      return capture(device().udid, argument || `safari-${Date.now()}.png`);
    case "smoke":
      return smoke(device(requestedUdid, true).udid);
    case "storefront": {
      const { udid } = device();
      const origin = new URL(safariUrl()).origin;
      await mkdir(outputDir, { recursive: true });
      const evidence = await mkdtemp(join(outputDir, "storefront-"));
      console.log(`Storefront evidence ${evidence}`);
      return verifyStorefront(udid, origin, evidence, {
        shopping: argument === "--shopping",
        locale: process.env.MIRO_SIM_LOCALE,
      });
    }
    case "shutdown":
      sim("shutdown", device(argument).udid);
      return;
    case "help":
      console.log(
        "npm run simulator -- doctor|list|boot [UDID]|show|serve [--production]|open [/he]|inspect [/he]|screenshot [name.png]|smoke|storefront [--shopping]|shutdown [UDID]",
      );
      return;
    default:
      throw new Error(`Unknown simulator command ${command}`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
