#!/usr/bin/env node
/**
 * Genera los iconos de Nacho Fit (monograma "NF" minimalista sobre fondo oscuro)
 * en todos los tamaños que pide una PWA, incluido el apple-touch-icon de iOS.
 *
 * Uso: node scripts/generate-icons.mjs
 * Requiere `sharp` (viene como dependencia de Next.js).
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const BG_TOP = '#17171a';
const BG_BOTTOM = '#0a0a0b';
const INK = '#f2f4f8';
const ACCENT = '#b8f15b';

/** Monograma dibujado con polígonos (no depende de fuentes instaladas). */
function monogram(scale = 1) {
  // Diseñado en una caja de 512x512 centrado en (256, 256).
  const t = (x, y) => `${256 + (x - 256) * scale},${256 + (y - 256) * scale}`;
  const poly = (pts) => `<polygon points="${pts.map(([x, y]) => t(x, y)).join(' ')}"/>`;
  const top = 160;
  const bottom = 352;
  const w = 42; // grosor del trazo
  return `
    <g fill="${INK}">
      ${poly([[118, top], [118 + w, top], [118 + w, bottom], [118, bottom]])}
      ${poly([[212, top], [212 + w, top], [212 + w, bottom], [212, bottom]])}
      ${poly([[118, top], [118 + w, top], [212 + w, bottom], [212, bottom]])}
      ${poly([[290, top], [290 + w, top], [290 + w, bottom], [290, bottom]])}
      ${poly([[290, top], [396, top], [396, top + w], [290, top + w]])}
      ${poly([[290, 236], [376, 236], [376, 236 + 38], [290, 236 + 38]])}
    </g>
    <g fill="${ACCENT}">
      ${poly([[118, 384], [396, 384], [396, 398], [118, 398]])}
    </g>`;
}

function svg({ size = 512, rounded = false, scale = 1 }) {
  const radius = rounded ? 112 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${BG_TOP}"/>
      <stop offset="1" stop-color="${BG_BOTTOM}"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${radius}" fill="url(#bg)"/>
  ${monogram(scale)}
</svg>`;
}

async function png(svgText, size, out) {
  await sharp(Buffer.from(svgText), { density: 384 }).resize(size, size).png({ compressionLevel: 9 }).toFile(out);
  console.log('  ✓', path.relative(process.cwd(), out));
}

/** ICO con imágenes PNG embebidas (formato admitido por todos los navegadores actuales). */
async function ico(svgText, sizes, out) {
  const images = await Promise.all(
    sizes.map((s) => sharp(Buffer.from(svgText), { density: 384 }).resize(s, s).png().toBuffer())
  );
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const dir = Buffer.alloc(16 * images.length);
  let offset = 6 + dir.length;
  images.forEach((img, i) => {
    const s = sizes[i];
    dir.writeUInt8(s >= 256 ? 0 : s, i * 16);
    dir.writeUInt8(s >= 256 ? 0 : s, i * 16 + 1);
    dir.writeUInt8(0, i * 16 + 2);
    dir.writeUInt8(0, i * 16 + 3);
    dir.writeUInt16LE(1, i * 16 + 4);
    dir.writeUInt16LE(32, i * 16 + 6);
    dir.writeUInt32LE(img.length, i * 16 + 8);
    dir.writeUInt32LE(offset, i * 16 + 12);
    offset += img.length;
  });
  fs.writeFileSync(out, Buffer.concat([header, dir, ...images]));
  console.log('  ✓', path.relative(process.cwd(), out));
}

async function main() {
  const iconsDir = path.resolve('public/icons');
  fs.mkdirSync(iconsDir, { recursive: true });

  const fullBleed = svg({});
  // Maskable: el contenido dentro del 80 % central (zona segura de Android).
  const maskable = svg({ scale: 0.78 });
  const rounded = svg({ rounded: true });

  fs.writeFileSync(path.join(iconsDir, 'icon.svg'), rounded);
  console.log('Generando iconos de Nacho Fit…');
  for (const size of [48, 72, 96, 128, 144, 152, 192, 256, 384, 512]) {
    await png(fullBleed, size, path.join(iconsDir, `icon-${size}.png`));
  }
  await png(maskable, 192, path.join(iconsDir, 'icon-maskable-192.png'));
  await png(maskable, 512, path.join(iconsDir, 'icon-maskable-512.png'));
  // iOS: 180x180, sin transparencia (iOS aplica su propia máscara redondeada).
  await png(fullBleed, 180, path.join(iconsDir, 'apple-touch-icon.png'));
  await png(fullBleed, 180, path.resolve('public/apple-touch-icon.png'));
  await png(rounded, 32, path.join(iconsDir, 'favicon-32.png'));
  await png(rounded, 16, path.join(iconsDir, 'favicon-16.png'));
  await ico(rounded, [16, 32, 48], path.resolve('src/app/favicon.ico'));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
