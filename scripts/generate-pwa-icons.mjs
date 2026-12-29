import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.join(process.cwd(), 'public', 'icons');

// CRC32 table for PNG chunk checksums
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter: None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Signed distance to segment (for crisp anti-aliased lines)
function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const t = c1 / c2;
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function blendPixel(rgba, idx, r, g, b, alpha) {
  if (alpha <= 0) return;
  const a = clamp01(alpha);
  const inv = 1 - a;
  rgba[idx] = Math.round(rgba[idx] * inv + r * a);
  rgba[idx + 1] = Math.round(rgba[idx + 1] * inv + g * a);
  rgba[idx + 2] = Math.round(rgba[idx + 2] * inv + b * a);
  rgba[idx + 3] = 255;
}

/**
 * Renders a minimalist monochrome terminal icon:
 * pure #000000 canvas, hairline #27272a frame, and bright #f4f4f5
 * radar reticle + quadcopter X motif.
 */
function renderIconPng(size, { maskable = false } = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    rgba[i * 4] = 0;
    rgba[i * 4 + 1] = 0;
    rgba[i * 4 + 2] = 0;
    rgba[i * 4 + 3] = 255;
  }

  const cx = size / 2;
  const cy = size / 2;
  // Scale artwork into central 76% safe zone when maskable
  const scale = maskable ? size * 0.76 : size * 0.92;
  const half = scale / 2;
  const aa = Math.max(1, size / 180);

  const rotorOffset = scale * 0.255;
  const rotorRadius = scale * 0.125;
  const rotorStroke = Math.max(1.5, scale * 0.032);
  const armStroke = Math.max(1.5, scale * 0.036);
  const reticleRadius = scale * 0.43;
  const reticleStroke = Math.max(1.2, scale * 0.014);
  const hubSize = scale * 0.078;
  const frameInset = size * 0.06;
  const frameStroke = Math.max(1.2, size * 0.01);

  const rotors = [
    [cx - rotorOffset, cy - rotorOffset],
    [cx + rotorOffset, cy - rotorOffset],
    [cx - rotorOffset, cy + rotorOffset],
    [cx + rotorOffset, cy + rotorOffset],
  ];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const idx = (y * size + x) * 4;

      // Subtle hairline outer frame for non-maskable icons
      if (!maskable) {
        const dxEdge = Math.min(Math.abs(px - frameInset), Math.abs(px - (size - frameInset)));
        const dyEdge = Math.min(Math.abs(py - frameInset), Math.abs(py - (size - frameInset)));
        const inX = px >= frameInset - frameStroke && px <= size - frameInset + frameStroke;
        const inY = py >= frameInset - frameStroke && py <= size - frameInset + frameStroke;
        if (inX && inY) {
          const dFrame = Math.min(dxEdge, dyEdge);
          if (dFrame < frameStroke + aa) {
            const a = clamp01((frameStroke * 0.65 - dFrame) / aa + 0.5);
            blendPixel(rgba, idx, 63, 63, 70, a);
          }
        }
      }

      // Outer dashed radar reticle circle
      const dCenter = Math.hypot(px - cx, py - cy);
      const angle = Math.atan2(py - cy, px - cx);
      const dashPhase = ((angle + Math.PI) / (Math.PI * 2)) * 24;
      const isDash = dashPhase - Math.floor(dashPhase) < 0.52;
      const dReticle = Math.abs(dCenter - reticleRadius);
      if (isDash && dReticle < reticleStroke + aa) {
        const a = clamp01((reticleStroke * 0.6 - dReticle) / aa + 0.5);
        blendPixel(rgba, idx, 161, 161, 170, a * 0.65);
      }

      // Cardinal crosshair ticks at N/E/S/W
      const tickInner = half * 0.72;
      const tickOuter = half * 0.94;
      const dNorth = distToSegment(px, py, cx, cy - tickOuter, cx, cy - tickInner);
      const dSouth = distToSegment(px, py, cx, cy + tickInner, cx, cy + tickOuter);
      const dWest = distToSegment(px, py, cx - tickOuter, cy, cx - tickInner, cy);
      const dEast = distToSegment(px, py, cx + tickInner, cy, cx + tickOuter, cy);
      const dTick = Math.min(dNorth, dSouth, dWest, dEast);
      if (dTick < reticleStroke + aa) {
        const a = clamp01((reticleStroke * 0.85 - dTick) / aa + 0.5);
        blendPixel(rgba, idx, 244, 244, 245, a * 0.85);
      }

      // Quadcopter diagonal arms
      let dArm = Infinity;
      for (const [rx, ry] of rotors) {
        // Stop arm cleanly at rotor inner edge
        const dirX = rx - cx;
        const dirY = ry - cy;
        const len = Math.hypot(dirX, dirY);
        const ex = rx - (dirX / len) * (rotorRadius * 0.92);
        const ey = ry - (dirY / len) * (rotorRadius * 0.92);
        const d = distToSegment(px, py, cx, cy, ex, ey);
        if (d < dArm) dArm = d;
      }
      if (dArm < armStroke + aa) {
        const a = clamp01((armStroke * 0.55 - dArm) / aa + 0.5);
        blendPixel(rgba, idx, 244, 244, 245, a);
      }

      // Rotor guard rings + center dot
      for (const [rx, ry] of rotors) {
        const dr = Math.hypot(px - rx, py - ry);
        const dRing = Math.abs(dr - rotorRadius);
        if (dRing < rotorStroke + aa) {
          const a = clamp01((rotorStroke * 0.52 - dRing) / aa + 0.5);
          blendPixel(rgba, idx, 244, 244, 245, a);
        }
        const dotR = scale * 0.03;
        if (dr < dotR + aa) {
          const a = clamp01((dotR - dr) / aa + 0.5);
          blendPixel(rgba, idx, 244, 244, 245, a);
        }
      }

      // Rotated square drone body hub (diamond)
      const manhattan = Math.abs(px - cx) + Math.abs(py - cy);
      const hubOuter = hubSize * 1.4;
      if (manhattan < hubOuter + aa) {
        const a = clamp01((hubOuter - manhattan) / aa + 0.5);
        blendPixel(rgba, idx, 244, 244, 245, a);
      }
      // Inner core cutout with crisp terminal accent dot
      const hubInner = hubSize * 0.68;
      if (manhattan < hubInner + aa) {
        const a = clamp01((hubInner - manhattan) / aa + 0.5);
        blendPixel(rgba, idx, 0, 0, 0, a);
      }
      // Tiny green "GO" telemetry dot at center
      const coreDotR = scale * 0.025;
      if (dCenter < coreDotR + aa) {
        const a = clamp01((coreDotR - dCenter) / aa + 0.5);
        blendPixel(rgba, idx, 74, 222, 128, a);
      }
    }
  }

  return encodePng(size, size, rgba);
}

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" fill="#000000"/>
  <rect x="30" y="30" width="452" height="452" fill="none" stroke="#3f3f46" stroke-width="5"/>
  <circle cx="256" cy="256" r="202" fill="none" stroke="#a1a1aa" stroke-width="5" stroke-dasharray="26 24" opacity="0.65"/>
  <g stroke="#f4f4f5" stroke-width="9" stroke-linecap="square" opacity="0.9">
    <line x1="256" y1="36" x2="256" y2="86"/>
    <line x1="256" y1="426" x2="256" y2="476"/>
    <line x1="36" y1="256" x2="86" y2="256"/>
    <line x1="426" y1="256" x2="476" y2="256"/>
  </g>
  <g stroke="#f4f4f5" stroke-width="18" stroke-linecap="round">
    <line x1="256" y1="256" x2="176" y2="176"/>
    <line x1="256" y1="256" x2="336" y2="176"/>
    <line x1="256" y1="256" x2="176" y2="336"/>
    <line x1="256" y1="256" x2="336" y2="336"/>
  </g>
  <g fill="none" stroke="#f4f4f5" stroke-width="15">
    <circle cx="136" cy="136" r="59"/>
    <circle cx="376" cy="136" r="59"/>
    <circle cx="136" cy="376" r="59"/>
    <circle cx="376" cy="376" r="59"/>
  </g>
  <g fill="#f4f4f5">
    <circle cx="136" cy="136" r="14"/>
    <circle cx="376" cy="136" r="14"/>
    <circle cx="136" cy="376" r="14"/>
    <circle cx="376" cy="376" r="14"/>
  </g>
  <polygon points="256,204 308,256 256,308 204,256" fill="#f4f4f5"/>
  <polygon points="256,230 282,256 256,282 230,256" fill="#000000"/>
  <circle cx="256" cy="256" r="12" fill="#4ade80"/>
</svg>
`;

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  await Promise.all([
    fs.writeFile(path.join(OUT_DIR, 'icon-192.png'), renderIconPng(192)),
    fs.writeFile(path.join(OUT_DIR, 'icon-512.png'), renderIconPng(512)),
    fs.writeFile(
      path.join(OUT_DIR, 'icon-maskable-512.png'),
      renderIconPng(512, { maskable: true })
    ),
    fs.writeFile(path.join(OUT_DIR, 'apple-touch-icon.png'), renderIconPng(180)),
    fs.writeFile(path.join(OUT_DIR, 'icon.svg'), ICON_SVG, 'utf-8'),
  ]);
  console.log(`[generate-pwa-icons] Wrote 5 monochrome icons to ${OUT_DIR}`);
}

main();
