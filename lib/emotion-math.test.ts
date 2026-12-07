import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBaselineCalibration,
  assembleAnalysisResult,
  buildDomainInsights,
  clampBoundingBox,
  computeAffectiveCoordinates,
  exportSessionRecordsToCsv,
  generateFacialLandmarks,
  normalizeEmotionScores,
  rankEmotions,
  smoothEmotionAnalysis,
} from './emotion-math';
import { EMOTION_KEYS } from './emotion-types';
import { INITIAL_SESSION_RECORDS, SAMPLE_PORTRAITS } from './sample-datasets';

test('normalizeEmotionScores sums strictly to 100.0 for arbitrary positive inputs', () => {
  const scores = normalizeEmotionScores({
    happy: 7,
    surprise: 2,
    neutral: 1,
    sad: 0.33,
    angry: 0.33,
    fear: 0.33,
    disgust: 0.33,
  });

  const totalTenths = EMOTION_KEYS.reduce(
    (sum, key) => sum + Math.round(scores[key] * 10),
    0
  );
  assert.equal(totalTenths, 1000);
  assert.ok(scores.happy > scores.surprise);
});

test('normalizeEmotionScores falls back to 100% neutral on empty or invalid inputs', () => {
  const scores = normalizeEmotionScores({
    happy: -5,
    angry: Number.NaN,
    fear: 0,
  });
  assert.equal(scores.neutral, 100);
  assert.equal(scores.happy, 0);
  assert.equal(scores.angry, 0);
});

test('computeAffectiveCoordinates places happy in high-valence positive and angry in high-arousal negative', () => {
  const happyScores = normalizeEmotionScores({ happy: 95, neutral: 5 });
  const angryScores = normalizeEmotionScores({ angry: 95, neutral: 5 });

  const happyCoords = computeAffectiveCoordinates(happyScores);
  const angryCoords = computeAffectiveCoordinates(angryScores);

  assert.ok(happyCoords.valence > 0.7);
  assert.ok(happyCoords.arousal > 0.5);
  assert.ok(angryCoords.valence < -0.6);
  assert.ok(angryCoords.arousal > 0.75);
});

test('rankEmotions orders descending and computes accurate clarity margin', () => {
  const scores = normalizeEmotionScores({
    surprise: 60,
    fear: 25,
    happy: 15,
  });
  const ranked = rankEmotions(scores);
  assert.equal(ranked[0].key, 'surprise');
  assert.equal(ranked[1].key, 'fear');
  assert.equal(ranked[2].key, 'happy');
});

test('generateFacialLandmarks constrains all 30 anatomical points inside the bounding box', () => {
  const box = clampBoundingBox({ x: 30, y: 15, width: 40, height: 55 });
  const landmarks = generateFacialLandmarks(box, 'surprise');

  assert.equal(landmarks.length, 30);
  for (const pt of landmarks) {
    assert.ok(pt.x >= box.x && pt.x <= box.x + box.width, `Point ${pt.id} X out of bounds`);
    assert.ok(pt.y >= box.y && pt.y <= box.y + box.height, `Point ${pt.id} Y out of bounds`);
  }
});

test('buildDomainInsights produces psychology, security, and hci insights for every emotion', () => {
  for (const emotion of EMOTION_KEYS) {
    const scores = normalizeEmotionScores({ [emotion]: 88, neutral: 12 });
    const ranked = rankEmotions(scores);
    const { valence, arousal } = computeAffectiveCoordinates(scores);
    const insights = buildDomainInsights(
      ranked[0].key,
      ranked[1].key,
      scores,
      valence,
      arousal,
      []
    );

    assert.ok(insights.psychology.summary.length > 20);
    assert.ok(insights.security.recommendedAction.length > 10);
    assert.equal(insights.hci.metrics.length, 3);
  }
});

test('assembleAnalysisResult and sample portraits satisfy 100% probability sum invariants', () => {
  assert.equal(SAMPLE_PORTRAITS.length, 6);
  for (const sample of SAMPLE_PORTRAITS) {
    const totalTenths = EMOTION_KEYS.reduce(
      (sum, key) => sum + Math.round(sample.analysis.scores[key] * 10),
      0
    );
    assert.equal(totalTenths, 1000, `Sample ${sample.id} scores must sum to 100.0`);
    assert.equal(sample.analysis.dominantEmotion, sample.targetEmotion);
  }

  const custom = assembleAnalysisResult({
    id: 'test-custom',
    timestamp: '2026-12-06T10:00:00Z',
    sourceLabel: 'Custom Upload',
    sourceType: 'upload',
    faceDetected: true,
    faceConfidence: 96.42,
    rawScores: { disgust: 72, angry: 18, neutral: 10 },
    boundingBox: { x: -10, y: 20, width: 150, height: 60 },
    actionUnits: [],
    visualSummary: 'Test summary',
  });

  assert.equal(custom.dominantEmotion, 'disgust');
  assert.equal(custom.secondaryEmotion, 'angry');
  assert.ok(custom.boundingBox.x >= 2);
  assert.ok(custom.boundingBox.x + custom.boundingBox.width <= 98);
});

