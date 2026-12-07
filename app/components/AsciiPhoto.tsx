'use client'

import React, { useEffect, useRef } from 'react';
import Image from 'next/image';

/** The hero field's characters, from darkest to brightest. */
const RAMP = '.·:-=+*&%#@';
/** The hero's character size. */
const FONT_PX = 11;

/**
 * A photo under the hero's ASCII texture: the picture sits dimmed in grey, and its light
 * areas are redrawn in characters on top. Hovering clears the texture and shows the photo.
 * The texture is drawn once per size, so it costs nothing while the page is idle.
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

    const draw = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      if (!w || !h || !img.complete || !img.naturalWidth) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = `${FONT_PX}px ${getComputedStyle(box).fontFamily}`;
      ctx.textBaseline = 'top';
      const charWidth = ctx.measureText('@').width || FONT_PX * 0.6;
      const cols = Math.ceil(w / charWidth);
      const rows = Math.ceil(h / FONT_PX);

      // One pixel per character, cropped the way object-cover crops the photo.
      const sample = document.createElement('canvas');
      sample.width = cols;
      sample.height = rows;
      const sctx = sample.getContext('2d', { willReadFrequently: true });
      if (!sctx) return;
      const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const sw = w / scale;
      const sh = h / scale;
      sctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, cols, rows);
      const data = sctx.getImageData(0, 0, cols, rows).data;

      // Stretch the photo's own range, so a dim photo still gets a full spread of characters.
      const lum = new Float32Array(cols * rows);
      let lo = 1;
      let hi = 0;
      for (let i = 0; i < lum.length; i++) {
        const v = (data[i * 4] * 0.2126 + data[i * 4 + 1] * 0.7152 + data[i * 4 + 2] * 0.0722) / 255;
        lum[i] = v;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      const range = Math.max(hi - lo, 0.001);

      ctx.clearRect(0, 0, w, h);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const v = (lum[r * cols + c] - lo) / range;
          if (v < 0.12) continue;
          ctx.fillStyle = `rgba(255,255,255,${(0.08 + v * 0.5).toFixed(2)})`;
          ctx.fillText(RAMP[Math.min(RAMP.length - 1, Math.floor(v * RAMP.length))], c * charWidth, r * FONT_PX);
        }
      }
    };

    draw();
    img.addEventListener('load', draw);
    document.fonts?.ready.then(draw).catch(() => {});
    const ro = new ResizeObserver(draw);
    ro.observe(box);
    return () => {
      img.removeEventListener('load', draw);
      ro.disconnect();
    };
  }, [src]);

  return (
    <div ref={boxRef} className="group absolute inset-0 bg-black">
      <Image
        ref={imgRef}
        src={src}
        alt=""
        fill
        sizes={sizes}
        className="object-cover grayscale brightness-[0.6] contrast-125 transition-[filter] duration-300 group-hover:grayscale-0 group-hover:brightness-100 group-hover:contrast-100"
      />
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-300 group-hover:opacity-0"
        aria-hidden="true"
      />
    </div>
  );
}
