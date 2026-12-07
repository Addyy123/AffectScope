import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFramePixels, computeCoverCropRect } from './camera-quality';

test('computeCoverCropRect center-crops 16:9 webcam stream cleanly into 4:3 stage', () => {
  const rect = computeCoverCropRect(1280, 720, 4 / 3);
  assert.equal(rect.sh, 720);
  assert.equal(rect.sw, 960);
  assert.equal(rect.sx, 160);
  assert.equal(rect.sy, 0);
});

test('computeCoverCropRect handles portrait mobile stream into 4:3 stage', () => {
  const rect = computeCoverCropRect(720, 1280, 4 / 3);
  assert.equal(rect.sw, 720);
  assert.equal(rect.sh, 540);
  assert.equal(rect.sx, 0);
  assert.equal(rect.sy, 370);
});

test('analyzeFramePixels classifies dark, optimal, and bright scenes accurately', () => {
  const w = 32;
  const h = 24;

  const makeSolidFrame = (value: number) => {
    const arr = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      arr[i * 4] = value;
      arr[i * 4 + 1] = value;
      arr[i * 4 + 2] = value;
      arr[i * 4 + 3] = 255;
    }
    return arr;
  };

  const darkRes = analyzeFramePixels(makeSolidFrame(25), w, h);
  assert.equal(darkRes.metrics.lightingStatus, 'dark');
  assert.equal(darkRes.metrics.sharpnessStatus, 'blurry');

  const brightRes = analyzeFramePixels(makeSolidFrame(240), w, h);
  assert.equal(brightRes.metrics.lightingStatus, 'bright');

  // High-contrast checkerboard simulates sharp optical edges with optimal mid luminance
  const sharpArr = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const val = (x + y) % 2 === 0 ? 180 : 80;
      const idx = (y * w + x) * 4;
      sharpArr[idx] = val;
      sharpArr[idx + 1] = val;
      sharpArr[idx + 2] = val;
      sharpArr[idx + 3] = 255;
    }
  }
  const sharpRes = analyzeFramePixels(sharpArr, w, h);
  assert.equal(sharpRes.metrics.lightingStatus, 'optimal');
  assert.equal(sharpRes.metrics.sharpnessStatus, 'sharp');

  // Identical consecutive frame has zero motion delta
  const steadyRes = analyzeFramePixels(sharpArr, w, h, sharpRes.luma);
  assert.equal(steadyRes.metrics.motionDelta, 0);
  assert.equal(steadyRes.metrics.stabilityStatus, 'steady');

  // Large change between consecutive frames triggers moving status
  const movingRes = analyzeFramePixels(makeSolidFrame(220), w, h, darkRes.luma);
  assert.equal(movingRes.metrics.stabilityStatus, 'moving');
  assert.ok(movingRes.metrics.motionDelta > 50);
});
