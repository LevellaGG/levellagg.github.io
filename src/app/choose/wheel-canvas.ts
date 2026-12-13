import { animationFrames, defer, from, last, map, Observable, of, takeWhile, tap } from 'rxjs';
import {
  easeOutQuint, KNOCKOUT_MS, NORMAL_SPIN_MS, Slice, sliceAlpha, sliceAtPointer, spinTurns, targetRotation,
} from '../core/wheel-core.ts';

// Game-choice wheel (canvas). The math lives in core/wheel-core.ts.
// onPointer fires whenever a different slice comes under the pointer (also on the first draw)

export interface Wheel {
  draw(rot?: number): void;
  // emits once and completes when the wheel stops; unsubscribing stops the animation
  spinTo(index: number, ms?: number): Observable<void>;
  // flashes the slice at `index` white, then fades it out; completes after the last frame
  knockOut(index: number): Observable<void>;
  // replaces the slices (after a knockout) and redraws at the current rotation
  setSlices(next: Slice[]): void;
  readonly rotation: number;
  destroy(): void;
}

export function createWheel(canvas: HTMLCanvasElement, initial: Slice[], opts: { onPointer?(s: Slice): void } = {}): Wheel {
  const ctx = canvas.getContext('2d')!;
  let slices = initial;
  let rotation = 0;
  let pointed = -1;
  let size = 0;
  let destroyed = false;
  // slice being knocked out and its progress 0..1 (drawn over its normal fill)
  let flash: { index: number; t: number } | null = null;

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

  // knockout fill: white blinks for the first half, then the white fades to transparent
  function flashFill(t: number, rgb: string): string {
    if (t < 0.5) return Math.floor(t * 8) % 2 === 0 ? '#fff' : `rgba(${rgb}, .85)`;
    return `rgba(255, 255, 255, ${(1 - (t - 0.5) / 0.5).toFixed(3)})`;
  }

  function draw(rot?: number): void {
    if (rot !== undefined) rotation = rot;
    if (slices.length && opts.onPointer) {
      const i = sliceAtPointer(slices, rotation);
      if (i !== pointed) { pointed = i; opts.onPointer(slices[i]); }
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
      ctx.fillStyle = flash && flash.index === i ? flashFill(flash.t, v.rgb) : `rgba(${v.rgb}, ${alpha})`;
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
    // the pixel font has a single weight: a bold request would be synthesized and smeared
    ctx.font = `400 ${fontPx}px ${v.pixel}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    slices.forEach((s, i) => {
      const label = String(s.num);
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

  function spinTo(index: number, ms = NORMAL_SPIN_MS): Observable<void> {
    if (!slices.length) return of(undefined);
    return defer(() => {
      const start = rotation;
      const to = targetRotation(slices, index, start, { turns: spinTurns(ms) });
      return animationFrames().pipe(
        map(({ elapsed }) => Math.min(1, elapsed / ms)),
        tap(t => draw(start + (to - start) * easeOutQuint(t))),
        takeWhile(t => t < 1, true),
        last(),
        map(() => { rotation = to % (Math.PI * 2); }),
      );
    });
  }

  function knockOut(index: number): Observable<void> {
    return defer(() =>
      animationFrames().pipe(
        map(({ elapsed }) => Math.min(1, elapsed / KNOCKOUT_MS)),
        tap(t => { flash = { index, t }; draw(); }),
        takeWhile(t => t < 1, true),
        last(),
        map(() => { flash = null; }),
      ),
    );
  }

  function setSlices(next: Slice[]): void {
    slices = next;
    pointed = -1;
    draw();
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
    knockOut,
    setSlices,
    get rotation() { return rotation; },
    destroy() { destroyed = true; if (ro) ro.disconnect(); },
  };
}
