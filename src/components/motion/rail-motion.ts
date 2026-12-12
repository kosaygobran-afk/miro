const SAMPLE_WINDOW_MS = 75;
const STATIONARY_MS = 60;
const MEANINGFUL_MOVEMENT = 0.5;
const MIN_RELEASE_SPEED = 0.45;
const MAX_LAUNCH_SPEED = 4.6;
const GLIDE_DECAY_MS = 165;
export const GLIDE_STOP_SPEED = 0.04;
export const GLIDE_MAX_MS = 720;

type Sample = { x: number; time: number };

export function recordRailSample(samples: Sample[], x: number, time: number) {
  const last = samples.at(-1)!;
  if (!Number.isFinite(time) || time <= last.time) return;
  const dx = x - last.x;
  if (Math.abs(dx) < MEANINGFUL_MOVEMENT) return;
  const beforeLast = samples.at(-2);
  if (
    time - last.time > STATIONARY_MS ||
    (beforeLast && Math.sign(dx) !== Math.sign(last.x - beforeLast.x))
  ) {
    samples.splice(0, samples.length - 1);
  }
  samples.push({ x, time });
  while (samples.length > 1 && time - samples[0].time > SAMPLE_WINDOW_MS) {
    samples.shift();
  }
}

// Ordinary pointing devices report 0.5 pressure while pressed. Only a
// moving, fast pull can receive an additional pressure boost.
export function railDragGain(speed: number, pressure: number) {
  const t = Math.min(1, Math.max(0, (Math.abs(speed) - 0.55) / 1.95));
  const force = Math.max(0, Math.min(1, pressure * 2 - 1));
  return 1 + t * t * (3 - 2 * t) * (0.55 + force * 0.15);
}

export function railGlideVelocity(samples: Sample[], releasedAt: number) {
  const end = samples.at(-1);
  if (
    samples.length < 3 ||
    !end ||
    releasedAt < end.time ||
    releasedAt - end.time >= STATIONARY_MS
  ) {
    return 0;
  }
  const start = samples[0];
  const speed = (start.x - end.x) / (end.time - start.time);
  const excessSpeed = Math.abs(speed) - MIN_RELEASE_SPEED;
  if (excessSpeed <= 0) return 0;
  return Math.sign(speed) * Math.min(MAX_LAUNCH_SPEED, excessSpeed * 1.55);
}

// Bound the integral by choosing the decay up front. Cutting off a fast
// glide at a distance limit makes the last frame feel like a hard stop.
export function railDecayMs(viewportWidth: number, velocity: number) {
  return Math.min(GLIDE_DECAY_MS, (viewportWidth * 1.65) / Math.abs(velocity));
}
