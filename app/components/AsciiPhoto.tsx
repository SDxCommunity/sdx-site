'use client'

import React, { useEffect, useRef } from 'react';
import Image from 'next/image';

/** The hero field's characters, from darkest to brightest. */
const RAMP = '.·:-=+*&%#@';
/** The hero's character size. */
const FONT_PX = 11;
/** How long the reveal takes to cross the whole photo. */
const REVEAL_MS = 520;
/** The most a cell's photo is darkened behind its character. */
const MAX_DIM = 0.85;
/** How far the slow wave pushes a cell's lightness up and down the ramp. */
const DRIFT = 0.13;
/** The resting characters redraw this often. They shift slowly, so about 12fps is enough. */
const DRIFT_FRAME_MS = 80;

type Cell = { x: number; y: number; w: number; h: number; v: number; gain: number; phase: number; color: string; at: number };

/**
 * A photo drawn in the hero's characters. Each character takes the average color of the
 * patch of photo behind it, over the dimmed photo. On hover the characters give way to the
 * photo one by one, in a wave from the pointer. At rest the hero's slow swirl passes through the
 * characters: it nudges each cell's lightness, so its character steps along the ramp. The canvas
 * stops drawing when it is off screen or fully revealed.
 */
export default function AsciiPhoto({ src, sizes }: { src: string; sizes?: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!box || !img || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cells: Cell[] = [];
    let jitter = new Float32Array(0);
    let progress = 0;
    let target = 0;
    let raf = 0;
    let last = 0;
    let fontPx = FONT_PX;
    let ink: number[] = [];
    let lastDraw = 0;
    let visible = false;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const render = (now: number) => {
      lastDraw = now;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const sweep = progress * 1.17;
      const shift = reduceMotion.matches ? 0 : now * 0.0009;
      const top = RAMP.length - 1;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        // Reached by the wave: left clear, so the photo shows.
        if (sweep > cell.at) continue;
        const v = cell.v + DRIFT * Math.sin(cell.phase - shift);
        const at = v <= 0 ? 0 : v >= 1 ? top : Math.min(top, Math.floor(v * RAMP.length));
        // Darken the photo by the light the character adds, so the cell stays as bright as the bare photo.
        ctx.fillStyle = `rgba(0,0,0,${Math.min(MAX_DIM, ink[at] * cell.gain).toFixed(3)})`;
        ctx.fillRect(cell.x, cell.y, cell.w, cell.h);
        ctx.fillStyle = cell.color;
        ctx.fillText(RAMP[at], cell.x, cell.y);
      }
    };

    const build = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      if (!w || !h || !img.complete || !img.naturalWidth) return;

      // Everything is laid out in device pixels and snapped, so the veil has no seams between cells.
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      fontPx = FONT_PX * dpr;
      ctx.font = `${fontPx}px ${getComputedStyle(box).fontFamily}`;
      ctx.textBaseline = 'top';
      const charWidth = ctx.measureText('@').width || fontPx * 0.6;
      const cols = Math.ceil(canvas.width / charWidth);
      const rows = Math.ceil(canvas.height / fontPx);

      // How much of its cell each character inks, measured from the font itself.
      const cellW = Math.max(1, Math.round(charWidth));
      const cellH = Math.max(1, Math.round(fontPx));
      const probe = document.createElement('canvas');
      probe.width = cellW;
      probe.height = cellH;
      const pctx = probe.getContext('2d', { willReadFrequently: true });
      if (!pctx) return;
      pctx.font = ctx.font;
      pctx.textBaseline = 'top';
      pctx.fillStyle = '#fff';
      ink = Array.from(RAMP).map((ch) => {
        pctx.clearRect(0, 0, cellW, cellH);
        pctx.fillText(ch, 0, 0);
        const a = pctx.getImageData(0, 0, cellW, cellH).data;
        let sum = 0;
        for (let i = 3; i < a.length; i += 4) sum += a[i];
        return sum / (255 * cellW * cellH);
      });

      // One pixel per character, cropped the way object-cover crops the photo: its average color.
      const sample = document.createElement('canvas');
      sample.width = cols;
      sample.height = rows;
      const sctx = sample.getContext('2d', { willReadFrequently: true });
      if (!sctx) return;
      const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const sw = w / scale;
      const sh = h / scale;
      sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, cols, rows);
      const data = sctx.getImageData(0, 0, cols, rows).data;

      // Stretch the photo's own range, so a dim photo still gets a full spread of characters.
      let lo = 1;
      let hi = 0;
      const lum = new Float32Array(cols * rows);
      for (let i = 0; i < lum.length; i++) {
        const v = (data[i * 4] * 0.2126 + data[i * 4 + 1] * 0.7152 + data[i * 4 + 2] * 0.0722) / 255;
        lum[i] = v;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      const range = Math.max(hi - lo, 0.001);

      cells = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          const v = (lum[i] - lo) / range;
          // The patch's hue at a brightness set by how light the patch is, so dark patches stay readable.
          const red = data[i * 4];
          const green = data[i * 4 + 1];
          const blue = data[i * 4 + 2];
          const lift = (95 + 160 * v) / Math.max(red, green, blue, 1);
          // The hero swirl's phase at this cell: distance from the center plus the angle around it.
          const dx = (c * charWidth - canvas.width / 2) / dpr;
          const dy = (r * fontPx - canvas.height / 2) / dpr;
          const x = Math.round(c * charWidth);
          const y = Math.round(r * fontPx);
          cells.push({
            x,
            y,
            w: Math.round((c + 1) * charWidth) - x,
            h: Math.round((r + 1) * fontPx) - y,
            v,
            gain: Math.min(lift, 255 / Math.max(red, green, blue, 1)),
            phase: Math.sqrt(dx * dx + dy * dy) * 0.03 + Math.atan2(dy, dx) * 2,
            color: `rgb(${Math.min(255, Math.round(red * lift))},${Math.min(255, Math.round(green * lift))},${Math.min(255, Math.round(blue * lift))})`,
            at: 0,
          });
        }
      }
      jitter = new Float32Array(cells.length);
      for (let i = 0; i < jitter.length; i++) jitter[i] = Math.random() * 0.16;
      aim(canvas.width / 2, canvas.height / 2);
      ctx.font = `${fontPx}px ${getComputedStyle(box).fontFamily}`;
      ctx.textBaseline = 'top';
      render(performance.now());
      start();
    };

    /** Orders the cells by distance from a point, in device pixels, with a little noise so the front is ragged. */
    const aim = (px: number, py: number) => {
      const far = Math.max(
        Math.hypot(px, py),
        Math.hypot(canvas.width - px, py),
        Math.hypot(px, canvas.height - py),
        Math.hypot(canvas.width - px, canvas.height - py),
        1,
      );
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        cell.at = Math.hypot(cell.x + cell.w / 2 - px, cell.y + cell.h / 2 - py) / far + jitter[i];
      }
    };

    const tick = (now: number) => {
      raf = 0;
      if (progress !== target) {
        const step = Math.min(now - last, 50) / REVEAL_MS;
        progress = target > progress ? Math.min(target, progress + step) : Math.max(target, progress - step);
        render(now);
      } else if (now - lastDraw >= DRIFT_FRAME_MS) {
        render(now);
      }
      last = now;
      start();
    };

    /** Keeps drawing while a wave is moving, or while resting characters are on screen. */
    const start = () => {
      if (raf || document.hidden) return;
      const drifting = visible && progress < 1 && !reduceMotion.matches;
      if (progress === target && !drifting) return;
      raf = requestAnimationFrame(tick);
    };

    const go = (to: number, e: PointerEvent) => {
      // Only re-aim from rest, so a wave already moving does not jump.
      if (progress === 0 || progress === 1) {
        const rect = box.getBoundingClientRect();
        const k = canvas.width / (rect.width || 1);
        aim((e.clientX - rect.left) * k, (e.clientY - rect.top) * k);
      }
      target = to;
      if (reduceMotion.matches) {
        progress = to;
        render(performance.now());
        return;
      }
      last = performance.now();
      start();
    };
    const onEnter = (e: PointerEvent) => go(1, e);
    const onLeave = (e: PointerEvent) => go(0, e);

    build();
    img.addEventListener('load', build);
    document.fonts?.ready.then(build).catch(() => {});
    const ro = new ResizeObserver(build);
    ro.observe(box);
    const io = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      start();
    });
    io.observe(box);
    document.addEventListener('visibilitychange', start);
    box.addEventListener('pointerenter', onEnter);
    box.addEventListener('pointerleave', onLeave);
    return () => {
      img.removeEventListener('load', build);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', start);
      box.removeEventListener('pointerenter', onEnter);
      box.removeEventListener('pointerleave', onLeave);
      cancelAnimationFrame(raf);
    };
  }, [src]);

  return (
    <div ref={boxRef} className="absolute inset-0 bg-black">
      <Image ref={imgRef} src={src} alt="" fill sizes={sizes} className="object-cover" />
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />
    </div>
  );
}
