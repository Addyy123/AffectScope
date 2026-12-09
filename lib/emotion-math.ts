import {
  ActionUnit,
  DetectedFaceSummary,
  DomainInsightDetail,
  DomainKey,
  EMOTION_KEYS,
  EmotionAnalysisResult,
  EmotionDefinition,
  EmotionKey,
  EmotionScores,
  FaceBoundingBox,
  FacialKeypoints,
  FacialLandmarkPoint,
  NeutralBaselineProfile,
  Point2D,
  SessionRecord,
  SmoothingPreset,
} from './emotion-types';

export const EMOTION_TAXONOMY: Record<EmotionKey, EmotionDefinition> = {
  neutral: {
    key: 'neutral',
    label: 'Neutral',
    color: '#64748B',
    barClass: 'bg-slate-500',
    textClass: 'text-slate-700',
    borderClass: 'border-slate-300',
    valenceAnchor: 0.0,
    arousalAnchor: 0.22,
    primaryAUs: ['AU0'],
    anatomicalMarkers:
      'Relaxed frontalis and orbicularis muscles, level brows, resting eyelids, closed untensed lips.',
    psychologyRole:
      'Establishes an individual affective baseline for measuring subsequent emotional reactivity and recovery.',
    securityRole:
      'Serves as the control posture against which sudden autonomic micro-expression deviations are detected.',
    hciRole:
      'Indicates steady cognitive flow or passive reading without acute interface friction or surprise.',
  },
  happy: {
    key: 'happy',
    label: 'Happy',
    color: '#0D9488',
    barClass: 'bg-teal-600',
    textClass: 'text-teal-700',
    borderClass: 'border-teal-300',
    valenceAnchor: 0.88,
    arousalAnchor: 0.68,
    primaryAUs: ['AU6', 'AU12'],
    anatomicalMarkers:
      'Zygomaticus major pulls lip corners obliquely upward (AU12) while orbicularis oculi raises cheeks (AU6).',
    psychologyRole:
      'Differentiates genuine Duchenne positive affect (AU6+AU12) from social masking smiles during therapy.',
    securityRole:
      'Assesses rapport or detects incongruent masking smiles occurring immediately after high-stress prompts.',
    hciRole:
      'Confirms task completion satisfaction, intuitive onboarding, and positive feature reception.',
  },
  sad: {
    key: 'sad',
    label: 'Sad',
    color: '#2563EB',
    barClass: 'bg-blue-600',
    textClass: 'text-blue-700',
    borderClass: 'border-blue-300',
    valenceAnchor: -0.76,
    arousalAnchor: 0.26,
    primaryAUs: ['AU1', 'AU4', 'AU15'],
    anatomicalMarkers:
      'Inner eyebrows drawn upward and together (AU1+AU4), drooping upper lids, lip corners depressed (AU15).',
    psychologyRole:
      'Tracks low-arousal negative affect, withdrawal cues, and flattened expressivity in clinical screenings.',
    securityRole:
      'Highlights vulnerability, fatigue, or emotional distress requiring supportive de-escalation protocols.',
    hciRole:
      'Reveals persistent user discouragement, repeated failure loops, or disengagement during complex flows.',
  },
  angry: {
    key: 'angry',
    label: 'Angry',
    color: '#DC2626',
    barClass: 'bg-red-600',
    textClass: 'text-red-700',
    borderClass: 'border-red-300',
    valenceAnchor: -0.82,
    arousalAnchor: 0.88,
    primaryAUs: ['AU4', 'AU5', 'AU7', 'AU23'],
    anatomicalMarkers:
      'Brows lowered and drawn together with vertical glabella furrows (AU4), tightened lids (AU7), pressed lips (AU23).',
    psychologyRole:
      'Identifies high-arousal defensive activation, frustration thresholds, and interpersonal conflict triggers.',
    securityRole:
      'Signals elevated hostility or escalation risk in access screening, transit checkpoints, and incident response.',
    hciRole:
      'Pinpoints severe usability bottlenecks, broken affordances, or latency-induced user rage clicks.',
  },
  fear: {
    key: 'fear',
    label: 'Fear',
    color: '#7C3AED',
    barClass: 'bg-violet-600',
    textClass: 'text-violet-700',
    borderClass: 'border-violet-300',
    valenceAnchor: -0.74,
    arousalAnchor: 0.9,
    primaryAUs: ['AU1', 'AU2', 'AU4', 'AU5', 'AU20'],
    anatomicalMarkers:
      'Brows raised and pulled straight together (AU1+AU2+AU4), tensed lower lids, lips stretched horizontally (AU20).',
    psychologyRole:
      'Measures acute threat appraisal, phobic reactivity, and autonomic anxiety response in exposure studies.',
    securityRole:
      'Flags high-stress duress, apprehension, or situational threat awareness requiring secondary verification.',
    hciRole:
      'Detects hesitation around irreversible actions, privacy prompts, or high-stakes financial confirmations.',
  },
  disgust: {
    key: 'disgust',
    label: 'Disgust',
    color: '#D97706',
    barClass: 'bg-amber-600',
    textClass: 'text-amber-700',
    borderClass: 'border-amber-300',
    valenceAnchor: -0.68,
    arousalAnchor: 0.62,
    primaryAUs: ['AU9', 'AU10', 'AU15'],
    anatomicalMarkers:
      'Levator labii superioris wrinkles nose bridge (AU9) and elevates upper lip (AU10), narrowing lower eyes.',
    psychologyRole:
      'Captures visceral aversion, moral rejection responses, and somatic avoidance patterns.',
    securityRole:
      'Signals strong aversion or contempt toward questioning procedures, policy requests, or environmental stimuli.',
    hciRole:
      'Exposes jarring visual layouts, intrusive ads, or off-putting content during UX evaluation studies.',
  },
  surprise: {
    key: 'surprise',
    label: 'Surprise',
    color: '#0284C7',
    barClass: 'bg-sky-600',
    textClass: 'text-sky-700',
    borderClass: 'border-sky-300',
    valenceAnchor: 0.24,
    arousalAnchor: 0.92,
    primaryAUs: ['AU1', 'AU2', 'AU5', 'AU26'],
    anatomicalMarkers:
      'Entire brow curved high with horizontal forehead creases (AU1+AU2), sclera visible above iris (AU5), jaw drops (AU26).',
    psychologyRole:
      'Marks rapid attentional orienting and expectancy violation prior to positive or negative secondary appraisal.',
    securityRole:
      'Captures sudden startle reactions to unexpected cues or anomalous environmental events.',
    hciRole:
      'Measures unexpected state transitions, novel UI reveals, or unintended layout shifts demanding attention.',
  },
};

