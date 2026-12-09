'use client';

import type { FaceLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  assembleAnalysisResult,
  buildFallbackActionUnits,
  clampBoundingBox,
  normalizeEmotionScores,
  rankEmotions,
} from './emotion-math';
import {
  ActionUnit,
  DetectedFaceSummary,
  EmotionAnalysisResult,
  EmotionKey,
  EmotionScores,
  FaceBoundingBox,
  FacialKeypoints,
  Point2D,
} from './emotion-types';

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

let landmarkerPromise: Promise<FaceLandmarker> | null = null;

function isHarmlessMediaPipeInfo(args: unknown[]): boolean {
  const first = typeof args[0] === 'string' ? args[0] : '';
  return (
    first.includes('Created TensorFlow Lite XNNPACK delegate for CPU') ||
    first.startsWith('INFO: Created TensorFlow Lite') ||
    first.startsWith('W0000 ') ||
    first.startsWith('I0000 ')
  );
}

async function withFilteredMediaPipeInfoAsync<T>(fn: () => Promise<T>): Promise<T> {
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    if (isHarmlessMediaPipeInfo(args)) {
      console.info(...args);
      return;
    }
    origError.apply(console, args);
  };
  try {
    return await fn();
  } finally {
    console.error = origError;
  }
}

function withFilteredMediaPipeInfoSync<T>(fn: () => T): T {
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    if (isHarmlessMediaPipeInfo(args)) {
      console.info(...args);
      return;
    }
    origError.apply(console, args);
  };
  try {
    return fn();
  } finally {
    console.error = origError;
  }
}

async function getFaceLandmarker(): Promise<FaceLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = withFilteredMediaPipeInfoAsync(async () => {
      const vision = await import('@mediapipe/tasks-vision');
      const filesetResolver = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
      return vision.FaceLandmarker.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath: FACE_LANDMARKER_MODEL_URL,
          delegate: 'GPU',
        },
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: false,
        runningMode: 'IMAGE',
        numFaces: 5,
      });
    }).catch((err) => {
      landmarkerPromise = null;
      throw err;
    });
  }
  return landmarkerPromise;
}

function clampPct(value: number): number {
  return Math.round(Math.max(1, Math.min(99, value)) * 10) / 10;
}

function toPoint(landmark: NormalizedLandmark | undefined, fallback: Point2D): Point2D {
  if (!landmark) return fallback;
  return {
    x: clampPct(landmark.x * 100),
    y: clampPct(landmark.y * 100),
  };
}

function extractBoundingBox(landmarks: NormalizedLandmark[]): FaceBoundingBox {
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const pt of landmarks) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  const padX = (maxX - minX) * 0.08;
  const padY = (maxY - minY) * 0.12;
  return clampBoundingBox({
    x: (minX - padX) * 100,
    y: (minY - padY * 1.3) * 100,
    width: (maxX - minX + padX * 2) * 100,
    height: (maxY - minY + padY * 2.1) * 100,
  });
}

function extractKeypoints(
  landmarks: NormalizedLandmark[],
  box: FaceBoundingBox
): Partial<Record<keyof FacialKeypoints, Partial<Point2D>>> {
  // Standard MediaPipe 468/478 face mesh landmark indices
  const fallback = (rx: number, ry: number): Point2D => ({
    x: box.x + box.width * rx,
    y: box.y + box.height * ry,
  });

  return {
    leftBrow: toPoint(landmarks[105], fallback(0.32, 0.28)),
    rightBrow: toPoint(landmarks[334], fallback(0.68, 0.28)),
    leftEye: toPoint(landmarks[468] ?? landmarks[159], fallback(0.32, 0.39)),
    rightEye: toPoint(landmarks[473] ?? landmarks[386], fallback(0.68, 0.39)),
    noseTip: toPoint(landmarks[1], fallback(0.5, 0.56)),
    mouthLeft: toPoint(landmarks[61], fallback(0.37, 0.74)),
    mouthRight: toPoint(landmarks[291], fallback(0.63, 0.74)),
    mouthTop: toPoint(landmarks[13], fallback(0.5, 0.72)),
    mouthBottom: toPoint(landmarks[14], fallback(0.5, 0.78)),
    chin: toPoint(landmarks[152], fallback(0.5, 0.94)),
  };
}