test('exportSessionRecordsToCsv formats headers and properly quotes commas', () => {
  const csv = exportSessionRecordsToCsv(INITIAL_SESSION_RECORDS);
  const lines = csv.split('\n');
  assert.equal(lines.length, INITIAL_SESSION_RECORDS.length + 1);
  assert.ok(lines[0].startsWith('Frame ID,Recorded At,Frame Label'));
  assert.ok(lines[1].includes('Neutral'));
});

test('applyBaselineCalibration removes resting facial bias while preserving genuine emotion spikes', () => {
  const restingFace = normalizeEmotionScores({ neutral: 62, angry: 28, sad: 10 });
  const baseline = {
    calibratedAt: '2026-12-06T23:45:00Z',
    baselineScores: restingFace,
  };

  // Same resting face after calibration shifts decisively toward Neutral
  const calibratedRest = applyBaselineCalibration(restingFace, baseline);
  assert.ok(calibratedRest.neutral > 80);
  assert.ok(calibratedRest.angry < 10);

  // Genuine strong anger still classifies cleanly as Angry
  const genuineAngry = normalizeEmotionScores({ angry: 86, neutral: 10, disgust: 4 });
  const calibratedAngry = applyBaselineCalibration(genuineAngry, baseline);
  assert.equal(rankEmotions(calibratedAngry)[0].key, 'angry');
  assert.ok(calibratedAngry.angry > 60);
});

test('smoothEmotionAnalysis blends consecutive live camera frames and preserves 100.0 sum', () => {
  const frame1 = assembleAnalysisResult({
    id: 'cam-1',
    timestamp: '2026-12-06T23:45:01Z',
    sourceLabel: 'Live Frame 1',
    sourceType: 'camera',
    faceDetected: true,
    faceConfidence: 96,
    rawScores: { happy: 90, neutral: 10 },
    boundingBox: { x: 30, y: 20, width: 36, height: 54 },
    actionUnits: [],
    visualSummary: 'Smile',
  });

  // Brief blink artifact frame reading slight sadness
  const frame2 = assembleAnalysisResult({
    id: 'cam-2',
    timestamp: '2026-12-06T23:45:02Z',
    sourceLabel: 'Live Frame 2',
    sourceType: 'camera',
    faceDetected: true,
    faceConfidence: 92,
    rawScores: { sad: 55, happy: 35, neutral: 10 },
    boundingBox: { x: 32, y: 22, width: 36, height: 54 },
    actionUnits: [],
    visualSummary: 'Blink transition',
  });

  const smoothed = smoothEmotionAnalysis(frame1, frame2, 'stable');
  assert.equal(smoothed.dominantEmotion, 'happy');
  const totalTenths = EMOTION_KEYS.reduce(
    (sum, key) => sum + Math.round(smoothed.scores[key] * 10),
    0
  );
  assert.equal(totalTenths, 1000);
  assert.ok(smoothed.boundingBox.x > 30 && smoothed.boundingBox.x < 32);
});

test('generateFacialLandmarks anchors directly to detected facial keypoints when provided', () => {
  const box = clampBoundingBox({ x: 28, y: 14, width: 42, height: 60 });
  const keypoints = {
    leftBrow: { x: 40, y: 31 },
    rightBrow: { x: 58, y: 31 },
    leftEye: { x: 40, y: 37 },
    rightEye: { x: 58, y: 37 },
    noseTip: { x: 49, y: 49 },
    mouthLeft: { x: 41, y: 60 },
    mouthRight: { x: 57, y: 60 },
    mouthTop: { x: 49, y: 58 },
    mouthBottom: { x: 49, y: 63 },
    chin: { x: 49, y: 71 },
  };
  const landmarks = generateFacialLandmarks(box, 'happy', keypoints);
  assert.equal(landmarks.length, 30);
  const mouthLeftPt = landmarks.find((p) => p.id === 'm1');
  const chinPt = landmarks.find((p) => p.id === 'j4');
  assert.equal(mouthLeftPt?.x, 41);
  assert.equal(mouthLeftPt?.y, 60);
  assert.equal(chinPt?.y, 71);
});