export const SMOOTHING_ALPHA: Record<SmoothingPreset, number> = {
  off: 1.0,
  balanced: 0.52,
  stable: 0.34,
};

/**
 * Normalizes any raw emotion score object into clean percentages summing strictly to 100.0
 * rounded to 1 decimal place. Safely handles NaN, negative values, or all-zero vectors.
 */
export function normalizeEmotionScores(
  raw: Partial<Record<EmotionKey, number>>
): EmotionScores {
  const sanitized: Record<EmotionKey, number> = {
    neutral: 0,
    happy: 0,
    sad: 0,
    angry: 0,
    fear: 0,
    disgust: 0,
    surprise: 0,
  };

  let sum = 0;
  for (const key of EMOTION_KEYS) {
    const val = raw[key];
    const clean = typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : 0;
    sanitized[key] = clean;
    sum += clean;
  }

  if (sum <= 0) {
    return {
      neutral: 100,
      happy: 0,
      sad: 0,
      angry: 0,
      fear: 0,
      disgust: 0,
      surprise: 0,
    };
  }

  // Convert to tenths of a percent using largest-remainder method for exact 100.0 sum
  const exactTenths = EMOTION_KEYS.map((key) => {
    const exact = (sanitized[key] / sum) * 1000;
    const floorVal = Math.floor(exact);
    return {
      key,
      floorVal,
      remainder: exact - floorVal,
    };
  });

  let remainderUnits = 1000 - exactTenths.reduce((acc, item) => acc + item.floorVal, 0);
  const sortedByRemainder = [...exactTenths].sort((a, b) => b.remainder - a.remainder);

  const finalTenths: Record<EmotionKey, number> = {
    neutral: 0,
    happy: 0,
    sad: 0,
    angry: 0,
    fear: 0,
    disgust: 0,
    surprise: 0,
  };

  for (const item of exactTenths) {
    finalTenths[item.key] = item.floorVal;
  }

  let idx = 0;
  while (remainderUnits > 0 && idx < sortedByRemainder.length) {
    finalTenths[sortedByRemainder[idx].key] += 1;
    remainderUnits -= 1;
    idx += 1;
  }

  return {
    neutral: finalTenths.neutral / 10,
    happy: finalTenths.happy / 10,
    sad: finalTenths.sad / 10,
    angry: finalTenths.angry / 10,
    fear: finalTenths.fear / 10,
    disgust: finalTenths.disgust / 10,
    surprise: finalTenths.surprise / 10,
  };
}

/**
 * Returns the emotion classes ranked from highest probability to lowest.
 */
export function rankEmotions(scores: EmotionScores): { key: EmotionKey; score: number }[] {
  return EMOTION_KEYS.map((key) => ({ key, score: scores[key] })).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return EMOTION_KEYS.indexOf(a.key) - EMOTION_KEYS.indexOf(b.key);
  });
}

/**
 * Computes Russell's Circumplex Valence (-1.00 to +1.00) and Arousal (0.00 to 1.00)
 * as the probability-weighted centroid of the 7 emotion anchors.
 */
export function computeAffectiveCoordinates(scores: EmotionScores): {
  valence: number;
  arousal: number;
} {
  let valence = 0;
  let arousal = 0;

  for (const key of EMOTION_KEYS) {
    const weight = scores[key] / 100;
    valence += weight * EMOTION_TAXONOMY[key].valenceAnchor;
    arousal += weight * EMOTION_TAXONOMY[key].arousalAnchor;
  }

  const clampedValence = Math.max(-1, Math.min(1, valence));
  const clampedArousal = Math.max(0, Math.min(1, arousal));

  return {
    valence: Math.round(clampedValence * 100) / 100,
    arousal: Math.round(clampedArousal * 100) / 100,
  };
}

/**
 * Clamps a normalized bounding box safely inside [0, 100] bounds.
 */
export function clampBoundingBox(box: Partial<FaceBoundingBox> | undefined): FaceBoundingBox {
  const x = Math.max(
    2,
    Math.min(82, typeof box?.x === 'number' && Number.isFinite(box.x) ? box.x : 32)
  );
  const y = Math.max(
    2,
    Math.min(78, typeof box?.y === 'number' && Number.isFinite(box.y) ? box.y : 16)
  );
  const width = Math.max(
    14,
    Math.min(
      100 - x - 2,
      typeof box?.width === 'number' && Number.isFinite(box.width) ? box.width : 34
    )
  );
  const height = Math.max(
    18,
    Math.min(
      100 - y - 2,
      typeof box?.height === 'number' && Number.isFinite(box.height) ? box.height : 56
    )
  );

  return {
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    width: Math.round(width * 10) / 10,
    height: Math.round(height * 10) / 10,
  };
}

