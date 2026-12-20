// textures.js — procedural canvas textures: every surface gets blotch, speckle and a
// material-specific detail pass so nothing in the scene reads as flat colour.
// A seeded RNG keeps the archipelago identical on every load (screenshot poses
// must be deterministic).

export function seededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function canvasTexture(canvas, repeatX = 1, repeatY = 1, srgb = true) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 8;
  if (srgb) texture.encoding = THREE.sRGBEncoding;
  return texture;
}

// Sobel height-to-normal conversion, wrap-aware so tiled surfaces stay seamless.
export function normalMapFrom(sourceCanvas, strength) {
  const size = sourceCanvas.width;
  const src = sourceCanvas.getContext('2d').getImageData(0, 0, size, sourceCanvas.height);
  const out = makeCanvas(size, sourceCanvas.height);
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(size, sourceCanvas.height);
  const heightAt = (x, y) => {
    const xx = ((x % size) + size) % size;
    const yy = ((y % sourceCanvas.height) + sourceCanvas.height) % sourceCanvas.height;
    const i = (yy * size + xx) * 4;
    return (src.data[i] + src.data[i + 1] + src.data[i + 2]) / 765;
  };
  for (let y = 0; y < sourceCanvas.height; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (heightAt(x - 1, y) - heightAt(x + 1, y)) * strength;
      const dy = (heightAt(x, y - 1) - heightAt(x, y + 1)) * strength;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * size + x) * 4;
      img.data[i] = (dx * inv * 0.5 + 0.5) * 255;
      img.data[i + 1] = (dy * inv * 0.5 + 0.5) * 255;
      img.data[i + 2] = inv * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

function blotchAndSpeckle(ctx, size, rand, base, blotchColours, speckleCount) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = blotchColours[Math.floor(rand() * blotchColours.length)];
    ctx.globalAlpha = 0.10 + rand() * 0.16;
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, 14 + rand() * 60, 10 + rand() * 40, rand() * 3.2, 0, 6.3);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < speckleCount; i++) {
    const shade = rand();
    ctx.fillStyle = shade > 0.5 ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.22)';
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 2, 1 + rand() * 2);
  }
}

// Fine ground detail multiplied over the terrain vertex colours. Two octaves
// of blotch at different scales break up any visible tiling grid.
export function groundDetailTexture() {
  const size = 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(1207);
  blotchAndSpeckle(ctx, size, rand, '#98a28a', ['#76846a', '#aeb69c', '#66755c', '#8b977c'], 9000);
  for (let i = 0; i < 2600; i++) { // grass strokes
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(70,95,55,0.5)' : 'rgba(190,200,160,0.45)';
    const x = rand() * size, y = rand() * size;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 4, y - 3 - rand() * 5); ctx.stroke();
  }
  return canvas;
}

export function plasterTexture(tint) {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(tint.length * 977 + tint.charCodeAt(1));
  blotchAndSpeckle(ctx, size, rand, tint, ['#00000022', '#ffffff2a', '#8a7a5f'], 2600);
  for (let i = 0; i < 26; i++) { // rain streaks running down the wall
    ctx.fillStyle = 'rgba(70,60,45,0.16)';
    const x = rand() * size;
    ctx.fillRect(x, rand() * size * 0.4, 2 + rand() * 3, 40 + rand() * 120);
  }
  ctx.fillStyle = 'rgba(60,70,40,0.30)'; // moss at the foot of the wall
  ctx.fillRect(0, size - 26, size, 26);
  return canvas;
}

