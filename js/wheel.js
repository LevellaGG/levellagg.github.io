// Game-choice wheel (canvas). The math lives in wheel-core.js
// createWheel(canvas, slices, { onPointer(index) }) -> { draw(rotation), spinTo(index) -> Promise<void>, destroy() }
// onPointer fires whenever a different slice comes under the pointer (also on the first draw)
const WHEEL_SPIN_MS = 6000;

function createWheel(canvas, slices, opts = {}) {
  const ctx = canvas.getContext('2d');
  let rotation = 0;
  let pointed = -1;
  let size = 0;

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
  function fit() {
    const css = Math.round(canvas.clientWidth);
    if (!css) return false;
    const dpr = window.devicePixelRatio || 1;
    const px = Math.round(css * dpr);
    if (canvas.width !== px || canvas.height !== px) { canvas.width = px; canvas.height = px; }
    size = css;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  }

  function draw(rot) {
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

  function spinTo(index) {
    if (!slices.length) return Promise.resolve();
    const from = rotation;
    const to = targetRotation(slices, index, from);
    return new Promise(resolve => {
      let t0 = null;
      function frame(now) {
        if (t0 === null) t0 = now;
        const t = Math.min(1, (now - t0) / WHEEL_SPIN_MS);
        draw(from + (to - from) * easeOutCubic(t));
        if (t < 1) requestAnimationFrame(frame);
        else { rotation = to % (Math.PI * 2); resolve(); }
      }
      requestAnimationFrame(frame);
    });
  }

  // redraw on width change (responsive size)
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => { if (canvas.isConnected) draw(); });
    ro.observe(canvas);
  }

  draw(0);
  // the pixel font may finish loading after the first frame
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (canvas.isConnected) draw(); });
  return {
    draw,
    spinTo,
    get rotation() { return rotation; },
    destroy() { if (ro) ro.disconnect(); },
  };
}