function clampPointInsideBox(pt: Partial<Point2D> | undefined, box: FaceBoundingBox): Point2D | null {
  if (
    !pt ||
    typeof pt.x !== 'number' ||
    typeof pt.y !== 'number' ||
    !Number.isFinite(pt.x) ||
    !Number.isFinite(pt.y)
  ) {
    return null;
  }
  const minX = box.x;
  const maxX = box.x + box.width;
  const minY = box.y;
  const maxY = box.y + box.height;
  return {
    x: Math.round(Math.max(minX, Math.min(maxX, pt.x)) * 100) / 100,
    y: Math.round(Math.max(minY, Math.min(maxY, pt.y)) * 100) / 100,
  };
}

/**
 * Validates and clamps optional detected keypoints inside the detected face bounding box.
 */
export function sanitizeFacialKeypoints(
  raw: Partial<Record<keyof FacialKeypoints, Partial<Point2D>>> | undefined,
  box: FaceBoundingBox
): FacialKeypoints | undefined {
  if (!raw) return undefined;

  const leftBrow = clampPointInsideBox(raw.leftBrow, box);
  const rightBrow = clampPointInsideBox(raw.rightBrow, box);
  const leftEye = clampPointInsideBox(raw.leftEye, box);
  const rightEye = clampPointInsideBox(raw.rightEye, box);
  const noseTip = clampPointInsideBox(raw.noseTip, box);
  const mouthLeft = clampPointInsideBox(raw.mouthLeft, box);
  const mouthRight = clampPointInsideBox(raw.mouthRight, box);
  const mouthTop = clampPointInsideBox(raw.mouthTop, box);
  const mouthBottom = clampPointInsideBox(raw.mouthBottom, box);
  const chin = clampPointInsideBox(raw.chin, box);

  if (
    !leftBrow ||
    !rightBrow ||
    !leftEye ||
    !rightEye ||
    !noseTip ||
    !mouthLeft ||
    !mouthRight ||
    !mouthTop ||
    !mouthBottom ||
    !chin
  ) {
    return undefined;
  }

  // Basic anatomical sanity check: leftEye should be to the left of rightEye and above mouth
  if (leftEye.x >= rightEye.x || leftEye.y >= mouthTop.y || rightEye.y >= mouthTop.y) {
    return undefined;
  }

  return {
    leftBrow,
    rightBrow,
    leftEye,
    rightEye,
    noseTip,
    mouthLeft,
    mouthRight,
    mouthTop,
    mouthBottom,
    chin,
  };
}

/**
 * Computes expression-adapted anatomical facial landmark points mapped into the
 * detected bounding box (normalized 0–100 image space). When real detected keypoints
 * are provided by the vision model, the mesh anchors directly to the true facial anatomy.
 */