export function roofTileTexture() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(4411);
  ctx.fillStyle = '#7a4632';
  ctx.fillRect(0, 0, size, size);
  const rows = 8, cols = 8;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const warm = 0.82 + rand() * 0.4;
      ctx.fillStyle = `rgb(${Math.floor(150 * warm)},${Math.floor(84 * warm)},${Math.floor(56 * warm)})`;
      const x = c * (size / cols) + (r % 2) * 8, y = r * (size / rows);
      ctx.fillRect(x - 8, y, size / cols - 2, size / rows - 3);
      ctx.fillStyle = 'rgba(255,220,190,0.20)';
      ctx.fillRect(x - 8, y, size / cols - 2, 4);
      ctx.fillStyle = 'rgba(30,12,6,0.45)';
      ctx.fillRect(x - 8, y + size / rows - 7, size / cols - 2, 4);
    }
  }
  blotchAndSpeckleOverlay(ctx, size, rand, 1500);
  return canvas;
}

function blotchAndSpeckleOverlay(ctx, size, rand, count) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.20)';
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 2, 1 + rand() * 2);
  }
}

export function stoneTexture() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(9021);
  blotchAndSpeckle(ctx, size, rand, '#6d675e', ['#57524a', '#837b6f', '#4c4841'], 3200);
  ctx.strokeStyle = 'rgba(30,28,24,0.55)';
  ctx.lineWidth = 3;
  for (let r = 0; r <= 4; r++) { ctx.beginPath(); ctx.moveTo(0, r * 64); ctx.lineTo(size, r * 64); ctx.stroke(); }
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const x = c * 64 + (r % 2) * 32;
    ctx.beginPath(); ctx.moveTo(x, r * 64); ctx.lineTo(x, r * 64 + 64); ctx.stroke();
  }
  return canvas;
}

export function woodTexture() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(3313);
  ctx.fillStyle = '#7d5c3a';
  ctx.fillRect(0, 0, size, size);
  for (let plank = 0; plank < 6; plank++) {
    const y = plank * (size / 6);
    ctx.fillStyle = `rgba(${40 + rand() * 40},${24 + rand() * 24},10,0.28)`;
    ctx.fillRect(0, y, size, size / 6);
    for (let g = 0; g < 22; g++) {
      ctx.strokeStyle = `rgba(46,30,14,${0.15 + rand() * 0.25})`;
      ctx.beginPath();
      const gy = y + rand() * (size / 6);
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(size * 0.3, gy + (rand() - 0.5) * 6, size * 0.7, gy + (rand() - 0.5) * 6, size, gy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(20,12,5,0.7)';
    ctx.fillRect(0, y, size, 2);
  }
  return canvas;
}

export function asphaltTexture() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(5519);
  blotchAndSpeckle(ctx, size, rand, '#3c4046', ['#2f3339', '#4a4f57', '#55504a'], 7000);
  ctx.strokeStyle = 'rgba(18,19,22,0.6)';
  for (let i = 0; i < 9; i++) { // cracks
    ctx.beginPath();
    let x = rand() * size, y = rand() * size;
    ctx.moveTo(x, y);
    for (let s = 0; s < 6; s++) { x += (rand() - 0.5) * 60; y += (rand() - 0.5) * 60; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  return canvas;
}

// Full runway sheet: worn asphalt, threshold bars, centreline dashes, numbers.
export function runwayTexture() {
  const canvas = makeCanvas(256, 1024);
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(777);
  ctx.fillStyle = '#3a3e44';
  ctx.fillRect(0, 0, 256, 1024);
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.22)';
    ctx.fillRect(rand() * 256, rand() * 1024, 2, 2);
  }
  ctx.fillStyle = 'rgba(20,20,22,0.35)'; // tyre-polished touchdown zones
  ctx.fillRect(70, 120, 116, 200);
  ctx.fillRect(70, 704, 116, 200);
  ctx.fillStyle = '#e8e4d8';
  ctx.fillRect(10, 0, 7, 1024);
  ctx.fillRect(239, 0, 7, 1024);
  for (let i = 0; i < 8; i++) { // threshold piano keys, both ends
    ctx.fillRect(28 + i * 26, 26, 15, 92);
    ctx.fillRect(28 + i * 26, 906, 15, 92);
  }
  for (let y = 170; y < 880; y += 96) ctx.fillRect(121, y, 14, 54); // centreline
  ctx.font = '900 74px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('09', 128, 232);
  ctx.save();
  ctx.translate(128, 852);
  ctx.rotate(Math.PI);
  ctx.fillText('27', 0, 40);
  ctx.restore();
  for (let i = 0; i < 500; i++) { // paint wear
    ctx.fillStyle = 'rgba(58,62,68,0.5)';
    ctx.fillRect(rand() * 256, rand() * 1024, 3, 3);
  }
  return canvas;
}