function scoreBlendshapes(
  categories: { categoryName: string; score: number }[]
): {
  scores: EmotionScores;
  actionUnits: ActionUnit[];
} {
  const b: Record<string, number> = {};
  for (const cat of categories) {
    b[cat.categoryName] = cat.score;
  }
  const avg = (a: string, c: string) => ((b[a] ?? 0) + (b[c] ?? 0)) / 2;

  const smile = avg('mouthSmileLeft', 'mouthSmileRight');
  const cheekSquint = avg('cheekSquintLeft', 'cheekSquintRight');
  const browDown = avg('browDownLeft', 'browDownRight');
  const browInnerUp = b['browInnerUp'] ?? 0;
  const browOuterUp = avg('browOuterUpLeft', 'browOuterUpRight');
  const eyeWide = avg('eyeWideLeft', 'eyeWideRight');
  const eyeSquint = avg('eyeSquintLeft', 'eyeSquintRight');
  const frown = avg('mouthFrownLeft', 'mouthFrownRight');
  const press = avg('mouthPressLeft', 'mouthPressRight');
  const noseSneer = avg('noseSneerLeft', 'noseSneerRight');
  const upperLip = avg('mouthUpperUpLeft', 'mouthUpperUpRight');
  const mouthStretch = avg('mouthStretchLeft', 'mouthStretchRight');
  const jawOpen = b['jawOpen'] ?? 0;

  const happyRaw = Math.max(0, smile * 115 + cheekSquint * 35);
  const angryRaw = Math.max(0, browDown * 85 + press * 45 + eyeSquint * 20 - smile * 40);
  const sadRaw = Math.max(0, frown * 75 + browInnerUp * 55 - smile * 35);
  const disgustRaw = Math.max(0, noseSneer * 95 + upperLip * 35 - smile * 30);
  const surpriseRaw = Math.max(0, (browOuterUp * 55 + eyeWide * 45 + jawOpen * 45) - browDown * 30);
  const fearRaw = Math.max(0, (browInnerUp * 45 + eyeWide * 40 + mouthStretch * 55) - smile * 35);

  const peakNonNeutral = Math.max(happyRaw, angryRaw, sadRaw, disgustRaw, surpriseRaw, fearRaw);
  const neutralRaw = Math.max(8, 72 - peakNonNeutral * 0.85);

  const scores = normalizeEmotionScores({
    neutral: neutralRaw,
    happy: happyRaw,
    sad: sadRaw,
    angry: angryRaw,
    fear: fearRaw,
    disgust: disgustRaw,
    surprise: surpriseRaw,
  });

  const toIntensity = (v: number): ActionUnit['intensity'] =>
    v >= 0.72 ? 'E' : v >= 0.5 ? 'D' : v >= 0.32 ? 'C' : v >= 0.16 ? 'B' : 'A';

  const units: ActionUnit[] = [];
  if (smile > 0.18) {
    units.push({
      code: 'AU12',
      name: 'Lip Corner Puller',
      intensity: toIntensity(smile),
      region: 'lower',
      observation: 'On-device blendshape detected bilateral lip-corner elevation.',
    });
  }
  if (cheekSquint > 0.16) {
    units.push({
      code: 'AU6',
      name: 'Cheek Raiser',
      intensity: toIntensity(cheekSquint),
      region: 'mid',
      observation: 'Cheek elevation and lower-lid compression detected around eyes.',
    });
  }
  if (browDown > 0.18) {
    units.push({
      code: 'AU4',
      name: 'Brow Lowerer',
      intensity: toIntensity(browDown),
      region: 'upper',
      observation: 'Medial eyebrow lowering detected by on-device mesh.',
    });
  }
  if (browInnerUp > 0.18) {
    units.push({
      code: 'AU1',
      name: 'Inner Brow Raiser',
      intensity: toIntensity(browInnerUp),
      region: 'upper',
      observation: 'Inner eyebrow elevation detected above nasal root.',
    });
  }
  if (noseSneer > 0.16) {
    units.push({
      code: 'AU9',
      name: 'Nose Wrinkler',
      intensity: toIntensity(noseSneer),
      region: 'mid',
      observation: 'Nasal bridge wrinkling and mid-face levator activation.',
    });
  }
  if (frown > 0.16) {
    units.push({
      code: 'AU15',
      name: 'Lip Corner Depressor',
      intensity: toIntensity(frown),
      region: 'lower',
      observation: 'Downward pull of mouth corners detected.',
    });
  }
  if (jawOpen > 0.2) {
    units.push({
      code: 'AU26',
      name: 'Jaw Drop',
      intensity: toIntensity(jawOpen),
      region: 'lower',
      observation: 'Mandible descent parting upper and lower lips.',
    });
  }

  const ranked = rankEmotions(scores);
  const actionUnits =
    units.length >= 2
      ? units.slice(0, 4)
      : buildFallbackActionUnits(ranked[0].key, scores);

  return { scores, actionUnits };
}