export function generateFacialLandmarks(
  box: FaceBoundingBox,
  dominantEmotion: EmotionKey,
  keypoints?: FacialKeypoints
): FacialLandmarkPoint[] {
  const clampX = (val: number) =>
    Math.round(Math.max(box.x, Math.min(box.x + box.width, val)) * 100) / 100;
  const clampY = (val: number) =>
    Math.round(Math.max(box.y, Math.min(box.y + box.height, val)) * 100) / 100;

  if (keypoints) {
    const eyeSpan = Math.max(4, keypoints.rightEye.x - keypoints.leftEye.x);
    const eyeHalfW = eyeSpan * 0.24;
    const eyeHalfH = eyeSpan * 0.085;
    const browHalfW = eyeSpan * 0.28;
    const noseWing = eyeSpan * 0.21;
    const noseBridgeY = (keypoints.leftEye.y + keypoints.rightEye.y) / 2;

    return [
      // Left eyebrow anchored to true detected leftBrow
      { id: 'lb1', group: 'leftBrow', x: clampX(keypoints.leftBrow.x - browHalfW), y: clampY(keypoints.leftBrow.y + eyeHalfH * 0.5) },
      { id: 'lb2', group: 'leftBrow', x: clampX(keypoints.leftBrow.x), y: clampY(keypoints.leftBrow.y) },
      { id: 'lb3', group: 'leftBrow', x: clampX(keypoints.leftBrow.x + browHalfW * 0.9), y: clampY(keypoints.leftBrow.y + eyeHalfH * 0.25) },

      // Right eyebrow anchored to true detected rightBrow
      { id: 'rb1', group: 'rightBrow', x: clampX(keypoints.rightBrow.x - browHalfW * 0.9), y: clampY(keypoints.rightBrow.y + eyeHalfH * 0.25) },
      { id: 'rb2', group: 'rightBrow', x: clampX(keypoints.rightBrow.x), y: clampY(keypoints.rightBrow.y) },
      { id: 'rb3', group: 'rightBrow', x: clampX(keypoints.rightBrow.x + browHalfW), y: clampY(keypoints.rightBrow.y + eyeHalfH * 0.5) },

      // Left eye anchored to true detected leftEye
      { id: 'le1', group: 'leftEye', x: clampX(keypoints.leftEye.x - eyeHalfW), y: clampY(keypoints.leftEye.y) },
      { id: 'le2', group: 'leftEye', x: clampX(keypoints.leftEye.x), y: clampY(keypoints.leftEye.y - eyeHalfH) },
      { id: 'le3', group: 'leftEye', x: clampX(keypoints.leftEye.x + eyeHalfW), y: clampY(keypoints.leftEye.y) },
      { id: 'le4', group: 'leftEye', x: clampX(keypoints.leftEye.x), y: clampY(keypoints.leftEye.y + eyeHalfH) },

      // Right eye anchored to true detected rightEye
      { id: 're1', group: 'rightEye', x: clampX(keypoints.rightEye.x - eyeHalfW), y: clampY(keypoints.rightEye.y) },
      { id: 're2', group: 'rightEye', x: clampX(keypoints.rightEye.x), y: clampY(keypoints.rightEye.y - eyeHalfH) },
      { id: 're3', group: 'rightEye', x: clampX(keypoints.rightEye.x + eyeHalfW), y: clampY(keypoints.rightEye.y) },
      { id: 're4', group: 'rightEye', x: clampX(keypoints.rightEye.x), y: clampY(keypoints.rightEye.y + eyeHalfH) },

      // Nose bridge & base anchored to true detected noseTip
      { id: 'n1', group: 'nose', x: clampX((keypoints.leftEye.x + keypoints.rightEye.x) / 2), y: clampY(noseBridgeY) },
      { id: 'n2', group: 'nose', x: clampX(keypoints.noseTip.x), y: clampY(keypoints.noseTip.y) },
      { id: 'n3', group: 'nose', x: clampX(keypoints.noseTip.x - noseWing), y: clampY(keypoints.noseTip.y + eyeHalfH * 0.7) },
      { id: 'n4', group: 'nose', x: clampX(keypoints.noseTip.x), y: clampY(keypoints.noseTip.y + eyeHalfH * 0.95) },
      { id: 'n5', group: 'nose', x: clampX(keypoints.noseTip.x + noseWing), y: clampY(keypoints.noseTip.y + eyeHalfH * 0.7) },

      // Mouth contour directly anchored to true mouth corners & lips
      { id: 'm1', group: 'mouth', x: clampX(keypoints.mouthLeft.x), y: clampY(keypoints.mouthLeft.y) },
      { id: 'm2', group: 'mouth', x: clampX(keypoints.mouthTop.x), y: clampY(keypoints.mouthTop.y) },
      { id: 'm3', group: 'mouth', x: clampX(keypoints.mouthRight.x), y: clampY(keypoints.mouthRight.y) },
      { id: 'm4', group: 'mouth', x: clampX(keypoints.mouthBottom.x), y: clampY(keypoints.mouthBottom.y) },

      // Jaw contour anchored to face width & true detected chin
      { id: 'j1', group: 'jaw', x: clampX(box.x + box.width * 0.1), y: clampY(keypoints.leftEye.y + box.height * 0.08) },
      { id: 'j2', group: 'jaw', x: clampX(box.x + box.width * 0.16), y: clampY((keypoints.leftEye.y + keypoints.chin.y) * 0.56) },
      { id: 'j3', group: 'jaw', x: clampX((box.x + box.width * 0.25 + keypoints.chin.x) / 2), y: clampY(keypoints.chin.y - box.height * 0.06) },
      { id: 'j4', group: 'jaw', x: clampX(keypoints.chin.x), y: clampY(keypoints.chin.y) },
      { id: 'j5', group: 'jaw', x: clampX((box.x + box.width * 0.75 + keypoints.chin.x) / 2), y: clampY(keypoints.chin.y - box.height * 0.06) },
      { id: 'j6', group: 'jaw', x: clampX(box.x + box.width * 0.84), y: clampY((keypoints.rightEye.y + keypoints.chin.y) * 0.56) },
      { id: 'j7', group: 'jaw', x: clampX(box.x + box.width * 0.9), y: clampY(keypoints.rightEye.y + box.height * 0.08) },
    ];
  }

  const px = (rx: number) => Math.round((box.x + rx * box.width) * 100) / 100;
  const py = (ry: number) => Math.round((box.y + ry * box.height) * 100) / 100;

  const browInnerDelta =
    dominantEmotion === 'sad' || dominantEmotion === 'fear'
      ? -0.045
      : dominantEmotion === 'surprise'
      ? -0.055
      : dominantEmotion === 'angry'
      ? 0.045
      : dominantEmotion === 'disgust'
      ? 0.025
      : 0;

  const browOuterDelta =
    dominantEmotion === 'surprise'
      ? -0.05
      : dominantEmotion === 'fear'
      ? -0.02
      : dominantEmotion === 'sad'
      ? 0.02
      : dominantEmotion === 'angry'
      ? -0.01
      : 0;

  const mouthCornerDelta =
    dominantEmotion === 'happy'
      ? -0.045
      : dominantEmotion === 'sad'
      ? 0.032
      : dominantEmotion === 'angry'
      ? 0.012
      : dominantEmotion === 'fear'
      ? 0.015
      : 0;

  const mouthOpenDelta =
    dominantEmotion === 'surprise'
      ? 0.075
      : dominantEmotion === 'happy'
      ? 0.035
      : dominantEmotion === 'fear'
      ? 0.03
      : dominantEmotion === 'disgust'
      ? 0.025
      : 0.008;

  const upperLipLift = dominantEmotion === 'disgust' ? -0.03 : 0;

  return [
    { id: 'lb1', group: 'leftBrow', x: px(0.18), y: py(0.32 + browOuterDelta) },
    { id: 'lb2', group: 'leftBrow', x: px(0.29), y: py(0.28 + (browOuterDelta + browInnerDelta) / 2) },
    { id: 'lb3', group: 'leftBrow', x: px(0.41), y: py(0.30 + browInnerDelta) },

    { id: 'rb1', group: 'rightBrow', x: px(0.59), y: py(0.30 + browInnerDelta) },
    { id: 'rb2', group: 'rightBrow', x: px(0.71), y: py(0.28 + (browOuterDelta + browInnerDelta) / 2) },
    { id: 'rb3', group: 'rightBrow', x: px(0.82), y: py(0.32 + browOuterDelta) },

    { id: 'le1', group: 'leftEye', x: px(0.21), y: py(0.41) },
    { id: 'le2', group: 'leftEye', x: px(0.31), y: py(0.385) },
    { id: 'le3', group: 'leftEye', x: px(0.41), y: py(0.41) },
    { id: 'le4', group: 'leftEye', x: px(0.31), y: py(0.435) },

    { id: 're1', group: 'rightEye', x: px(0.59), y: py(0.41) },
    { id: 're2', group: 'rightEye', x: px(0.69), y: py(0.385) },
    { id: 're3', group: 'rightEye', x: px(0.79), y: py(0.41) },
    { id: 're4', group: 'rightEye', x: px(0.69), y: py(0.435) },

    { id: 'n1', group: 'nose', x: px(0.5), y: py(0.41) },
    { id: 'n2', group: 'nose', x: px(0.5), y: py(0.54) },
    { id: 'n3', group: 'nose', x: px(0.42), y: py(0.61) },
    { id: 'n4', group: 'nose', x: px(0.5), y: py(0.625) },
    { id: 'n5', group: 'nose', x: px(0.58), y: py(0.61) },

    { id: 'm1', group: 'mouth', x: px(0.31), y: py(0.76 + mouthCornerDelta) },
    { id: 'm2', group: 'mouth', x: px(0.5), y: py(0.73 + upperLipLift) },
    { id: 'm3', group: 'mouth', x: px(0.69), y: py(0.76 + mouthCornerDelta) },
    { id: 'm4', group: 'mouth', x: px(0.5), y: py(0.785 + mouthOpenDelta) },

    { id: 'j1', group: 'jaw', x: px(0.1), y: py(0.48) },
    { id: 'j2', group: 'jaw', x: px(0.16), y: py(0.72) },
    { id: 'j3', group: 'jaw', x: px(0.32), y: py(0.89) },
    { id: 'j4', group: 'jaw', x: px(0.5), y: py(0.95) },
    { id: 'j5', group: 'jaw', x: px(0.68), y: py(0.89) },
    { id: 'j6', group: 'jaw', x: px(0.84), y: py(0.72) },
    { id: 'j7', group: 'jaw', x: px(0.9), y: py(0.48) },
  ];
}

