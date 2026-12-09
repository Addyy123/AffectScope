export type EmotionKey =
  | 'neutral'
  | 'happy'
  | 'sad'
  | 'angry'
  | 'fear'
  | 'disgust'
  | 'surprise';

export const EMOTION_KEYS: readonly EmotionKey[] = [
  'neutral',
  'happy',
  'sad',
  'angry',
  'fear',
  'disgust',
  'surprise',
] as const;

export type EmotionScores = Record<EmotionKey, number>;

export type DomainKey = 'psychology' | 'security' | 'hci';

export type InputSourceMode = 'samples' | 'upload' | 'camera';

export type SmoothingPreset = 'off' | 'balanced' | 'stable';

export type VisionAccuracyMode = 'fast' | 'high';

export type AutoTrackEngine = 'on-device' | 'groq-10s' | 'groq-20s' | 'groq-30s';

export interface DetectedFaceSummary {
  faceIndex: number;
  boundingBox: FaceBoundingBox;
  keypoints?: FacialKeypoints;
  dominantEmotion: EmotionKey;
  confidence: number;
  scores: EmotionScores;
  actionUnits: ActionUnit[];
}

export interface Point2D {
  /** Normalized 0–100 percentage from left edge of image */
  x: number;
  /** Normalized 0–100 percentage from top edge of image */
  y: number;
}

export interface FacialKeypoints {
  leftBrow: Point2D;
  rightBrow: Point2D;
  leftEye: Point2D;
  rightEye: Point2D;
  noseTip: Point2D;
  mouthLeft: Point2D;
  mouthRight: Point2D;
  mouthTop: Point2D;
  mouthBottom: Point2D;
  chin: Point2D;
}

export interface FaceBoundingBox {
  /** Normalized 0–100 percentage from left edge of image */
  x: number;
  /** Normalized 0–100 percentage from top edge of image */
  y: number;
  /** Normalized 0–100 percentage width */
  width: number;
  /** Normalized 0–100 percentage height */
  height: number;
}

export interface ActionUnit {
  code: string;
  name: string;
  intensity: 'A' | 'B' | 'C' | 'D' | 'E';
  region: 'upper' | 'mid' | 'lower';
  observation: string;
}

export interface DomainInsightDetail {
  domain: DomainKey;
  title: string;
  signalLabel: string;
  riskOrStateLevel: 'Low' | 'Moderate' | 'Elevated' | 'High' | 'Positive' | 'Baseline';
  summary: string;
  recommendedAction: string;
  metrics: {
    label: string;
    value: string;
  }[];
}

export interface FrameQualityMetrics {
  brightness: number; // 0 to 255 average luminance
  lightingStatus: 'dark' | 'optimal' | 'bright';
  sharpness: number; // 0 to 100 normalized Laplacian score
  sharpnessStatus: 'blurry' | 'fair' | 'sharp';
  motionDelta: number; // 0 to 100 frame-to-frame movement score
  stabilityStatus: 'moving' | 'steady';
  guidance: string;
}

export interface NeutralBaselineProfile {
  calibratedAt: string;
  baselineScores: EmotionScores;
}

export interface EmotionAnalysisResult {
  id: string;
  timestamp: string;
  sourceLabel: string;
  sourceType: 'benchmark' | 'live-vision' | 'upload' | 'camera';
  faceDetected: boolean;
  faceConfidence: number; // 0 to 100
  dominantEmotion: EmotionKey;
  secondaryEmotion: EmotionKey;
  scores: EmotionScores; // normalized percentages summing to 100.0
  valence: number; // -1.00 to +1.00
  arousal: number; // 0.00 to 1.00
  clarityMargin: number; // difference between top 2 emotions
  boundingBox: FaceBoundingBox;
  keypoints?: FacialKeypoints;
  poseNote?: string;
  actionUnits: ActionUnit[];
  visualSummary: string;
  domainInsights: Record<DomainKey, DomainInsightDetail>;
  faces?: DetectedFaceSummary[];
}

export interface EmotionDefinition {
  key: EmotionKey;
  label: string;
  color: string;
  barClass: string;
  textClass: string;
  borderClass: string;
  valenceAnchor: number;
  arousalAnchor: number;
  primaryAUs: string[];
  anatomicalMarkers: string;
  psychologyRole: string;
  securityRole: string;
  hciRole: string;
}

export interface FacialLandmarkPoint {
  id: string;
  group: 'leftBrow' | 'rightBrow' | 'leftEye' | 'rightEye' | 'nose' | 'mouth' | 'jaw';
  x: number; // 0–100 image space
  y: number; // 0–100 image space
}

export interface SamplePortraitDefinition {
  id: string;
  subjectCode: string;
  label: string;
  targetEmotion: EmotionKey;
  captureNote: string;
  analysis: EmotionAnalysisResult;
}

export interface SessionRecord {
  id: string;
  recordedAt: string;
  frameLabel: string;
  sourceType: EmotionAnalysisResult['sourceType'];
  dominantEmotion: EmotionKey;
  confidence: number;
  valence: number;
  arousal: number;
  scores: EmotionScores;
  sampleId?: string;
  analysis: EmotionAnalysisResult;
}
