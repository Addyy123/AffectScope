import { FrameQualityMetrics } from './emotion-types';

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Computes the exact center-crop rectangle (matching CSS object-cover) from a native
 * camera stream (videoWidth x videoHeight) into a target stage aspect ratio (e.g. 4/3).
 * Guarantees that normalized bounding boxes and keypoints align 1:1 with the live video.
 */
export function computeCoverCropRect(
  sourceWidth: number,
  sourceHeight: number,
  targetAspectRatio = 4 / 3
): CropRect {
  const safeW = Math.max(1, Math.round(sourceWidth));
  const safeH = Math.max(1, Math.round(sourceHeight));
  const sourceAspect = safeW / safeH;

  if (Math.abs(sourceAspect - targetAspectRatio) < 0.005) {
    return { sx: 0, sy: 0, sw: safeW, sh: safeH };
  }

  if (sourceAspect > targetAspectRatio) {
    // Wider than target (e.g., 16:9 webcam into 4:3 stage) -> crop left & right
    const sw = Math.round(safeH * targetAspectRatio);
    const sx = Math.round((safeW - sw) / 2);
    return { sx, sy: 0, sw, sh: safeH };
  }

  // Taller than target (e.g., portrait mobile camera into 4:3 stage) -> crop top & bottom
  const sh = Math.round(safeW / targetAspectRatio);
  const sy = Math.round((safeH - sh) / 2);
  return { sx: 0, sy, sw: safeW, sh };
}

/**
 * Computes luminance, Laplacian edge sharpness, and frame-to-frame motion stability
 * from a downsampled RGBA pixel buffer (e.g. 160x120) so live camera frames can be
 * screened for lighting quality and motion blur before inference.
 */
export function analyzeFramePixels(
  rgba: Uint8ClampedArray | number[],
  width: number,
  height: number,
  previousLuma?: Float32Array | null
): { metrics: FrameQualityMetrics; luma: Float32Array } {
  const pixelCount = Math.max(1, width * height);
  const luma = new Float32Array(pixelCount);

  // Focus lighting assessment on the central 60% face zone where the subject sits
  const xMin = Math.floor(width * 0.2);
  const xMax = Math.ceil(width * 0.8);
  const yMin = Math.floor(height * 0.15);
  const yMax = Math.ceil(height * 0.85);

  let centerLumaSum = 0;
  let centerPixelCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const base = idx * 4;
      const r = rgba[base] ?? 0;
      const g = rgba[base + 1] ?? 0;
      const b = rgba[base + 2] ?? 0;
      const yVal = 0.299 * r + 0.587 * g + 0.114 * b;
      luma[idx] = yVal;

      if (x >= xMin && x < xMax && y >= yMin && y < yMax) {
        centerLumaSum += yVal;
        centerPixelCount++;
      }
    }
  }

  const brightness = Math.round((centerLumaSum / Math.max(1, centerPixelCount)) * 10) / 10;

  // Discrete Laplacian variance on center face zone to measure optical focus / blur
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  const startY = Math.max(1, yMin);
  const endY = Math.min(height - 1, yMax);
  const startX = Math.max(1, xMin);
  const endX = Math.min(width - 1, xMax);

  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const i = y * width + x;
      const lap =
        luma[i - width] +
        luma[i + width] +
        luma[i - 1] +
        luma[i + 1] -
        4 * luma[i];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }

  const meanLap = lapCount > 0 ? lapSum / lapCount : 0;
  const lapVariance = lapCount > 0 ? Math.max(0, lapSqSum / lapCount - meanLap * meanLap) : 0;
  // Normalize variance into intuitive 0–100 scale (typical sharp webcam face variance ~180–500+)
  const sharpness = Math.min(100, Math.round(Math.sqrt(lapVariance) * 4.5));

  // Compute motion delta against previous frame if available
  let motionDelta = 0;
  if (previousLuma && previousLuma.length === pixelCount) {
    let diffSum = 0;
    let diffCount = 0;
    for (let y = yMin; y < yMax; y++) {
      for (let x = xMin; x < xMax; x++) {
        const i = y * width + x;
        diffSum += Math.abs(luma[i] - previousLuma[i]);
        diffCount++;
      }
    }
    const avgAbsDiff = diffCount > 0 ? diffSum / diffCount : 0;
    motionDelta = Math.min(100, Math.round(avgAbsDiff * 2.5));
  }

  const lightingStatus: FrameQualityMetrics['lightingStatus'] =
    brightness < 58 ? 'dark' : brightness > 215 ? 'bright' : 'optimal';

  const sharpnessStatus: FrameQualityMetrics['sharpnessStatus'] =
    sharpness < 18 ? 'blurry' : sharpness < 38 ? 'fair' : 'sharp';

  const stabilityStatus: FrameQualityMetrics['stabilityStatus'] =
    motionDelta > 28 ? 'moving' : 'steady';

  let guidance = 'Framing and lighting look good for facial action unit detection.';
  if (lightingStatus === 'dark') {
    guidance = 'Low face illumination detected. Face a light source for sharper brow and lip accuracy.';
  } else if (lightingStatus === 'bright') {
    guidance = 'Overexposed highlights detected. Reduce direct backlight or glare on the face.';
  } else if (stabilityStatus === 'moving') {
    guidance = 'Hold steady briefly to avoid motion blur during capture.';
  } else if (sharpnessStatus === 'blurry') {
    guidance = 'Soft focus detected. Move slightly closer or keep still for crisp landmarks.';
  }

  return {
    metrics: {
      brightness,
      lightingStatus,
      sharpness,
      sharpnessStatus,
      motionDelta,
      stabilityStatus,
      guidance,
    },
    luma,
  };
}