/**
 * Applies personalized neutral-face baseline bias subtraction to eliminate false positives
 * caused by individual resting facial anatomy (e.g., naturally heavy brows or downturned lips).
 */
export function applyBaselineCalibration(
  rawScores: EmotionScores,
  baseline: NeutralBaselineProfile | null
): EmotionScores {
  if (!baseline) return rawScores;

  const adjusted: Partial<Record<EmotionKey, number>> = {};
  let subtractedBias = 0;

  for (const key of EMOTION_KEYS) {
    if (key === 'neutral') continue;
    const restingLeak = Math.min(45, Math.max(0, baseline.baselineScores[key] - 5));
    // Attenuate subtraction proportionally when the live signal is strongly above resting leak
    const raw = rawScores[key];
    const reduction = Math.min(raw, restingLeak * 0.85);
    adjusted[key] = Math.max(0, raw - reduction);
    subtractedBias += reduction;
  }

  adjusted.neutral = Math.max(0, rawScores.neutral + subtractedBias);
  return normalizeEmotionScores(adjusted);
}

function lerpPoint(prev: Point2D, next: Point2D, alpha: number): Point2D {
  return {
    x: Math.round((prev.x + (next.x - prev.x) * alpha) * 100) / 100,
    y: Math.round((prev.y + (next.y - prev.y) * alpha) * 100) / 100,
  };
}

/**
 * Smooths consecutive live-camera analyses using an Exponential Moving Average (EMA)
 * across emotion probabilities, face bounding box, and keypoints so blinks and micro-jitters
 * do not cause erratic classification flicker.
 */
export function smoothEmotionAnalysis(
  previous: EmotionAnalysisResult | null,
  current: EmotionAnalysisResult,
  preset: SmoothingPreset
): EmotionAnalysisResult {
  const alpha = SMOOTHING_ALPHA[preset];
  if (!previous || !previous.faceDetected || !current.faceDetected || alpha >= 0.99) {
    return current;
  }

  const blendedRaw: Partial<Record<EmotionKey, number>> = {};
  for (const key of EMOTION_KEYS) {
    blendedRaw[key] = previous.scores[key] * (1 - alpha) + current.scores[key] * alpha;
  }

  const blendedBox: FaceBoundingBox = clampBoundingBox({
    x: previous.boundingBox.x * (1 - alpha) + current.boundingBox.x * alpha,
    y: previous.boundingBox.y * (1 - alpha) + current.boundingBox.y * alpha,
    width: previous.boundingBox.width * (1 - alpha) + current.boundingBox.width * alpha,
    height: previous.boundingBox.height * (1 - alpha) + current.boundingBox.height * alpha,
  });

  let blendedKeypoints = current.keypoints;
  if (previous.keypoints && current.keypoints) {
    blendedKeypoints = {
      leftBrow: lerpPoint(previous.keypoints.leftBrow, current.keypoints.leftBrow, alpha),
      rightBrow: lerpPoint(previous.keypoints.rightBrow, current.keypoints.rightBrow, alpha),
      leftEye: lerpPoint(previous.keypoints.leftEye, current.keypoints.leftEye, alpha),
      rightEye: lerpPoint(previous.keypoints.rightEye, current.keypoints.rightEye, alpha),
      noseTip: lerpPoint(previous.keypoints.noseTip, current.keypoints.noseTip, alpha),
      mouthLeft: lerpPoint(previous.keypoints.mouthLeft, current.keypoints.mouthLeft, alpha),
      mouthRight: lerpPoint(previous.keypoints.mouthRight, current.keypoints.mouthRight, alpha),
      mouthTop: lerpPoint(previous.keypoints.mouthTop, current.keypoints.mouthTop, alpha),
      mouthBottom: lerpPoint(previous.keypoints.mouthBottom, current.keypoints.mouthBottom, alpha),
      chin: lerpPoint(previous.keypoints.chin, current.keypoints.chin, alpha),
    };
  }

  return assembleAnalysisResult({
    id: current.id,
    timestamp: current.timestamp,
    sourceLabel: current.sourceLabel,
    sourceType: current.sourceType,
    faceDetected: current.faceDetected,
    faceConfidence: previous.faceConfidence * (1 - alpha) + current.faceConfidence * alpha,
    rawScores: blendedRaw,
    boundingBox: blendedBox,
    keypoints: blendedKeypoints,
    poseNote: current.poseNote,
    actionUnits: current.actionUnits,
    visualSummary: current.visualSummary,
  });
}