function estimatePose(landmarks: NormalizedLandmark[]): string {
  const nose = landmarks[1];
  const leftCheek = landmarks[234];
  const rightCheek = landmarks[454];
  if (!nose || !leftCheek || !rightCheek) return 'Frontal';
  const leftDist = Math.abs(nose.x - leftCheek.x);
  const rightDist = Math.abs(rightCheek.x - nose.x);
  const ratio = Math.max(leftDist, rightDist) / Math.max(0.001, Math.min(leftDist, rightDist));
  if (ratio > 2.0) return 'Off-Axis';
  if (ratio > 1.35) return 'Slight Turn';
  return 'Frontal';
}

export async function analyzeImageOnDevice(params: {
  imageSource: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement;
  sourceLabel: string;
  sourceType: 'live-vision' | 'upload' | 'camera';
}): Promise<EmotionAnalysisResult> {
  const landmarker = await getFaceLandmarker();
  const result = withFilteredMediaPipeInfoSync(() => landmarker.detect(params.imageSource));

  const faceCount = result.faceLandmarks?.length ?? 0;
  if (faceCount === 0) {
    return assembleAnalysisResult({
      id: `local-${Date.now()}`,
      timestamp: new Date().toISOString(),
      sourceLabel: params.sourceLabel,
      sourceType: params.sourceType,
      faceDetected: false,
      faceConfidence: 0,
      rawScores: { neutral: 100 },
      poseNote: 'No Face',
      actionUnits: [],
      visualSummary: 'No human face detected in frame by on-device MediaPipe landmarker.',
      faces: [],
    });
  }

  const detectedFaces: DetectedFaceSummary[] = result.faceLandmarks.map((landmarks, idx) => {
    const box = extractBoundingBox(landmarks);
    const kpRaw = extractKeypoints(landmarks, box);
    const blendshapes = result.faceBlendshapes?.[idx]?.categories ?? [];
    const { scores, actionUnits } = scoreBlendshapes(blendshapes);
    const ranked = rankEmotions(scores);

    return {
      faceIndex: idx + 1,
      boundingBox: box,
      keypoints: {
        leftBrow: kpRaw.leftBrow as Point2D,
        rightBrow: kpRaw.rightBrow as Point2D,
        leftEye: kpRaw.leftEye as Point2D,
        rightEye: kpRaw.rightEye as Point2D,
        noseTip: kpRaw.noseTip as Point2D,
        mouthLeft: kpRaw.mouthLeft as Point2D,
        mouthRight: kpRaw.mouthRight as Point2D,
        mouthTop: kpRaw.mouthTop as Point2D,
        mouthBottom: kpRaw.mouthBottom as Point2D,
        chin: kpRaw.chin as Point2D,
      },
      dominantEmotion: ranked[0].key,
      confidence: ranked[0].score,
      scores,
      actionUnits,
    };
  });

  // Primary face = largest bounding box area
  const primaryIdx = detectedFaces.reduce((bestIdx, face, idx, arr) => {
    const area = face.boundingBox.width * face.boundingBox.height;
    const bestArea = arr[bestIdx].boundingBox.width * arr[bestIdx].boundingBox.height;
    return area > bestArea ? idx : bestIdx;
  }, 0);

  const primary = detectedFaces[primaryIdx];
  const poseNote = estimatePose(result.faceLandmarks[primaryIdx]);

  const groupNote =
    detectedFaces.length > 1
      ? `On-device MediaPipe detected ${detectedFaces.length} faces (0 API tokens). Primary face shows ${primary.dominantEmotion} (${primary.confidence.toFixed(1)}%).`
      : `On-device MediaPipe real-time mesh inference (0 API tokens).`;

  return assembleAnalysisResult({
    id: `local-${Date.now()}`,
    timestamp: new Date().toISOString(),
    sourceLabel: params.sourceLabel,
    sourceType: params.sourceType,
    faceDetected: true,
    faceConfidence: 97.5,
    rawScores: primary.scores,
    boundingBox: primary.boundingBox,
    keypoints: primary.keypoints,
    poseNote,
    actionUnits: primary.actionUnits,
    visualSummary: groupNote,
    faces: detectedFaces,
  });
}

export async function analyzeDataUrlOnDevice(params: {
  dataUrl: string;
  sourceLabel: string;
  sourceType: 'live-vision' | 'upload' | 'camera';
}): Promise<EmotionAnalysisResult> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Unable to load image for on-device analysis.'));
    img.src = params.dataUrl;
  });

  return analyzeImageOnDevice({
    imageSource: img,
    sourceLabel: params.sourceLabel,
    sourceType: params.sourceType,
  });
}
