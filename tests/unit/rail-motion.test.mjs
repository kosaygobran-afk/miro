import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(
  new URL("../../src/components/motion/rail-motion.ts", import.meta.url),
  "utf8",
);
const { railGlideVelocity, railDragGain, railDecayMs, recordRailSample } =
  await import(
    `data:text/javascript;base64,${Buffer.from(
      ts.transpileModule(source, {
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
        },
      }).outputText,
    ).toString("base64")}`
  );

function releaseSpeed(speed) {
  const samples = [{ x: 140, time: 100 }];
  for (const time of [120, 140, 160]) {
    recordRailSample(samples, 140 + (time - 100) * speed, time);
  }
  return railGlideVelocity(samples, 170);
}

test("fast drags accelerate smoothly in either direction and pressure only boosts movement", () => {
  assert.equal(railDragGain(0, 1), 1);
  assert.equal(railDragGain(0.5, 1), 1);
  assert.equal(railDragGain(-1.5, 0.5), railDragGain(1.5, 0));
  assert.ok(railDragGain(1.5, 0) > railDragGain(0.8, 0.5));
  assert.ok(railDragGain(2.5, 1) > railDragGain(2.5, 0.5));
  assert.equal(railDragGain(12, 0.5), 1.55);
});

test("glide keeps slow pulls still and bounds the full decay for a fast flick", () => {
  assert.equal(releaseSpeed(0.35), 0);
  assert.ok(Math.abs(releaseSpeed(0.8) + 0.5425) < 0.001);
  assert.ok(Math.abs(releaseSpeed(-1.2) - 1.1625) < 0.001);
  assert.equal(releaseSpeed(-15), 4.6);
  for (const width of [180, 320, 402, 744, 1440]) {
    for (const speed of [0.8, -1.2, 2.5, -12]) {
      const v = releaseSpeed(speed);
      assert.ok(Math.abs(v) * railDecayMs(width, v) <= 1.65 * width + 0.001);
    }
  }
});

test("duplicate time, jitter, a stationary hold and stale samples cannot launch a glide", () => {
  const samples = [{ x: 200, time: 100 }];
  recordRailSample(samples, 160, 120);
  recordRailSample(samples, 120, 140);
  recordRailSample(samples, 20, 140);
  recordRailSample(samples, 119.8, 195);
  assert.equal(railGlideVelocity(samples, 200), 0);
  recordRailSample(samples, 80, 240);
  assert.equal(railGlideVelocity(samples, 245), 0);
});

test("a reversal needs two fresh samples and coasts in the reversed direction", () => {
  const samples = [{ x: 140, time: 100 }];
  recordRailSample(samples, 110, 120);
  recordRailSample(samples, 80, 140);
  recordRailSample(samples, 110, 160);
  assert.equal(railGlideVelocity(samples, 165), 0);
  recordRailSample(samples, 140, 180);
  assert.ok(Math.abs(railGlideVelocity(samples, 185) + 1.6275) < 0.001);
});