/**
 * Builds structured domain-specific insights for Psychology, Security, and HCI
 * calibrated to the detected emotion vector, valence, arousal, and clarity margin.
 */
export function buildDomainInsights(
  dominant: EmotionKey,
  secondary: EmotionKey,
  scores: EmotionScores,
  valence: number,
  arousal: number,
  actionUnits: ActionUnit[]
): Record<DomainKey, DomainInsightDetail> {
  const confidence = scores[dominant];
  const secondaryScore = scores[secondary];
  const auList =
    actionUnits.map((au) => au.code).join(', ') || EMOTION_TAXONOMY[dominant].primaryAUs.join(', ');
  const valenceText = valence >= 0 ? `+${valence.toFixed(2)}` : valence.toFixed(2);
  const arousalText = arousal.toFixed(2);

  const psychState: DomainInsightDetail['riskOrStateLevel'] =
    dominant === 'happy'
      ? 'Positive'
      : dominant === 'neutral'
      ? 'Baseline'
      : dominant === 'sad' || dominant === 'disgust'
      ? 'Moderate'
      : 'Elevated';

  const securityState: DomainInsightDetail['riskOrStateLevel'] =
    dominant === 'angry' || dominant === 'fear'
      ? 'Elevated'
      : dominant === 'disgust' || dominant === 'surprise'
      ? 'Moderate'
      : 'Low';

  const hciState: DomainInsightDetail['riskOrStateLevel'] =
    dominant === 'happy'
      ? 'Positive'
      : dominant === 'neutral'
      ? 'Baseline'
      : dominant === 'angry' || dominant === 'disgust'
      ? 'High'
      : 'Moderate';

  const psychSummaries: Record<EmotionKey, string> = {
    neutral: `Resting affective baseline (${confidence.toFixed(1)}%) with balanced autonomic tone. Useful as a reference state before introducing cognitive or emotional stimuli.`,
    happy: `Clear positive affective state (${confidence.toFixed(1)}%) anchored by ${auList}. Cheek elevation alongside lip-corner pull aligns with genuine positive appraisal.`,
    sad: `Low-arousal negative affect (${confidence.toFixed(1)}%) with secondary ${EMOTION_TAXONOMY[secondary].label.toLowerCase()} trace (${secondaryScore.toFixed(1)}%). Inner brow elevation and downturned commissures suggest emotional heaviness or fatigue.`,
    angry: `High-arousal negative activation (${confidence.toFixed(1)}%) marked by brow lowering and ocular tension (${auList}). Indicates acute frustration or defensive readiness.`,
    fear: `Elevated autonomic vigilance (${confidence.toFixed(1)}%) paired with ${auList}. Stretched lip tension and widened eye aperture signal perceived threat or anticipatory anxiety.`,
    disgust: `Visceral aversion pattern (${confidence.toFixed(1)}%) driven by nasal wrinkling and upper lip lift (${auList}). Reflects strong rejection of a sensory or conceptual stimulus.`,
    surprise: `Peak attentional orienting response (${confidence.toFixed(1)}%) with high arousal (${arousalText}). Rapidly precedes either positive delight or defensive concern depending on context.`,
  };

  const psychActions: Record<EmotionKey, string> = {
    neutral: 'Record as baseline session calibration prior to behavioral assessment.',
    happy: 'Log positive reinforcement window and compare against baseline valence.',
    sad: 'Observe duration across consecutive frames and evaluate supportive check-in cues.',
    angry: 'Track recovery latency back to baseline arousal and note preceding trigger events.',
    fear: 'Reduce stimulus intensity and monitor breathing cadence or micro-expression persistence.',
    disgust: 'Document stimulus pairing to distinguish sensory aversion from interpersonal friction.',
    surprise: 'Capture follow-up frames over the next 2–4 seconds to observe secondary appraisal.',
  };

  const securitySummaries: Record<EmotionKey, string> = {
    neutral: `Composure matches standard checkpoint baseline (${confidence.toFixed(1)}%). No involuntary high-arousal muscular spikes detected across upper or lower facial zones.`,
    happy: `Positive facial posture (${confidence.toFixed(1)}%) with low threat arousal. Verify contextual alignment if observed during formal compliance questioning.`,
    sad: `Low-arousal distress pattern (${confidence.toFixed(1)}%). Low escalation probability, though fatigue or vulnerability cues warrant calm, clear communication.`,
    angry: `Elevated hostility indicator (${confidence.toFixed(1)}%, arousal ${arousalText}) across ${auList}. Compressed lips and furrowed glabella correlate with heightened escalation risk.`,
    fear: `Acute stress and apprehension signature (${confidence.toFixed(1)}%, arousal ${arousalText}). Horizontal lip stretch and brow tension may indicate duress or heightened situational alarm.`,
    disgust: `Aversive reaction (${confidence.toFixed(1)}%) localized around mid-face (${auList}). May indicate strong resistance to procedural instructions or environmental discomfort.`,
    surprise: `Sudden startle signature (${confidence.toFixed(1)}%, arousal ${arousalText}). Indicates an unexpected environmental trigger or unpredicted prompt requiring brief reassessment.`,
  };

  const securityActions: Record<EmotionKey, string> = {
    neutral: 'Proceed with standard verification workflow; no escalation flags raised.',
    happy: 'Maintain routine observation; cross-check against situational context.',
    sad: 'Apply calm verbal guidance and verify whether assistance is required.',
    angry: 'Initiate verbal de-escalation posture and maintain safe spatial clearance.',
    fear: 'Conduct calm secondary check to rule out duress or environmental hazard.',
    disgust: 'Clarify procedural expectations calmly and monitor for rising anger cues.',
    surprise: 'Pause briefly for cognitive orientation and evaluate subsequent frame stability.',
  };

  const hciSummaries: Record<EmotionKey, string> = {
    neutral: `Steady, unstrained visual engagement (${confidence.toFixed(1)}%). Interface demands appear matched to user cognitive capacity without friction spikes.`,
    happy: `Strong user delight signal (${confidence.toFixed(1)}%, valence ${valenceText}). Current interaction flow is intuitive and rewarding.`,
    sad: `Disengagement or task discouragement signal (${confidence.toFixed(1)}%). Users displaying sustained low-valence affect often struggle with unclear recovery paths.`,
    angry: `High-friction usability alert (${confidence.toFixed(1)}%, arousal ${arousalText}). Strongly associated with broken workflows, unexpected errors, or repetitive form failures.`,
    fear: `Hesitation and uncertainty cue (${confidence.toFixed(1)}%). Frequently observed during irreversible actions, unfamiliar permissions, or ambiguous payment steps.`,
    disgust: `Negative aesthetic or content reaction (${confidence.toFixed(1)}%). Signals intrusive modals, jarring contrast, or misaligned visual messaging.`,
    surprise: `Unexpected interface state change detected (${confidence.toFixed(1)}%). Indicates either an engaging reveal or an unanticipated layout shift.`,
  };

  const hciActions: Record<EmotionKey, string> = {
    neutral: 'Keep current layout density and avoid interruptive tooltips.',
    happy: 'Preserve interaction pattern as a validated UX benchmark.',
    sad: 'Surface contextual guidance, progress reassurance, or simplified next steps.',
    angry: 'Trigger immediate error-recovery assistance and log UI step for UX triage.',
    fear: 'Display clear undo guarantees, transparent explanations, and confirmation previews.',
    disgust: 'Audit surrounding visual clutter, copy tone, and notification timing.',
    surprise: 'Verify transition predictability and ensure clear visual focus continuity.',
  };

  return {
    psychology: {
      domain: 'psychology',
      title: 'Psychology & Behavioral Research',
      signalLabel: `${EMOTION_TAXONOMY[dominant].label} Affective Profile`,
      riskOrStateLevel: psychState,
      summary: psychSummaries[dominant],
      recommendedAction: psychActions[dominant],
      metrics: [
        { label: 'Valence Index', value: valenceText },
        { label: 'Arousal Level', value: arousalText },
        { label: 'Active FACS', value: auList },
      ],
    },
    security: {
      domain: 'security',
      title: 'Security & Threat Assessment',
      signalLabel:
        securityState === 'Elevated'
          ? 'Elevated Stress / Escalation Signal'
          : securityState === 'Moderate'
          ? 'Contextual Anomaly Cue'
          : 'Nominal Composure Profile',
      riskOrStateLevel: securityState,
      summary: securitySummaries[dominant],
      recommendedAction: securityActions[dominant],
      metrics: [
        { label: 'Escalation Tier', value: securityState },
        { label: 'Autonomic Arousal', value: `${Math.round(arousal * 100)}%` },
        { label: 'Primary Class', value: `${EMOTION_TAXONOMY[dominant].label} (${confidence.toFixed(1)}%)` },
      ],
    },
    hci: {
      domain: 'hci',
      title: 'Human-Computer Interaction',
      signalLabel:
        hciState === 'High'
          ? 'High Interface Friction'
          : hciState === 'Positive'
          ? 'Positive UX Engagement'
          : hciState === 'Baseline'
          ? 'Steady Cognitive Flow'
          : 'Adaptive Attention Cue',
      riskOrStateLevel: hciState,
      summary: hciSummaries[dominant],
      recommendedAction: hciActions[dominant],
      metrics: [
        { label: 'UX Signal', value: hciState },
        { label: 'Engagement Valence', value: valenceText },
        {
          label: 'Secondary Trace',
          value: `${EMOTION_TAXONOMY[secondary].label} (${secondaryScore.toFixed(1)}%)`,
        },
      ],
    },
  };
}

