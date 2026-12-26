import { useEffect, useRef } from 'react';

function findScrollParent(target: HTMLElement | null, boundary: HTMLElement): HTMLElement | null {
  let node = target;
  while (node && node !== boundary) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 2) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

/**
 * Lightweight 1:1 finger-tracking iOS swipe-down-to-dismiss hook for bottom sheets.
 */
export function useSheetSwipe(open: boolean, onClose: () => void) {
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const sheet = sheetRef.current;
    const backdrop = backdropRef.current;
    if (!open || !sheet || !backdrop) return;

    let startX = 0;
    let startY = 0;
    let lastY = 0;
    let lastTime = 0;
    let velocityY = 0;
    let currentDy = 0;
    let dragging = false;
    let axis: 'none' | 'vertical' | 'horizontal' = 'none';
    let eligible = false;
    let closing = false;
    let timerId: number | null = null;

    const reset = (animate: boolean) => {
      const ease = '220ms cubic-bezier(0.32, 0.72, 0, 1)';
      sheet.style.transition = animate ? `transform ${ease}` : 'none';
      sheet.style.transform = 'translate3d(0px, 0px, 0px)';
      backdrop.style.transition = animate ? `opacity ${ease}` : 'none';
      backdrop.style.opacity = '';
    };

    const dismiss = () => {
      if (closing) return;
      closing = true;
      const ease = '190ms cubic-bezier(0.32, 0.72, 0, 1)';
      sheet.style.transition = `transform ${ease}, opacity ${ease}`;
      sheet.style.transform = `translate3d(0px, ${Math.max(220, sheet.offsetHeight + 24)}px, 0px)`;
      sheet.style.opacity = '0.6';
      backdrop.style.transition = `opacity ${ease}`;
      backdrop.style.opacity = '0';
      timerId = window.setTimeout(() => {
        timerId = null;
        onCloseRef.current();
      }, 175);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (closing || e.touches.length !== 1) return;
      // Only attach drag-down when sheet is docked as a mobile bottom sheet (< 640px)
      if (window.innerWidth >= 640) return;

      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select')) return;

      const scrollParent = findScrollParent(target, sheet);
      if (scrollParent && scrollParent.scrollTop > 2) {
        eligible = false;
        return;
      }

      const t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      lastY = t.clientY;
      lastTime = performance.now();
      velocityY = 0;
      currentDy = 0;
      dragging = false;
      axis = 'none';
      eligible = true;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!eligible || closing || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (axis === 'none') {
        if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
        if (dy > 0 && Math.abs(dy) > Math.abs(dx) * 1.15) {
          axis = 'vertical';
          // Re-verify inner scroll top right before capturing downward drag
          const scrollParent = findScrollParent(e.target as HTMLElement | null, sheet);
          if (scrollParent && scrollParent.scrollTop > 2) {
            eligible = false;
            return;
          }
        } else {
          axis = 'horizontal';
          eligible = false;
          return;
        }
      }

      if (axis !== 'vertical') return;
      if (dy <= 0 && !dragging) {
        eligible = false;
        return;
      }

      if (e.cancelable) e.preventDefault();
      dragging = true;

      const now = performance.now();
      const dt = Math.max(1, now - lastTime);
      const instantV = (t.clientY - lastY) / dt;
      velocityY = velocityY * 0.4 + instantV * 0.6;
      lastY = t.clientY;
      lastTime = now;

      const clamped = dy >= 0 ? dy : -Math.min(18, (-dy * 18) / (-dy + 60));
      currentDy = clamped;

      sheet.style.transition = 'none';
      sheet.style.transform = `translate3d(0px, ${clamped.toFixed(1)}px, 0px)`;

      const sheetH = Math.max(200, sheet.offsetHeight);
      const fade = Math.max(0.18, 1 - Math.max(0, clamped) / (sheetH * 1.15));
      backdrop.style.transition = 'none';
      backdrop.style.opacity = fade.toFixed(3);
    };

    const onTouchEnd = () => {
      if (!dragging || closing) {
        eligible = false;
        dragging = false;
        axis = 'none';
        return;
      }
      const dy = currentDy;
      const vy = velocityY;
      eligible = false;
      dragging = false;
      axis = 'none';
      currentDy = 0;
      velocityY = 0;

      if (dy >= 88 || (dy >= 24 && vy >= 0.42)) {
        dismiss();
      } else {
        reset(true);
      }
    };

    sheet.addEventListener('touchstart', onTouchStart, { passive: true });
    sheet.addEventListener('touchmove', onTouchMove, { passive: false });
    sheet.addEventListener('touchend', onTouchEnd, { passive: true });
    sheet.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      sheet.removeEventListener('touchstart', onTouchStart);
      sheet.removeEventListener('touchmove', onTouchMove);
      sheet.removeEventListener('touchend', onTouchEnd);
      sheet.removeEventListener('touchcancel', onTouchEnd);
      sheet.style.transition = '';
      sheet.style.transform = '';
      sheet.style.opacity = '';
      backdrop.style.transition = '';
      backdrop.style.opacity = '';
    };
  }, [open]);

  return { backdropRef, sheetRef };
}
