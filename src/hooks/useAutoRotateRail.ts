import { useEffect, useRef, type RefObject } from 'react';

interface AutoRotateOptions {
  stepRatio?: number;
  intervalMs?: number;
  glideMs?: number;
  rewindMs?: number;
  cooldownMs?: number;
  staggerIndex?: number;
  paused?: boolean;
}

/**
 * Auto-rotates a horizontal scroll rail with a subtle half-column micro-step.
 * Pauses on hover, touch, wheel, and while the rail is off-screen. Respects
 * prefers-reduced-motion.
 */
export function useAutoRotateRail(
  railRef: RefObject<HTMLDivElement | null>,
  {
    stepRatio = 0.5,
    intervalMs = 2000,
    glideMs = 550,
    rewindMs = 650,
    cooldownMs = 4000,
    staggerIndex = 0,
    paused = false,
  }: AutoRotateOptions = {}
) {
  const rafRef = useRef<number | null>(null);
  const isVisibleRef = useRef(true);
  const isHoveringRef = useRef(false);
  const isTouchingRef = useRef(false);
  const cooldownUntilRef = useRef(0);

  const cancelAnimation = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const pauseForCooldown = () => {
    cancelAnimation();
    cooldownUntilRef.current = Date.now() + cooldownMs;
  };

  const animateScrollTo = (el: HTMLDivElement, targetLeft: number, duration: number) => {
    cancelAnimation();
    const startLeft = el.scrollLeft;
    const distance = targetLeft - startLeft;
    if (Math.abs(distance) < 1) return;

    const startTime = performance.now();
    const stepFrame = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.scrollLeft = startLeft + distance * eased;

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(stepFrame);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(stepFrame);
  };

  const computeHalfColumnStep = (el: HTMLDivElement) => {
    const track = el.firstElementChild;
    const firstCard = track?.firstElementChild;
    if (firstCard && track) {
      const cardRect = firstCard.getBoundingClientRect();
      const computedTrack = window.getComputedStyle(track);
      const gap = parseFloat(computedTrack.columnGap || computedTrack.gap || '12') || 12;
      if (cardRect.width > 0) {
        return Math.round((cardRect.width + gap) * stepRatio);
      }
    }
    const vw = window.innerWidth;
    if (vw >= 1024) return 126;
    if (vw >= 640) return 112;
    return 90;
  };

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        ([entry]) => {
          isVisibleRef.current = entry.isIntersecting;
          if (!entry.isIntersecting) cancelAnimation();
        },
        { threshold: 0.25 }
      );
      observer.observe(el);
    }

    let intervalId: number | null = null;
    const staggerDelay = (staggerIndex * 650) % intervalMs;

    const runTick = () => {
      if (
        paused ||
        document.hidden ||
        !isVisibleRef.current ||
        isHoveringRef.current ||
        isTouchingRef.current ||
        Date.now() < cooldownUntilRef.current
      ) {
        return;
      }

      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      if (maxScroll <= 4) return;

      const step = computeHalfColumnStep(el);
      const current = el.scrollLeft;
      const remaining = maxScroll - current;

      if (remaining <= 4) {
        animateScrollTo(el, 0, rewindMs);
      } else if (remaining <= step * 1.25) {
        animateScrollTo(el, maxScroll, glideMs);
      } else {
        animateScrollTo(el, current + step, glideMs);
      }
    };

    const startTimeoutId = window.setTimeout(() => {
      intervalId = window.setInterval(runTick, intervalMs);
    }, staggerDelay);

    const handleVisibility = () => {
      if (document.hidden) cancelAnimation();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearTimeout(startTimeoutId);
      if (intervalId) window.clearInterval(intervalId);
      cancelAnimation();
      if (observer) observer.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [railRef, stepRatio, intervalMs, glideMs, rewindMs, cooldownMs, staggerIndex, paused]);

  return {
    pauseForCooldown,
    railEvents: {
      onMouseEnter: () => {
        isHoveringRef.current = true;
        cancelAnimation();
      },
      onMouseLeave: () => {
        isHoveringRef.current = false;
        cooldownUntilRef.current = Date.now() + 1200;
      },
      onTouchStart: () => {
        isTouchingRef.current = true;
        pauseForCooldown();
      },
      onTouchEnd: () => {
        isTouchingRef.current = false;
        cooldownUntilRef.current = Date.now() + cooldownMs;
      },
      onPointerDown: () => {
        pauseForCooldown();
      },
      onWheel: () => {
        pauseForCooldown();
      },
    },
  };
}
