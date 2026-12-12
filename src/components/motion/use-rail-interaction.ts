"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useStoreDesign } from "@/features/store-design/design-context";
import { DEFAULT_RAIL_IDLE_SECONDS } from "@/lib/storefront-design";
import {
  isHorizontalTouch,
  lockHorizontalTouch,
  TOUCH_DRAG_THRESHOLD,
} from "./lock-horizontal-touch";
import {
  GLIDE_MAX_MS,
  GLIDE_STOP_SPEED,
  railDecayMs,
  railDragGain,
  railGlideVelocity,
  recordRailSample,
} from "./rail-motion";

const DRAG_THRESHOLD = 7;
const PRESS_RELEASE_PAUSE_MS = 350;

type LoopMotion = {
  animation: CSSAnimation;
  duration: number;
  stride: number;
};

type FiniteMotion = {
  position: number;
  min: number;
  max: number;
};

type Press = {
  id: number;
  mode: "pending" | "drag" | "native";
  x: number;
  y: number;
  samples: { x: number; time: number }[];
  loopMotion?: LoopMotion;
  finiteMotion?: FiniteMotion;
};

export function useRailInteraction(
  viewportRef: RefObject<HTMLDivElement | null>,
  {
    available = true,
    autoplay = true,
    loop,
    reverse = false,
    previewOpen = false,
    productRail = false,
    fractionalScroll,
    onManualInput,
  }: {
    available?: boolean;
    autoplay?: boolean;
    loop?: string;
    reverse?: boolean;
    previewOpen?: boolean;
    productRail?: boolean;
    fractionalScroll?: {
      read: () => number;
      write: (position: number) => void;
    };
    onManualInput?: () => void;
  } = {},
) {
  const { railIdleSeconds } = useStoreDesign();
  const idleMs = (railIdleSeconds ?? DEFAULT_RAIL_IDLE_SECONDS) * 1000;
  const idleMsRef = useRef(idleMs);
  const wasPreviewOpen = useRef(false);
  const idleTimer = useRef<number | undefined>(undefined);
  const lastActivity = useRef<number | undefined>(undefined);
  const [idleDelay, setIdleDelay] = useState(false);
  const [engaged, setEngaged] = useState(false);
  // The playback and arrow controls sit outside the draggable viewport.
  const momentumCancel = useRef<(() => boolean) | undefined>(undefined);
  const stopGlide = useCallback(() => {
    momentumCancel.current?.();
  }, []);
  const stopManualMotion = useEffectEvent(() => onManualInput?.());
  const isPreviewOpen = useEffectEvent(() => previewOpen);
  const readScrollPosition = useEffectEvent(
    (viewport: HTMLElement) => fractionalScroll?.read() ?? viewport.scrollLeft,
  );
  const writeScrollPosition = useEffectEvent(
    (viewport: HTMLElement, position: number) => {
      if (fractionalScroll) fractionalScroll.write(position);
      else viewport.scrollLeft = position;
    },
  );

  const scheduleIdleResume = useCallback(() => {
    if (lastActivity.current === undefined) return;
    window.clearTimeout(idleTimer.current);
    const remaining =
      idleMsRef.current - (performance.now() - lastActivity.current);
    idleTimer.current = window.setTimeout(
      () => {
        idleTimer.current = undefined;
        lastActivity.current = undefined;
        setIdleDelay(false);
      },
      Math.max(0, remaining),
    );
  }, []);
  const noteActivity = useCallback(() => {
    if (!autoplay) return;
    lastActivity.current = performance.now();
    setIdleDelay(true);
    scheduleIdleResume();
  }, [autoplay, scheduleIdleResume]);

  useEffect(() => () => window.clearTimeout(idleTimer.current), []);
  useEffect(() => {
    idleMsRef.current = idleMs;
    scheduleIdleResume();
  }, [idleMs, scheduleIdleResume]);
  useEffect(() => {
    if (wasPreviewOpen.current && !previewOpen) noteActivity();
    wasPreviewOpen.current = previewOpen;
  }, [noteActivity, previewOpen]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!available || !viewport) return;
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    viewport.dataset.railViewport = "";
    let hover =
      window.matchMedia("(any-hover: hover)").matches &&
      viewport.matches(":hover");
    let focus =
      Boolean(viewport.querySelector(":focus-visible")) ||
      viewport.matches(":focus-visible");
    let press: Press | undefined;
    let pressListeners: AbortController | undefined;
    let momentumFrame = 0;
    let suppressClick = false;
    let pressPauseTimer: number | undefined;

    const ownsGesture = (target: EventTarget | null) =>
      !(target instanceof Element) ||
      target.closest("[data-rail-viewport]") === viewport;
    lockHorizontalTouch(viewport, listeners.signal, ownsGesture);
    const updateEngagement = () => {
      if (autoplay) setEngaged(hover || focus || !!press || !!momentumFrame);
    };
    const endEngagement = () => {
      noteActivity();
      updateEngagement();
    };
    updateEngagement();

    const cancelMomentum = () => {
      if (!momentumFrame) return false;
      cancelAnimationFrame(momentumFrame);
      momentumFrame = 0;
      delete viewport.dataset.railCoasting;
      endEngagement();
      return true;
    };
    momentumCancel.current = cancelMomentum;

    const readLoopMotion = (): LoopMotion | undefined => {
      if (!loop) return undefined;
      const track = viewport.firstElementChild;
      const animation = track
        ?.getAnimations()
        .find(
          (entry) =>
            entry instanceof CSSAnimation && entry.animationName === loop,
        ) as CSSAnimation | undefined;
      const duration = animation?.effect?.getComputedTiming().duration;
      if (!track || !animation || typeof duration !== "number" || duration <= 0)
        return undefined;
      const segment = track.firstElementChild;
      const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      const stride = (segment?.getBoundingClientRect().width ?? 0) + gap;
      return stride > 0 ? { animation, duration, stride } : undefined;
    };

    const moveBy = (
      distance: number,
      cachedMotion?: LoopMotion,
      finite?: FiniteMotion,
    ) => {
      if (!loop) {
        if (!finite) {
          viewport.scrollBy({ left: distance, behavior: "instant" });
          return true;
        }
        finite.position = Math.max(
          finite.min,
          Math.min(finite.max, finite.position + distance),
        );
        writeScrollPosition(viewport, finite.position);
        return finite.position > finite.min && finite.position < finite.max;
      }

      // Seek the paused CSS loop so release and eventual playback keep this phase.
      const motion = cachedMotion ?? readLoopMotion();
      if (!motion) return false;
      const offset =
        (distance / motion.stride) * motion.duration * (reverse ? -1 : 1);
      const time = Number(motion.animation.currentTime ?? 0) + offset;
      motion.animation.currentTime =
        ((time % motion.duration) + motion.duration) % motion.duration;
      return true;
    };

    const startMomentum = (
      motion: LoopMotion | undefined,
      velocity: number,
      finite?: FiniteMotion,
    ) => {
      if (
        (loop && !motion) ||
        Math.abs(velocity) <= GLIDE_STOP_SPEED ||
        reducedMotion.matches ||
        !viewport.clientWidth
      )
        return;
      cancelMomentum();
      let currentVelocity = velocity;
      const decayMs = railDecayMs(viewport.clientWidth, velocity);
      let timeLeft = GLIDE_MAX_MS;
      let lastFrame = performance.now();
      const tick = (time: number) => {
        const interval = Math.max(time - lastFrame, 0);
        const timeToStop =
          decayMs * Math.log(Math.abs(currentVelocity) / GLIDE_STOP_SPEED);
        const elapsed = Math.min(interval, timeLeft, timeToStop);
        lastFrame = Math.max(time, lastFrame);
        timeLeft -= elapsed;
        const decay = Math.exp(-elapsed / decayMs);
        // Integrate the slowdown so the distance is independent of frame rate.
        const distance = currentVelocity * decayMs * (1 - decay);
        const canMove = !distance || moveBy(distance, motion, finite);
        currentVelocity *= decay;
        if (!canMove || !timeLeft || interval >= timeToStop) {
          momentumFrame = 0;
          delete viewport.dataset.railCoasting;
          endEngagement();
          return;
        }
        momentumFrame = requestAnimationFrame(tick);
      };
      viewport.dataset.railCoasting = "";
      momentumFrame = requestAnimationFrame(tick);
    };

    const release = (event?: PointerEvent) => {
      if (!press) return;
      const released = press;
      const { id } = press;
      press = undefined;
      pressListeners?.abort();
      delete viewport.dataset.railDragging;
      // Keep the loop frozen through the click that follows pointerup; a
      // resume in that gap makes Safari drop taps on a moving card.
      if (loop || productRail) {
        pressPauseTimer = window.setTimeout(() => {
          pressPauseTimer = undefined;
          delete viewport.dataset.railPressing;
        }, PRESS_RELEASE_PAUSE_MS);
      }
      if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id);
      if (
        event?.type === "pointerup" &&
        released.mode === "drag" &&
        !isPreviewOpen()
      ) {
        startMomentum(
          released.loopMotion,
          railGlideVelocity(released.samples, event.timeStamp),
          released.finiteMotion,
        );
      }
      endEngagement();
    };

    const onMove = (event: PointerEvent) => {
      if (!press || press.id !== event.pointerId || press.mode === "native")
        return;
      if (press.mode === "pending" && isPreviewOpen()) return;
      const dx = event.clientX - press.x;
      if (press.mode === "pending") {
        const dy = Math.abs(event.clientY - press.y);
        const threshold =
          event.pointerType === "touch" ? TOUCH_DRAG_THRESHOLD : DRAG_THRESHOLD;
        if (Math.max(Math.abs(dx), dy) < threshold) return;
        const horizontal =
          event.pointerType === "touch"
            ? isHorizontalTouch(dx, dy)
            : Math.abs(dx) >= dy;
        if (!horizontal) {
          press.mode = "native";
          return;
        }
        if (!loop) {
          const range = viewport.scrollWidth - viewport.clientWidth;
          if (range <= 0) return;
          const rtl = getComputedStyle(viewport).direction === "rtl";
          press.finiteMotion = {
            position: readScrollPosition(viewport),
            min: rtl ? -range : 0,
            max: rtl ? 0 : range,
          };
        }
        press.mode = "drag";
        press.loopMotion = loop ? readLoopMotion() : undefined;
        suppressClick = true;
        viewport.dataset.railDragging = "true";
        viewport.setPointerCapture(event.pointerId);
        window.getSelection()?.removeAllRanges();
      }
      event.preventDefault();
      if (!dx) return;
      recordRailSample(press.samples, event.clientX, event.timeStamp);
      // Average the recent stroke so coalesced moves do not cause speed jumps.
      const start = press.samples[0];
      const elapsed = event.timeStamp - start.time;
      const speed = elapsed > 0 ? (event.clientX - start.x) / elapsed : 0;
      const gain = reducedMotion.matches
        ? 1
        : railDragGain(speed, event.pressure);
      press.x = event.clientX;
      moveBy(-dx * gain, press.loopMotion, press.finiteMotion);
    };
    const endPress = (event: PointerEvent) => {
      if (press?.id !== event.pointerId) return;
      if (event.pointerType !== "touch") {
        const hit = document.elementFromPoint(event.clientX, event.clientY);
        hover = viewport.contains(hit);
      }
      release(event);
    };
    const onSecondPointer = (event: PointerEvent) => {
      if (press && event.pointerId !== press.id) {
        suppressClick = true;
        release();
      }
    };

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotion.addEventListener("change", cancelMomentum, options);

    viewport.addEventListener(
      "pointerenter",
      (event) => {
        if (event.pointerType === "touch") return;
        hover = true;
        updateEngagement();
      },
      options,
    );
    viewport.addEventListener(
      "pointerleave",
      (event) => {
        if (event.pointerType === "touch") return;
        hover = false;
        endEngagement();
      },
      options,
    );
    viewport.addEventListener(
      "focusin",
      (event) => {
        const previous = focus;
        focus =
          event.target instanceof Element &&
          event.target.matches(":focus-visible");
        if (previous && !focus) endEngagement();
        else updateEngagement();
      },
      options,
    );
    viewport.addEventListener(
      "focusout",
      (event) => {
        if (
          !focus ||
          (event.relatedTarget instanceof Node &&
            viewport.contains(event.relatedTarget))
        )
          return;
        focus = false;
        endEngagement();
      },
      options,
    );
    viewport.addEventListener(
      "pointerdown",
      (event) => {
        if (!event.isPrimary || event.button !== 0) return;
        if (press) release();
        const braking = cancelMomentum();
        suppressClick = braking;
        viewport.toggleAttribute("data-rail-braking", suppressClick);
        // Freeze the CSS loop synchronously so a press never fights the
        // animation while React commits the paused state.
        if (loop || productRail) {
          window.clearTimeout(pressPauseTimer);
          pressPauseTimer = undefined;
          viewport.dataset.railPressing = "true";
        }
        if (productRail) {
          if (event.pointerType === "mouse")
            delete viewport.dataset.railDirectInput;
          else viewport.dataset.railDirectInput = "";
        }
        stopManualMotion();
        const control =
          event.target instanceof Element &&
          event.target.closest(
            "input, textarea, select, [contenteditable=true]",
          );
        press = {
          id: event.pointerId,
          mode: control || !ownsGesture(event.target) ? "native" : "pending",
          x: event.clientX,
          y: event.clientY,
          samples: [{ x: event.clientX, time: event.timeStamp }],
        };
        pressListeners = new AbortController();
        const pressOptions = { signal: pressListeners.signal, capture: true };
        window.addEventListener("pointerdown", onSecondPointer, pressOptions);
        if (press.mode !== "native") {
          window.addEventListener("pointermove", onMove, {
            ...pressOptions,
            passive: false,
          });
        }
        window.addEventListener("pointerup", endPress, pressOptions);
        window.addEventListener("pointercancel", endPress, pressOptions);
        updateEngagement();
      },
      options,
    );
    if (productRail) {
      viewport.addEventListener(
        "pointermove",
        (event) => {
          if (event.pointerType === "mouse")
            delete viewport.dataset.railDirectInput;
        },
        options,
      );
    }
    const track = viewport.firstElementChild;
    const segment = loop ? track?.firstElementChild : track;
    let viewWidth = viewport.clientWidth;
    let segmentWidth = segment?.getBoundingClientRect().width;
    const resize = new ResizeObserver(() => {
      const nextView = viewport.clientWidth;
      const nextSegment = segment?.getBoundingClientRect().width;
      if (nextView === viewWidth && nextSegment === segmentWidth) return;
      viewWidth = nextView;
      segmentWidth = nextSegment;
      cancelMomentum();
      if (press) release();
    });
    resize.observe(viewport);
    if (segment) resize.observe(segment);
    listeners.signal.addEventListener("abort", () => resize.disconnect());
    viewport.addEventListener(
      "lostpointercapture",
      (event) => {
        if (event.target === viewport) endPress(event);
      },
      options,
    );
    window.addEventListener(
      "blur",
      () => {
        cancelMomentum();
        if (!hover && !press) return;
        hover = false;
        if (press) release();
        else endEngagement();
      },
      options,
    );
    document.addEventListener(
      "visibilitychange",
      () => {
        if (!document.hidden) return;
        cancelMomentum();
        if (press) release();
      },
      options,
    );
    viewport.addEventListener(
      "click",
      (event) => {
        if (!suppressClick || event.detail === 0) return;
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
      },
      { ...options, capture: true },
    );
    viewport.addEventListener(
      "dragstart",
      (event) => {
        if (press && press.mode !== "native") event.preventDefault();
      },
      options,
    );
    viewport.addEventListener(
      "wheel",
      (event) => {
        if (event.ctrlKey) return;
        stopManualMotion();
        cancelMomentum();
        noteActivity();
        const delta = event.deltaX || (event.shiftKey ? event.deltaY : 0);
        if (
          (!loop && viewport.scrollWidth <= viewport.clientWidth) ||
          !ownsGesture(event.target) ||
          !delta ||
          (!event.shiftKey && Math.abs(delta) < Math.abs(event.deltaY))
        )
          return;
        // Finite product rails let the browser apply physical trackpad momentum.
        if (productRail && !loop && event.deltaX) return;
        event.preventDefault();
        moveBy(
          delta *
            (event.deltaMode === 1
              ? 16
              : event.deltaMode === 2
                ? viewport.clientWidth
                : 1),
        );
      },
      { ...options, passive: false },
    );
    viewport.addEventListener(
      "keydown",
      (event) => {
        focus = true;
        updateEngagement();
        if (
          event.target !== viewport ||
          !["ArrowLeft", "ArrowRight"].includes(event.key)
        )
          return;
        stopManualMotion();
        cancelMomentum();
        noteActivity();
        if (loop) {
          event.preventDefault();
          moveBy(
            viewport.clientWidth * (event.key === "ArrowRight" ? 0.25 : -0.25),
          );
        }
      },
      options,
    );
    viewport.addEventListener(
      "scroll",
      () => {
        if (idleTimer.current !== undefined) noteActivity();
      },
      { ...options, passive: true },
    );

    return () => {
      listeners.abort();
      momentumCancel.current = undefined;
      pressListeners?.abort();
      cancelAnimationFrame(momentumFrame);
      if (pressPauseTimer !== undefined) window.clearTimeout(pressPauseTimer);
      delete viewport.dataset.railViewport;
      delete viewport.dataset.railDragging;
      delete viewport.dataset.railPressing;
      delete viewport.dataset.railCoasting;
      delete viewport.dataset.railDirectInput;
      delete viewport.dataset.railBraking;
      if (press && viewport.hasPointerCapture(press.id))
        viewport.releasePointerCapture(press.id);
    };
  }, [
    autoplay,
    available,
    loop,
    noteActivity,
    productRail,
    reverse,
    viewportRef,
  ]);

  return {
    interactionPaused: engaged || idleDelay || previewOpen,
    idleMs,
    noteActivity,
    stopGlide,
  };
}
