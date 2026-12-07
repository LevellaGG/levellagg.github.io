import { animationFrames, defer, from, last, map, Observable, of, takeWhile, tap } from 'rxjs';
import { easeOutCubic, Slice, sliceAlpha, sliceAtPointer, targetRotation } from '../core/wheel-core.ts';

// Game-choice wheel (canvas). The math lives in core/wheel-core.ts.
// onPointer fires whenever a different slice comes under the pointer (also on the first draw)
export const WHEEL_SPIN_MS = 6000;

export interface Wheel {
  draw(rot?: number): void;
  // emits once and completes when the wheel stops; unsubscribing stops the animation
  spinTo(index: number): Observable<void>;
  readonly rotation: number;
  destroy(): void;
}

export function createWheel(canvas: HTMLCanvasElement, slices: Slice[], opts: { onPointer?(i: number): void } = {}): Wheel {
  const ctx = canvas.getContext('2d')!;
  let rotation = 0;
  let pointed = -1;
  let size = 0;
  let destroyed = false;

  function themeVars() {
    const cs = getComputedStyle(canvas);
    return {
      rgb: (cs.getPropertyValue('--neon-rgb') || '255, 46, 166').trim(),
      pixel: (cs.getPropertyValue('--pixel') || 'monospace').trim(),
      text: (cs.getPropertyValue('--text') || '#fff').trim(),
    };
  }

  // fit the canvas buffer to its real on-screen size (crispness on HiDPI)
  // hidden tab (display:none) -> clientWidth 0: don't draw and don't touch the buffer;
  // when shown, ResizeObserver redraws with the saved angle
  function fit(): boolean {
    const css = Math.round(canvas.clientWidth);
    if (!css) return false;
    const dpr = window.devicePixelRatio || 1;
    const px = Math.round(css * dpr);
    if (canvas.width !== px || canvas.height !== px) { canvas.width = px; canvas.height = px; }
    size = css;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  }

  function draw(rot?: number): void {
    if (rot !== undefined) rotation = rot;
    if (slices.length && opts.onPointer) {
      const i = sliceAtPointer(slices, rotation);
      if (i !== pointed) { pointed = i; opts.onPointer(i); }
    }
    if (!fit()) return;
    const v = themeVars();
    const c = size / 2;
    const pointerH = Math.max(14, size * 0.06);
    const r = c - pointerH * 0.55 - 4;
    ctx.clearRect(0, 0, size, size);

    // sectors
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(rotation);
    const n = slices.length;
    slices.forEach((s, i) => {
      const alpha = sliceAlpha(i, n);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, s.start, s.end);
      ctx.closePath();
      ctx.fillStyle = `rgba(${v.rgb}, ${alpha})`;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(0, 0, 0, .85)';
      ctx.stroke();
    });
    ctx.restore();

    // slice numbers (the full names are on the game cards below the wheel);
    // drawn unrotated so they always read upright
    const fontPx = Math.max(12, Math.min(26, size / 18));
    const numR = r * 0.78;
    ctx.font = `700 ${fontPx}px ${v.pixel}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    slices.forEach((s, i) => {
      const label = String(i + 1);
      // skip a number that would spill over the slice edges
      const arc = (s.end - s.start) * numR;
      if (arc < Math.max(fontPx, ctx.measureText(label).width) * 1.1) return;
      const a = rotation + (s.start + s.end) / 2;
      ctx.fillStyle = sliceAlpha(i, n) > 0.5 ? '#000' : v.text;
      ctx.fillText(label, c + Math.cos(a) * numR, c + Math.sin(a) * numR);
    });

    // rim and hub
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = `rgb(${v.rgb})`;
    ctx.shadowColor = `rgba(${v.rgb}, .7)`;
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(c, c, Math.max(8, size * 0.035), 0, Math.PI * 2);
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();

    // fixed pointer at the top, tip toward the center
    const top = c - r - pointerH * 0.45;
    ctx.beginPath();
    ctx.moveTo(c - pointerH * 0.55, top);
    ctx.lineTo(c + pointerH * 0.55, top);
    ctx.lineTo(c, top + pointerH);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.shadowColor = `rgba(${v.rgb}, .9)`;
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgb(${v.rgb})`;
    ctx.stroke();
  }

  function spinTo(index: number): Observable<void> {
    if (!slices.length) return of(undefined);
    return defer(() => {
      const start = rotation;
      const to = targetRotation(slices, index, start);
      return animationFrames().pipe(
        map(({ elapsed }) => Math.min(1, elapsed / WHEEL_SPIN_MS)),
        tap(t => draw(start + (to - start) * easeOutCubic(t))),
        takeWhile(t => t < 1, true),
        last(),
        map(() => { rotation = to % (Math.PI * 2); }),
      );
    });
  }

  // redraw on width change (responsive size)
  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => { if (canvas.isConnected) draw(); });
    ro.observe(canvas);
  }

  draw(0);
  // the pixel font may finish loading after the first frame
  if (document.fonts?.ready) {
    from(document.fonts.ready).subscribe(() => { if (!destroyed && canvas.isConnected) draw(); });
  }
  return {
    draw,
    spinTo,
    get rotation() { return rotation; },
    destroy() { destroyed = true; if (ro) ro.disconnect(); },
  };
}
