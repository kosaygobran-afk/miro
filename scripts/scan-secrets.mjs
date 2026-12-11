#!/usr/bin/env node
/**
 * High-confidence secret scan for repository source and pending files. It is intentionally
 * pattern-based: it cannot prove the absence of every secret, but it blocks
 * private keys, provider tokens and credentialed database URLs from being
 * committed. Run with `node scripts/scan-secrets.mjs`.
 */
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";

const patterns = [
  {
    name: "private key",
    expression: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/,
  },
  { name: "AWS access key", expression: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "Stripe live key", expression: /\bsk_live_[0-9A-Za-z]{20,}\b/ },
  {
    name: "Supabase secret key",
    expression: /\bsb_secret_[0-9A-Za-z_-]{20,}\b/,
  },
  {
    name: "signed JWT",
    expression:
      /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/,
  },
  {
    name: "provider secret assignment",
    expression:
      /\b(?:PAYPLUS|SUPABASE|SMTP|RESEND|EMAIL)[A-Z_]*(?:SECRET|API_KEY|PASSWORD|TOKEN)[A-Z_]*\s*[:=]\s*["']?([A-Za-z0-9_\-./+]{16,})/,
  },
  {
    name: "credentialed database URL",
    expression: /\bpostgres(?:ql)?:\/\/[^\s:@/]+:[^\s@/]{8,}@/,
  },
];

const fixtureValues = new Map([
  ["scripts/ios-simulator/index.mjs", "sb_secret_simulator_fixture"],
  ["playwright.recovery.config.ts", "sb_secret_recovery_fixture"],
  ["tests/unit/commerce-outbox-artifacts.test.mjs", "sb_secret_outbox_fixture"],
  ["tests/unit/commerce-payment-providers.test.mjs", "super-secret-value"],
]);

const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
  {
    encoding: "buffer",
    maxBuffer: 64 * 1024 * 1024,
  },
)
  .toString("utf8")
  .split("\0")
  .filter(Boolean);

const findings = [];
for (const file of files) {
  if (file === "scripts/scan-secrets.mjs") continue;
  let buffer;
  try {
    if (!lstatSync(file).isFile()) continue;
    buffer = readFileSync(file);
  } catch (error) {
    if (error.code === "ENOENT") continue;
    findings.push(`${file}: unable to read for secret scan`);
    continue;
  }
  if (buffer.subarray(0, 8192).includes(0)) continue;
  const text = buffer.toString("utf8");
  const lines = text.split("\n");
  for (const pattern of patterns) {
    const expression = new RegExp(pattern.expression, "g");
    lines.forEach((line, index) => {
      for (const match of line.matchAll(expression)) {
        if (match[1] && match[1] === fixtureValues.get(file)) continue;
        findings.push(`${file}:${index + 1}: ${pattern.name}`);
      }
    });
  }
}

if (findings.length) {
  console.error("Potential secrets found in repository files:");
  for (const finding of findings) console.error(`- ${finding}`);
  process.exit(1);
}
console.log(`Secret scan passed (${files.length} repository files).`);
