'use client'

import React, { useEffect, useRef } from 'react';
import Image from 'next/image';
import { PHOTO_GRADE_ID, gradePixel } from './photoGrade';

/** The hero field's characters, from darkest to brightest. */
const RAMP = '.·:-=+*&%#@';
/** The hero's character size. */
const FONT_PX = 11;
/** How long the reveal takes, from the lightest cell to the darkest. */
const REVEAL_MS = 450;
/** One lift for every character, so thin characters on black read about as bright as the photo. */
const CHAR_GAIN = 1.2;
/** Below 1, mid and dark patches get heavier characters, so their color has enough ink to show. */
const DENSITY_GAMMA = 0.5;
/** How far the slow wave pushes a cell's lightness up and down the ramp. */
const DRIFT = 0.13;
/** The resting characters redraw this often. They shift slowly, so 5fps is enough. */
const DRIFT_FRAME_MS = 200;
/** The share of cells that stay as characters over the revealed photo. */
const STRAYS = 0.05;
/** How long a cell stays a stray before another takes its place. */
const STRAY_MS = 1400;

/** A steady pseudo-random number from 0 to 1 for a pair of whole numbers. */
const hash = (a: number, b: number) => {
  const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

type Cell = { x: number; y: number; w: number; h: number; v: number; density: number; phase: number; color: string; light: string };

/**
 * A photo drawn in the hero's characters on black. Each character is the average color of
 * the patch of photo it stands for, and how light that patch is picks the character. The
 * hero's slow swirl nudges that lightness, so characters step along the ramp. On hover the
 * cells turn into the photo, lightest first, leaving a few stray characters flickering over it. The photo wears the grade from photoGrade, whose
 * filter definition (PhotoGradeDefs) must be on the page. Nothing draws off screen.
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
    let progress = 0;
    let target = 0;
    let raf = 0;
    let last = 0;
    let lastDraw = 0;
    let visible = false;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const render = (now: number) => {
      lastDraw = now;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const shift = reduceMotion.matches ? 0 : now * 0.0009;
      const top = RAMP.length - 1;
      const strays = !reduceMotion.matches;
      // Strays change character once per drift frame, not on every frame of a reveal.
      const frame = Math.floor(now / DRIFT_FRAME_MS);
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        let at = 0;
        if (cell.v > 1 - progress) {
          // Lighter than the reveal's level: left clear, so the photo shows. A few strays stay
          // behind, flicking through the characters, and the set of strays slowly turns over.
          if (!strays || hash(i, Math.floor(now / STRAY_MS + cell.phase)) > STRAYS) continue;
          // Drawn straight onto the photo in a light tint of the cell's color, with no black behind.
          ctx.fillStyle = cell.light;
          ctx.fillText(RAMP[Math.floor(hash(i, frame) * RAMP.length)], cell.x, cell.y);
          continue;
        } else {
          const v = cell.density + DRIFT * Math.sin(cell.phase - shift);
          at = v <= 0 ? 0 : v >= 1 ? top : Math.min(top, Math.floor(v * RAMP.length));
        }
        ctx.fillStyle = '#000';
        ctx.fillRect(cell.x, cell.y, cell.w, cell.h);
        ctx.fillStyle = cell.color;
        ctx.fillText(RAMP[at], cell.x, cell.y);
      }
    };

    const build = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      if (!w || !h || !img.complete || !img.naturalWidth) return;

      // Everything is laid out in device pixels and snapped, so there are no seams between cells.
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const fontPx = FONT_PX * dpr;
      ctx.font = `${fontPx}px ${getComputedStyle(box).fontFamily}`;
      ctx.textBaseline = 'top';
      const charWidth = ctx.measureText('@').width || fontPx * 0.6;
      const cols = Math.ceil(canvas.width / charWidth);
      const rows = Math.ceil(canvas.height / fontPx);

      // One pixel per character, cropped the way object-cover crops the photo: its average color.
      const sample = document.createElement('canvas');
      sample.width = cols;
      sample.height = rows;
      const sctx = sample.getContext('2d', { willReadFrequently: true });
      if (!sctx) return;
      // Place the whole photo the way object-cover does, then squeeze the box onto the grid. Only
      // the photo's proportions are used: its reported size changes with the screen's pixel density.
      const ratio = img.naturalWidth / img.naturalHeight;
      const coverW = ratio > w / h ? h * ratio : w;
      const coverH = ratio > w / h ? h : w / ratio;
      // Cells per CSS pixel. The last column and row can hang past the box, so this is not cols / w.
      const perX = canvas.width / charWidth / w;
      const perY = canvas.height / fontPx / h;
      sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(img, ((w - coverW) / 2) * perX, ((h - coverH) / 2) * perY, coverW * perX, coverH * perY);
      const data = sctx.getImageData(0, 0, cols, rows).data;
      // The same grade the photo wears, so a character matches the photo it turns into.
      for (let i = 0; i < data.length; i += 4) gradePixel(data, i);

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
            v: ((lum[i] - lo) / range) * 0.999,
            // Weight comes from the strongest channel, so a deep saturated color gets as much ink as a gray of the same strength.
            density: Math.pow(Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) / 255, DENSITY_GAMMA),
            phase: Math.sqrt(dx * dx + dy * dy) * 0.03 + Math.atan2(dy, dx) * 2,
            color: `rgb(${Math.min(255, Math.round(data[i * 4] * CHAR_GAIN))},${Math.min(255, Math.round(data[i * 4 + 1] * CHAR_GAIN))},${Math.min(255, Math.round(data[i * 4 + 2] * CHAR_GAIN))})`,
            light: `rgb(${Math.round(255 - (255 - data[i * 4]) * 0.3)},${Math.round(255 - (255 - data[i * 4 + 1]) * 0.3)},${Math.round(255 - (255 - data[i * 4 + 2]) * 0.3)})`,
          });
        }
      }
      render(performance.now());
      start();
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

    /** Keeps drawing while a reveal is moving, or while the card is on screen. */
    const start = () => {
      if (raf || document.hidden) return;
      const drifting = visible && !reduceMotion.matches;
      if (progress === target && !drifting) return;
      raf = requestAnimationFrame(tick);
    };

    const go = (to: number) => {
      target = to;
      if (reduceMotion.matches) {
        progress = to;
        render(performance.now());
        return;
      }
      last = performance.now();
      start();
    };
    const onEnter = () => go(1);
    const onLeave = () => go(0);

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
      <Image
        ref={imgRef}
        src={src}
        alt=""
        fill
        sizes={sizes}
        className="object-cover"
        style={{ filter: `url(#${PHOTO_GRADE_ID})` }}
      />
      {/* A soft vignette, part of the grade */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.4) 100%)' }}
      />
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />
    </div>
  );
}
