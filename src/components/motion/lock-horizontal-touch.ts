export const TOUCH_DRAG_THRESHOLD = 5;

export function isHorizontalTouch(x: number, y: number) {
  // Allow a little vertical drift when a gesture starts diagonally.
  return Math.abs(x) >= Math.abs(y) * 0.85;
}

// Safari can start vertical scrolling during a diagonal rail drag even when
// pointermove is canceled. Claim the horizontal gesture in touchmove itself.
export function lockHorizontalTouch(
  element: HTMLElement,
  signal: AbortSignal,
  ownsGesture: (target: EventTarget | null) => boolean,
) {
  let origin: Touch | undefined;
  let axis: "horizontal" | "vertical" | undefined;

  element.addEventListener(
    "touchstart",
    (event) => {
      origin =
        event.touches.length === 1 && ownsGesture(event.target)
          ? event.touches[0]
          : undefined;
      axis = undefined;
    },
    { signal, passive: true },
  );
  element.addEventListener(
    "touchmove",
    (event) => {
      if (!origin || event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (touch.identifier !== origin.identifier) return;
      if (!axis) {
        const x = Math.abs(touch.clientX - origin.clientX);
        const y = Math.abs(touch.clientY - origin.clientY);
        if (Math.max(x, y) < TOUCH_DRAG_THRESHOLD) return;
        axis = isHorizontalTouch(x, y) ? "horizontal" : "vertical";
      }
      if (axis === "horizontal" && event.cancelable) event.preventDefault();
    },
    { signal, passive: false },
  );
}
