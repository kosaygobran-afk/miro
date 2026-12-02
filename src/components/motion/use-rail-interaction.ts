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

const DRAG_THRESHOLD = 7;

type Press = {
  id: number;
  mode: "pending" | "drag" | "native";
  x: number;
  y: number;
};

export function useRailInteraction(
  viewportRef: RefObject<HTMLDivElement | null>,
  {
    available = true,
    autoplay = true,
    loop,
    reverse = false,
    previewOpen = false,
    onManualInput,
  }: {
    available?: boolean;
    autoplay?: boolean;
    loop?: string;
    reverse?: boolean;
    previewOpen?: boolean;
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
  const stopManualMotion = useEffectEvent(() => onManualInput?.());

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
    let suppressClick = false;

    const ownsGesture = (target: EventTarget | null) =>
      !(target instanceof Element) ||
      target.closest("[data-rail-viewport]") === viewport;
    const updateEngagement = () => {
      if (autoplay) setEngaged(hover || focus || !!press);
    };
    const endEngagement = () => {
      noteActivity();
      updateEngagement();
    };
    updateEngagement();

    const moveBy = (distance: number) => {
      if (!loop) {
        viewport.scrollBy({ left: distance, behavior: "instant" });
        return;
      }

      // Seek the paused CSS loop so release and eventual playback keep this phase.
      const track = viewport.firstElementChild;
      const animation = track
        ?.getAnimations()
        .find(
          (entry) =>
            entry instanceof CSSAnimation && entry.animationName === loop,
        );
      const duration = animation?.effect?.getComputedTiming().duration;
      if (!animation || typeof duration !== "number" || duration <= 0 || !track)
        return;
      const segment = track.firstElementChild;
      const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      const stride = (segment?.getBoundingClientRect().width ?? 0) + gap;
      if (stride <= 0) return;
      const offset = (distance / stride) * duration * (reverse ? -1 : 1);
      const time = Number(animation.currentTime ?? 0) + offset;
      animation.currentTime = ((time % duration) + duration) % duration;
    };

    const release = () => {
      if (!press) return;
      const { id } = press;
      press = undefined;
      pressListeners?.abort();
      delete viewport.dataset.railDragging;
      if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id);
      endEngagement();
    };

    const onMove = (event: PointerEvent) => {
      if (!press || press.id !== event.pointerId || press.mode === "native")
        return;
      const dx = event.clientX - press.x;
      if (press.mode === "pending") {
        const dy = Math.abs(event.clientY - press.y);
        if (dy >= DRAG_THRESHOLD && dy > Math.abs(dx)) {
          press.mode = "native";
          return;
        }
        if (Math.abs(dx) < DRAG_THRESHOLD) return;
        if (!loop && viewport.scrollWidth <= viewport.clientWidth) return;
        press.mode = "drag";
        suppressClick = true;
        viewport.dataset.railDragging = "true";
        viewport.setPointerCapture(event.pointerId);
        window.getSelection()?.removeAllRanges();
      }
      press.x = event.clientX;
      event.preventDefault();
      moveBy(-dx);
    };
    const endPress = (event: PointerEvent) => {
      if (press?.id !== event.pointerId) return;
      if (event.pointerType !== "touch") {
        const hit = document.elementFromPoint(event.clientX, event.clientY);
        hover = viewport.contains(hit);
      }
      release();
    };
    const onSecondPointer = (event: PointerEvent) => {
      if (press && event.pointerId !== press.id) release();
    };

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
        suppressClick = false;
        stopManualMotion();
        const control =
          event.target instanceof Element &&
          event.target.closest(
            "input, textarea, select, [contenteditable=true]",
          );
        press = {
          id: event.pointerId,
          mode:
            control ||
            !ownsGesture(event.target) ||
            (!loop && event.pointerType === "touch")
              ? "native"
              : "pending",
          x: event.clientX,
          y: event.clientY,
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
        if (!hover && !press) return;
        hover = false;
        if (press) release();
        else endEngagement();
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
        noteActivity();
        const delta = event.deltaX || (event.shiftKey ? event.deltaY : 0);
        if (
          !loop ||
          !ownsGesture(event.target) ||
          !delta ||
          (!event.shiftKey && Math.abs(delta) < Math.abs(event.deltaY))
        )
          return;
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
      pressListeners?.abort();
      delete viewport.dataset.railViewport;
      delete viewport.dataset.railDragging;
      if (press && viewport.hasPointerCapture(press.id))
        viewport.releasePointerCapture(press.id);
    };
  }, [autoplay, available, loop, noteActivity, reverse, viewportRef]);

  return {
    interactionPaused: engaged || idleDelay || previewOpen,
    idleMs,
    noteActivity,
  };
}
