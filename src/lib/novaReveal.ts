import { flushSync } from 'react-dom';

type ViewTransitionLike = {
  ready: Promise<void>;
  finished: Promise<void>;
  skipTransition?: () => void;
};

type DocumentWithVT = Document & {
  startViewTransition?: (updateCallback: () => void) => ViewTransitionLike;
};

let activeTransition: ViewTransitionLike | null = null;
let fallbackCleanupTimer: number | null = null;
let activeFallbackOverlay: HTMLDivElement | null = null;

// Apple fluid critically-damped settle curve (zero bounce, weighted deceleration)
const APPLE_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const DEFAULT_DURATION_MS = 520;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Anchors the reveal origin directly at the center of the tapped <svg> icon
 * and computes the exact farthest-corner radius so the circular wipe fills
 * the viewport edge-to-edge with natural symmetry.
 */
function getRevealGeometry(originEl?: HTMLElement | null): {
  x: number;
  y: number;
  radius: number;
} {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let x = vw / 2;
  let y = vh - 42;

  if (originEl) {
    const iconEl = originEl.querySelector('svg');
    const targetRect = (iconEl ?? originEl).getBoundingClientRect();
    x = targetRect.left + targetRect.width / 2;
    y = targetRect.top + targetRect.height / 2;
  }

  const maxX = Math.max(x, vw - x);
  const maxY = Math.max(y, vh - y);
  const radius = Math.hypot(maxX, maxY) + 4;

  return { x, y, radius };
}

function cleanupFallbackOverlay(): void {
  if (fallbackCleanupTimer !== null) {
    window.clearTimeout(fallbackCleanupTimer);
    fallbackCleanupTimer = null;
  }
  if (activeFallbackOverlay) {
    activeFallbackOverlay.remove();
    activeFallbackOverlay = null;
  }
}

/**
 * Apple-style Fluid Circle Reveal:
 * - Zero glowing rings, zero cartoon ripples, zero bounce.
 * - Pure circular aperture expanding smoothly from the exact tapped nav icon.
 * - Subtle spatial depth: incoming view gently settles (scale 1.032 -> 1.0) while
 *   the outgoing view calmly recedes (scale 1.0 -> 0.985, gentle dim).
 * - Uses native View Transitions API when supported (keeping the floating glass
 *   pill stationary above the wipe), with a clean neutral surface fallback.
 */
export function runNovaCircleReveal(
  originEl: HTMLElement | null | undefined,
  commitUpdate: () => void,
  options?: { durationMs?: number },
): void {
  if (typeof window === 'undefined' || prefersReducedMotion()) {
    commitUpdate();
    return;
  }

  const duration = options?.durationMs ?? DEFAULT_DURATION_MS;
  const { x, y, radius } = getRevealGeometry(originEl);

  const root = document.documentElement;
  root.style.setProperty('--ll-reveal-x', `${x.toFixed(1)}px`);
  root.style.setProperty('--ll-reveal-y', `${y.toFixed(1)}px`);
  root.style.setProperty('--ll-reveal-r', `${radius.toFixed(1)}px`);
  root.style.setProperty('--ll-reveal-dur', `${duration}ms`);

  const doc = document as DocumentWithVT;

  if (typeof doc.startViewTransition === 'function') {
    if (activeTransition?.skipTransition) {
      try {
        activeTransition.skipTransition();
      } catch {
        // Ignore if already finished
      }
      activeTransition = null;
    }

    root.classList.add('ll-nova-reveal');

    let transition: ViewTransitionLike;
    try {
      transition = doc.startViewTransition(() => {
        flushSync(() => {
          commitUpdate();
        });
      });
    } catch {
      root.classList.remove('ll-nova-reveal');
      commitUpdate();
      return;
    }

    activeTransition = transition;

    const cleanupReveal = () => {
      if (activeTransition === transition) {
        activeTransition = null;
        root.classList.remove('ll-nova-reveal');
      }
    };

    const safetyTimer = window.setTimeout(cleanupReveal, duration + 220);

    transition.finished
      .catch(() => {})
      .finally(() => {
        window.clearTimeout(safetyTimer);
        cleanupReveal();
      });
    return;
  }

  // Fallback for browsers without View Transitions API: quiet neutral radial veil.
  cleanupFallbackOverlay();

  const overlay = document.createElement('div');
  overlay.className = 'll-nova-fallback-wipe';
  overlay.setAttribute('aria-hidden', 'true');
  document.body.appendChild(overlay);
  activeFallbackOverlay = overlay;

  const anim = overlay.animate(
    [
      { clipPath: `circle(0px at ${x}px ${y}px)`, opacity: 0.96 },
      { clipPath: `circle(${radius}px at ${x}px ${y}px)`, opacity: 1, offset: 0.58 },
      { clipPath: `circle(${radius}px at ${x}px ${y}px)`, opacity: 0 },
    ],
    {
      duration: duration + 100,
      easing: APPLE_EASE,
      fill: 'forwards',
    },
  );

  fallbackCleanupTimer = window.setTimeout(() => {
    commitUpdate();
  }, Math.round(duration * 0.15));

  anim.onfinish = cleanupFallbackOverlay;
  anim.oncancel = cleanupFallbackOverlay;
}