export function foliageTexture() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(6203);
  blotchAndSpeckle(ctx, size, rand, '#33582f', ['#274a26', '#40663a', '#1f3d22', '#527a45'], 5200);
  for (let i = 0; i < 900; i++) { // leaf clusters catching light
    ctx.fillStyle = rand() > 0.6 ? 'rgba(150,190,110,0.35)' : 'rgba(16,34,18,0.4)';
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, 3 + rand() * 7, 2 + rand() * 5, rand() * 3, 0, 6.3);
    ctx.fill();
  }
  return canvas;
}

export function aircraftSkinTexture(baseColour, stripeColour) {
  const size = 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(1917);
  blotchAndSpeckle(ctx, size, rand, baseColour, ['#ffffff26', '#3a3f4522', '#8a7a5f1e'], 2400);
  ctx.fillStyle = stripeColour;
  ctx.fillRect(0, size * 0.58, size, size * 0.13);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(0, size * 0.55, size, 5);
  ctx.strokeStyle = 'rgba(40,44,50,0.4)'; // panel lines
  ctx.lineWidth = 2;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath(); ctx.moveTo(i * size / 6, 0); ctx.lineTo(i * size / 6, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * size / 6); ctx.lineTo(size, i * size / 6); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(30,33,38,0.55)'; // rivets along the panels
  for (let x = 8; x < size; x += 18) for (let p = 1; p < 6; p++) ctx.fillRect(x, p * size / 6 - 6, 2, 2);
  for (let i = 0; i < 22; i++) { // oil and exhaust streaks
    ctx.fillStyle = `rgba(35,30,24,${0.05 + rand() * 0.10})`;
    ctx.fillRect(rand() * size, rand() * size * 0.6, 3 + rand() * 5, 50 + rand() * 150);
  }
  return canvas;
}

export function cloudTexture() {
  const canvas = makeCanvas(256, 128);
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(808);
  for (let i = 0; i < 46; i++) {
    const x = 34 + rand() * 188, y = 44 + rand() * 42, r = 16 + rand() * 34;
    const grad = ctx.createRadialGradient(x, y - r * 0.25, 2, x, y, r);
    grad.addColorStop(0, 'rgba(255,246,235,0.55)');
    grad.addColorStop(0.65, 'rgba(226,232,242,0.30)');
    grad.addColorStop(1, 'rgba(190,200,218,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.3); ctx.fill();
  }
  return canvas;
}

export function foamTexture() {
  const canvas = makeCanvas(256, 64);
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(414);
  ctx.clearRect(0, 0, 256, 64);
  for (let i = 0; i < 700; i++) {
    const y = Math.pow(rand(), 1.6) * 64;
    ctx.fillStyle = `rgba(255,255,255,${0.75 * (1 - y / 64)})`;
    ctx.beginPath();
    ctx.ellipse(rand() * 256, y, 3 + rand() * 12, 1 + rand() * 3, 0, 0, 6.3);
    ctx.fill();
  }
  return canvas;
}

export function softDiscTexture() {
  const size = 128;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.5)');
  grad.addColorStop(0.7, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

export function roughnessTexture() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(2468);
  blotchAndSpeckle(ctx, size, rand, '#c8c8c8', ['#a8a8a8', '#e2e2e2', '#909090'], 4000);
  return canvas;
}