/**
 * Escapes and serializes session records into a standards-compliant CSV string.
 */
export function exportSessionRecordsToCsv(records: SessionRecord[]): string {
  const escapeCell = (value: string | number): string => {
    const str = String(value);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'Frame ID',
    'Recorded At',
    'Frame Label',
    'Source',
    'Dominant Emotion',
    'Confidence (%)',
    'Valence',
    'Arousal',
    'Neutral (%)',
    'Happy (%)',
    'Sad (%)',
    'Angry (%)',
    'Fear (%)',
    'Disgust (%)',
    'Surprise (%)',
  ];

  const rows = records.map((rec) =>
    [
      rec.id,
      rec.recordedAt,
      rec.frameLabel,
      rec.sourceType,
      EMOTION_TAXONOMY[rec.dominantEmotion].label,
      rec.confidence.toFixed(1),
      rec.valence.toFixed(2),
      rec.arousal.toFixed(2),
      rec.scores.neutral.toFixed(1),
      rec.scores.happy.toFixed(1),
      rec.scores.sad.toFixed(1),
      rec.scores.angry.toFixed(1),
      rec.scores.fear.toFixed(1),
      rec.scores.disgust.toFixed(1),
      rec.scores.surprise.toFixed(1),
    ]
      .map(escapeCell)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

/**
 * Builds fallback FACS Action Units from emotion scores when a vision response omits them.
 */
export function buildFallbackActionUnits(
  dominant: EmotionKey,
  scores: EmotionScores
): ActionUnit[] {
  const confidence = scores[dominant];
  const intensity: ActionUnit['intensity'] =
    confidence >= 80 ? 'D' : confidence >= 55 ? 'C' : 'B';

  const presets: Record<EmotionKey, ActionUnit[]> = {
    neutral: [
      {
        code: 'AU0',
        name: 'Resting Facial Tone',
        intensity: 'A',
        region: 'mid',
        observation: 'Balanced facial musculature with relaxed brow and neutral lip closure.',
      },
      {
        code: 'AU41',
        name: 'Natural Lid Relaxation',
        intensity: 'A',
        region: 'upper',
        observation: 'Unstrained upper eyelid aperture without brow furrow or squint.',
      },
    ],
    happy: [
      {
        code: 'AU12',
        name: 'Lip Corner Puller',
        intensity,
        region: 'lower',
        observation: 'Zygomaticus major contraction elevating bilateral mouth corners.',
      },
      {
        code: 'AU6',
        name: 'Cheek Raiser',
        intensity: confidence >= 65 ? 'C' : 'B',
        region: 'mid',
        observation: 'Orbicularis oculi activation raising cheeks and softening lower lids.',
      },
    ],
    sad: [
      {
        code: 'AU1',
        name: 'Inner Brow Raiser',
        intensity,
        region: 'upper',
        observation: 'Medial frontalis elevation lifting inner eyebrow corners.',
      },
      {
        code: 'AU15',
        name: 'Lip Corner Depressor',
        intensity: confidence >= 60 ? 'C' : 'B',
        region: 'lower',
        observation: 'Downward pull of mouth commissures indicating low-valence affect.',
      },
    ],
    angry: [
      {
        code: 'AU4',
        name: 'Brow Lowerer',
        intensity,
        region: 'upper',
        observation: 'Corrugator contraction drawing eyebrows downward and medially.',
      },
      {
        code: 'AU23',
        name: 'Lip Tightener',
        intensity: confidence >= 60 ? 'C' : 'B',
        region: 'lower',
        observation: 'Orbicularis oris compression narrowing and firming lip margin.',
      },
    ],
    fear: [
      {
        code: 'AU1+2',
        name: 'Brow Raiser',
        intensity,
        region: 'upper',
        observation: 'Elevated and slightly drawn-together brows widening upper orbital zone.',
      },
      {
        code: 'AU20',
        name: 'Lip Stretcher',
        intensity: confidence >= 60 ? 'C' : 'B',
        region: 'lower',
        observation: 'Horizontal retraction of lip corners signaling heightened vigilance.',
      },
    ],
    disgust: [
      {
        code: 'AU9',
        name: 'Nose Wrinkler',
        intensity,
        region: 'mid',
        observation: 'Levator labii contraction creasing the nasal bridge.',
      },
      {
        code: 'AU10',
        name: 'Upper Lip Raiser',
        intensity: confidence >= 60 ? 'C' : 'B',
        region: 'lower',
        observation: 'Upper lip elevation deepening the nasolabial fold.',
      },
    ],
    surprise: [
      {
        code: 'AU1+2',
        name: 'Outer & Inner Brow Raiser',
        intensity,
        region: 'upper',
        observation: 'Arched elevation of entire eyebrow contour.',
      },
      {
        code: 'AU26',
        name: 'Jaw Drop',
        intensity: confidence >= 60 ? 'C' : 'B',
        region: 'lower',
        observation: 'Relaxed mandible descent parting upper and lower lips.',
      },
    ],
  };

  return presets[dominant];
}

/**
 * Helper to construct a complete, normalized EmotionAnalysisResult from raw model output.
 */
export function assembleAnalysisResult(params: {
  id: string;
  timestamp: string;
  sourceLabel: string;
  sourceType: EmotionAnalysisResult['sourceType'];
  faceDetected: boolean;
  faceConfidence: number;
  rawScores: Partial<Record<EmotionKey, number>>;
  boundingBox?: Partial<FaceBoundingBox>;
  keypoints?: Partial<Record<keyof FacialKeypoints, Partial<Point2D>>>;
  poseNote?: string;
  actionUnits: ActionUnit[];
  visualSummary: string;
  faces?: DetectedFaceSummary[];
}): EmotionAnalysisResult {
  const scores = normalizeEmotionScores(params.rawScores);
  const ranked = rankEmotions(scores);
  const dominantEmotion = ranked[0].key;
  const secondaryEmotion = ranked[1].key;
  const clarityMargin = Math.round((ranked[0].score - ranked[1].score) * 10) / 10;
  const { valence, arousal } = computeAffectiveCoordinates(scores);
  const boundingBox = clampBoundingBox(params.boundingBox);
  const keypoints = sanitizeFacialKeypoints(params.keypoints, boundingBox);
  const safeFaceConfidence = Math.max(
    0,
    Math.min(100, Math.round(params.faceConfidence * 10) / 10)
  );
  const effectiveActionUnits = (() => {
    if (!params.faceDetected) return params.actionUnits;
    if (params.actionUnits.length >= 2) return params.actionUnits;
    const fallbacks = buildFallbackActionUnits(dominantEmotion, scores);
    const seen = new Set(params.actionUnits.map((u) => u.code));
    return [
      ...params.actionUnits,
      ...fallbacks.filter((u) => !seen.has(u.code)),
    ].slice(0, 3);
  })();

  const domainInsights = buildDomainInsights(
    dominantEmotion,
    secondaryEmotion,
    scores,
    valence,
    arousal,
    effectiveActionUnits
  );

  return {
    id: params.id,
    timestamp: params.timestamp,
    sourceLabel: params.sourceLabel,
    sourceType: params.sourceType,
    faceDetected: params.faceDetected,
    faceConfidence: safeFaceConfidence,
    dominantEmotion,
    secondaryEmotion,
    scores,
    valence,
    arousal,
    clarityMargin,
    boundingBox,
    keypoints,
    poseNote: params.poseNote,
    actionUnits: effectiveActionUnits,
    visualSummary: params.visualSummary,
    domainInsights,
    faces: params.faces,
  };
}
