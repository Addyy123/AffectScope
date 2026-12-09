'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import {
  Activity,
  AlertCircle,
  Camera,
  CameraOff,
  Check,
  Crosshair,
  FlipHorizontal2,
  Grid3X3,
  Loader2,
  Plus,
  RefreshCw,
  ScanFace,
  SlidersHorizontal,
  Target,
  Upload,
} from 'lucide-react';
import { analyzeFramePixels, computeCoverCropRect } from '@/lib/camera-quality';
import { EMOTION_TAXONOMY, generateFacialLandmarks } from '@/lib/emotion-math';
import {
  AutoTrackEngine,
  EmotionAnalysisResult,
  FrameQualityMetrics,
  InputSourceMode,
  NeutralBaselineProfile,
  SamplePortraitDefinition,
  SmoothingPreset,
  VisionAccuracyMode,
} from '@/lib/emotion-types';
import type { TimelineFrameItem } from './EmotionDetectionWorkspace';
import { SAMPLE_PORTRAIT_IMAGES } from './sample-portrait-images';

interface OpticalViewportProps {
  mode: InputSourceMode;
  onModeChange: (mode: InputSourceMode) => void;
  samples: SamplePortraitDefinition[];
  activeSampleId: string;
  onSelectSample: (sample: SamplePortraitDefinition) => void;
  uploadedImageUrl: string | null;
  uploadedFileName: string | null;
  cameraSnapshotUrl: string | null;
  analysis: EmotionAnalysisResult;
  isAnalyzing: boolean;
  errorMessage: string | null;
  onClearError: () => void;
  onUploadFiles: (files: File[]) => void;
  batchTimeline: TimelineFrameItem[];
  onSelectTimelineFrame: (item: TimelineFrameItem) => void;
  onRunLiveVisionOnCurrent: () => void;
  onAnalyzeCameraFrame: (
    dataUrl: string,
    options?: { isAutoTrack?: boolean; calibrateNeutral?: boolean; useOnDevice?: boolean }
  ) => Promise<void>;
  onSaveToSession: () => void;
  justSaved: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  // Live camera precision controls
  accuracyMode: VisionAccuracyMode;
  onAccuracyModeChange: (mode: VisionAccuracyMode) => void;
  smoothingPreset: SmoothingPreset;
  onSmoothingPresetChange: (preset: SmoothingPreset) => void;
  autoTrackEngine: AutoTrackEngine;
  onAutoTrackEngineChange: (engine: AutoTrackEngine) => void;
  neutralBaseline: NeutralBaselineProfile | null;
  onClearBaseline: () => void;
  isCalibrating: boolean;
}

const CAPTURE_WIDTH = 768;
const CAPTURE_HEIGHT = 576; // Exact 4:3 matching stage aspect-[4/3]
const QUALITY_WIDTH = 160;
const QUALITY_HEIGHT = 120;

export default function OpticalViewport({
  mode,
  onModeChange,
  samples,
  activeSampleId,
  onSelectSample,
  uploadedImageUrl,
  uploadedFileName,
  cameraSnapshotUrl,
  analysis,
  isAnalyzing,
  errorMessage,
  onClearError,
  onUploadFiles,
  batchTimeline,
  onSelectTimelineFrame,
  onRunLiveVisionOnCurrent,
  onAnalyzeCameraFrame,
  onSaveToSession,
  justSaved,
  fileInputRef,
  accuracyMode,
  onAccuracyModeChange,
  smoothingPreset,
  onSmoothingPresetChange,
  autoTrackEngine,
  onAutoTrackEngineChange,
  neutralBaseline,
  onClearBaseline,
  isCalibrating,
}: OpticalViewportProps) {
  const [showBox, setShowBox] = useState(true);
  const [showLandmarks, setShowLandmarks] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  const [cursorCoords, setCursorCoords] = useState<{ x: number; y: number } | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Live camera states
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const prevLumaRef = useRef<Float32Array | null>(null);
  const inFlightRef = useRef<boolean>(false);
  const qualityRef = useRef<FrameQualityMetrics | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [mirrorCamera, setMirrorCamera] = useState(true);
  const [autoTrack, setAutoTrack] = useState(false);
  const [frameQuality, setFrameQuality] = useState<FrameQualityMetrics | null>(null);

  const releaseMediaStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    prevLumaRef.current = null;
    qualityRef.current = null;
  }, []);

  const stopCamera = useCallback(() => {
    releaseMediaStream();
    setCameraActive(false);
    setCameraLoading(false);
    setAutoTrack(false);
    setFrameQuality(null);
  }, [releaseMediaStream]);

  useEffect(() => {
    if (mode !== 'camera') {
      releaseMediaStream();
    }
    return () => {
      releaseMediaStream();
    };
  }, [mode, releaseMediaStream]);

  /**
   * Captures the exact visible 4:3 center-cropped region (matching object-cover & mirror state)
   * so returned bounding boxes and 10-point facial keypoints align 1:1 with the live video.
   */
  const grabAlignedFrame = useCallback(
    (qualityCheckOnly = false): { dataUrl: string; sharpness: number } | null => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return null;

      const srcW = video.videoWidth || 1280;
      const srcH = video.videoHeight || 720;
      const { sx, sy, sw, sh } = computeCoverCropRect(srcW, srcH, 4 / 3);

      // Fast downsampled quality check
      const qCanvas = document.createElement('canvas');
      qCanvas.width = QUALITY_WIDTH;
      qCanvas.height = QUALITY_HEIGHT;
      const qCtx = qCanvas.getContext('2d', { willReadFrequently: true });
      if (!qCtx) return null;

      if (mirrorCamera) {
        qCtx.translate(QUALITY_WIDTH, 0);
        qCtx.scale(-1, 1);
      }
      qCtx.drawImage(video, sx, sy, sw, sh, 0, 0, QUALITY_WIDTH, QUALITY_HEIGHT);
      const imageData = qCtx.getImageData(0, 0, QUALITY_WIDTH, QUALITY_HEIGHT);
      const { metrics, luma } = analyzeFramePixels(
        imageData.data,
        QUALITY_WIDTH,
        QUALITY_HEIGHT,
        prevLumaRef.current
      );
      prevLumaRef.current = luma;
      qualityRef.current = metrics;
      setFrameQuality(metrics);

      if (qualityCheckOnly) {
        return { dataUrl: '', sharpness: metrics.sharpness };
      }

      // High-detail 768x576 aligned JPEG frame for vision inference
      const canvas = document.createElement('canvas');
      canvas.width = CAPTURE_WIDTH;
      canvas.height = CAPTURE_HEIGHT;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      if (mirrorCamera) {
        ctx.translate(CAPTURE_WIDTH, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, CAPTURE_WIDTH, CAPTURE_HEIGHT);
      return {
        dataUrl: canvas.toDataURL('image/jpeg', 0.92),
        sharpness: metrics.sharpness,
      };
    },
    [mirrorCamera]
  );

  /**
   * Captures a rapid 3-frame micro-burst (~160ms) and picks the sharpest frame
   * to avoid motion blur or mid-blink artifacts on manual captures & calibration.
   */
  const grabSharpestBurstFrame = useCallback(async (): Promise<string | null> => {
    let bestFrame: { dataUrl: string; sharpness: number } | null = null;
    for (let i = 0; i < 3; i++) {
      const sample = grabAlignedFrame(false);
      if (sample && (!bestFrame || sample.sharpness >= bestFrame.sharpness)) {
        bestFrame = sample;
      }
      if (i < 2) {
        await new Promise((resolve) => window.setTimeout(resolve, 75));
      }
    }
    return bestFrame?.dataUrl ?? null;
  }, [grabAlignedFrame]);

  // Continuous lightweight client-side frame quality monitor (lighting / focus / motion)
  useEffect(() => {
    if (!cameraActive || mode !== 'camera') return;
    const timer = window.setInterval(() => {
      grabAlignedFrame(true);
    }, 450);
    return () => window.clearInterval(timer);
  }, [cameraActive, mode, grabAlignedFrame]);

  // Smart non-overlapping live auto-tracking loop
  useEffect(() => {
    if (!cameraActive || !autoTrack || mode !== 'camera') return;

    let cancelled = false;
    let timeoutId: number | null = null;
    const isOnDevice = autoTrackEngine === 'on-device';
    const intervalMs =
      autoTrackEngine === 'on-device'
        ? 450
        : autoTrackEngine === 'groq-10s'
        ? 10000
        : autoTrackEngine === 'groq-20s'
        ? 20000
        : 30000;

    const runTick = async () => {
      if (cancelled) return;

      // Skip frame if user is moving rapidly or another inference is already in flight
      if (inFlightRef.current || qualityRef.current?.stabilityStatus === 'moving') {
        timeoutId = window.setTimeout(runTick, 400);
        return;
      }

      const captured = grabAlignedFrame(false);
      if (captured?.dataUrl) {
        inFlightRef.current = true;
        try {
          await onAnalyzeCameraFrame(captured.dataUrl, {
            isAutoTrack: true,
            useOnDevice: isOnDevice,
          });
        } finally {
          inFlightRef.current = false;
        }
      }

      if (!cancelled) {
        timeoutId = window.setTimeout(runTick, intervalMs);
      }
    };

    timeoutId = window.setTimeout(runTick, 300);

    return () => {
      cancelled = true;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, [cameraActive, autoTrack, autoTrackEngine, mode, grabAlignedFrame, onAnalyzeCameraFrame]);

  const startCamera = async () => {
    setCameraError(null);
    onClearError();
    setCameraLoading(true);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error(
          'Camera capture is not supported in this browser environment. Try uploading a photo instead.'
        );
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 960 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to access camera. Check browser permissions or upload a portrait image.';
      setCameraError(msg);
      setCameraActive(false);
    } finally {
      setCameraLoading(false);
    }
  };

  const handleManualCapture = async () => {
    if (!cameraActive || inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const bestDataUrl = await grabSharpestBurstFrame();
      if (bestDataUrl) {
        await onAnalyzeCameraFrame(bestDataUrl, { isAutoTrack: false });
      }
    } finally {
      inFlightRef.current = false;
    }
  };

  const handleCalibrateNeutral = async () => {
    if (!cameraActive || inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const bestDataUrl = await grabSharpestBurstFrame();
      if (bestDataUrl) {
        await onAnalyzeCameraFrame(bestDataUrl, { calibrateNeutral: true });
      }
    } finally {
      inFlightRef.current = false;
    }
  };

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setCursorCoords({ x, y });
  };

  const handleFileSelection = (files: FileList | null | undefined) => {
    if (!files || files.length === 0) return;
    onClearError();
    onUploadFiles(Array.from(files));
  };

  const activeSampleImage =
    SAMPLE_PORTRAIT_IMAGES[activeSampleId] ?? SAMPLE_PORTRAIT_IMAGES['sample-happy'];
  const dominantMeta = EMOTION_TAXONOMY[analysis.dominantEmotion];
  const landmarks = generateFacialLandmarks(
    analysis.boundingBox,
    analysis.dominantEmotion,
    analysis.keypoints
  );

  const groupedPoints = (group: string) =>
    landmarks
      .filter((pt) => pt.group === group)
      .map((pt) => `${pt.x},${pt.y}`)
      .join(' ');

  const hasDisplayedImage =
    mode === 'samples' ||
    (mode === 'upload' && Boolean(uploadedImageUrl)) ||
    (mode === 'camera' && (cameraActive || Boolean(cameraSnapshotUrl)));

  const hasLiveCameraOverlay =
    mode === 'camera' && cameraActive && analysis.sourceType === 'camera' && analysis.faceDetected;

  const showOverlays =
    (mode === 'samples' ||
      (mode === 'upload' && Boolean(uploadedImageUrl)) ||
      (mode === 'camera' && !cameraActive && Boolean(cameraSnapshotUrl)) ||
      hasLiveCameraOverlay) &&
    analysis.faceDetected &&
    (!isAnalyzing || autoTrack);

  return (
    <div className="flex flex-col gap-4">
      {/* Top Workbench Toolbar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        {/* Source Mode Segmented Controls */}
        <div
          role="tablist"
          aria-label="Image input source"
          className="grid w-full grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 sm:inline-flex sm:w-auto sm:items-center"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'samples'}
            onClick={() => {
              stopCamera();
              onModeChange('samples');
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer sm:px-3 sm:text-xs ${
              mode === 'samples'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ScanFace className="h-3.5 w-3.5 shrink-0 hidden sm:block" aria-hidden="true" />
            <span>Samples</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'upload'}
            onClick={() => {
              stopCamera();
              onModeChange('upload');
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer sm:px-3 sm:text-xs ${
              mode === 'upload'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="h-3.5 w-3.5 shrink-0 hidden sm:block" aria-hidden="true" />
            <span>Upload Image</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'camera'}
            onClick={() => onModeChange('camera')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer sm:px-3 sm:text-xs ${
              mode === 'camera'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Camera className="h-3.5 w-3.5 shrink-0 hidden sm:block" aria-hidden="true" />
            <span>Live Camera</span>
          </button>
        </div>

        {/* Optical Overlay Toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={showBox}
            onClick={() => setShowBox((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              showBox
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Face Box</span>
          </button>

          <button
            type="button"
            aria-pressed={showLandmarks}
            onClick={() => setShowLandmarks((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              showLandmarks
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
            }`}
          >
            <ScanFace className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Landmarks</span>
          </button>

          <button
            type="button"
            aria-pressed={showGrid}
            onClick={() => setShowGrid((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              showGrid
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Grid</span>
          </button>
        </div>
      </div>

      {/* Hidden File Input shared by TopNav Upload button & Upload Mode */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
        aria-label="Upload facial portrait images or video"
        className="sr-only"
        onChange={(e) => {
          handleFileSelection(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Main Optical Stage */}
      <div
        data-testid="optical-stage"
        onMouseMove={handleStageMouseMove}
        onMouseLeave={() => setCursorCoords(null)}
        className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-900 cursor-crosshair select-none"
      >
        {/* Mode 1: Sample Portraits */}
        {mode === 'samples' && (
          <Image
            src={activeSampleImage}
            alt={`Studio reference portrait displaying ${dominantMeta.label.toLowerCase()} facial expression`}
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 60vw"
            referrerPolicy="no-referrer"
            className="object-cover"
          />
        )}

        {/* Mode 2: Uploaded Photo */}
        {mode === 'upload' &&
          (uploadedImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={uploadedImageUrl}
              alt={uploadedFileName ? `Uploaded image ${uploadedFileName}` : 'Uploaded facial image'}
              referrerPolicy="no-referrer"
              className="h-full w-full object-contain bg-slate-950"
            />
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleFileSelection(e.dataTransfer.files);
              }}
              className={`flex h-full w-full flex-col items-center justify-center gap-4 bg-slate-50 px-6 text-center transition-colors ${
                dragActive ? 'bg-blue-50/70' : ''
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-blue-600">
                <Upload className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="max-w-sm space-y-1.5">
                <p className="font-display text-base font-semibold text-slate-900">
                  Upload photo(s) or video for facial emotion detection
                </p>
                <p className="text-sm text-slate-500">
                  Drag and drop single/batch JPEG, PNG, WebP photos (multi-face supported) or an MP4/WebM video for keyframe emotion timeline.
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 cursor-pointer"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Choose Image(s) or Video</span>
              </button>
            </div>
          ))}

        {/* Mode 3: Live Camera */}
        {mode === 'camera' && (
          <div className="relative flex h-full w-full items-center justify-center bg-slate-950">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${mirrorCamera ? '-scale-x-100' : ''} ${
                cameraActive ? 'block' : 'hidden'
              }`}
            />

            {!cameraActive && cameraSnapshotUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={cameraSnapshotUrl}
                alt="Captured camera frame"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            )}

            {!cameraActive && !cameraSnapshotUrl && (
              <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-slate-50 px-6 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700">
                  {cameraError ? (
                    <CameraOff className="h-5 w-5 text-red-600" aria-hidden="true" />
                  ) : (
                    <Camera className="h-5 w-5 text-blue-600" aria-hidden="true" />
                  )}
                </div>
                <div className="max-w-md space-y-1.5">
                  <p className="font-display text-base font-semibold text-slate-900">
                    {cameraError ? 'Camera unavailable' : 'Precision live camera detection'}
                  </p>
                  <p className="text-sm text-slate-500">
                    {cameraError ??
                      'Enable your webcam for 4:3 aligned facial tracking, real-time lighting and sharpness checks, neutral baseline calibration, and temporal smoothing.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    disabled={cameraLoading}
                    onClick={startCamera}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                  >
                    {cameraLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Camera className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{cameraLoading ? 'Requesting Camera...' : 'Start Camera'}</span>
                  </button>
                  {cameraError && (
                    <button
                      type="button"
                      onClick={() => onModeChange('upload')}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>Upload Photo Instead</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Live Camera Alignment Oval Guide (when active and no bounding box yet) */}
            {cameraActive && !hasLiveCameraOverlay && (
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
                aria-hidden="true"
              >
                <ellipse
                  cx="50"
                  cy="45"
                  rx="18"
                  ry="29"
                  fill="none"
                  stroke="rgba(255,255,255,0.65)"
                  strokeWidth="0.35"
                  strokeDasharray="1.8 1.5"
                />
                <line
                  x1="47.5"
                  y1="45"
                  x2="52.5"
                  y2="45"
                  stroke="rgba(255,255,255,0.5)"
                  strokeWidth="0.25"
                />
                <line
                  x1="50"
                  y1="42"
                  x2="50"
                  y2="48"
                  stroke="rgba(255,255,255,0.5)"
                  strokeWidth="0.25"
                />
              </svg>
            )}

            {/* Live Camera Top Quality Diagnostics Strip */}
            {cameraActive && frameQuality && (
              <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-black/75 via-black/35 to-transparent px-4 py-2.5 text-[11px] font-mono tabular-nums text-white">
                <div className="flex items-center gap-2">
                  <span>
                    Lighting:{' '}
                    <strong
                      className={
                        frameQuality.lightingStatus === 'optimal'
                          ? 'text-teal-300'
                          : 'text-amber-300'
                      }
                    >
                      {frameQuality.lightingStatus === 'optimal'
                        ? 'Optimal'
                        : frameQuality.lightingStatus === 'dark'
                        ? 'Too Dark'
                        : 'Bright'}
                    </strong>
                  </span>
                  <span className="text-white/40" aria-hidden="true">
                    ·
                  </span>
                  <span>
                    Focus:{' '}
                    <strong
                      className={
                        frameQuality.sharpnessStatus === 'sharp'
                          ? 'text-teal-300'
                          : frameQuality.sharpnessStatus === 'fair'
                          ? 'text-sky-200'
                          : 'text-amber-300'
                      }
                    >
                      {frameQuality.sharpnessStatus === 'sharp'
                        ? 'Crisp'
                        : frameQuality.sharpnessStatus === 'fair'
                        ? 'Fair'
                        : 'Soft'}
                    </strong>
                  </span>
                  <span className="text-white/40" aria-hidden="true">
                    ·
                  </span>
                  <span>
                    {frameQuality.stabilityStatus === 'steady' ? 'Steady' : 'Hold Still'}
                  </span>
                </div>
                {hasLiveCameraOverlay && (
                  <span className="font-semibold text-white">
                    {dominantMeta.label} {analysis.scores[analysis.dominantEmotion].toFixed(1)}%
                  </span>
                )}
              </div>
            )}

            {/* Live Camera Bottom Action Bar */}
            {cameraActive && (
              <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-4 py-3.5">
                <span className="text-xs text-white/90 truncate max-w-[260px] sm:max-w-xs">
                  {autoTrack
                    ? isAnalyzing
                      ? 'Auto-tracking live frame...'
                      : 'Auto-track active · Smoothed inference'
                    : frameQuality?.guidance ?? 'Center face inside oval guide'}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={autoTrack}
                    onClick={() => setAutoTrack((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      autoTrack
                        ? 'bg-teal-600 text-white hover:bg-teal-500'
                        : 'border border-white/25 bg-black/50 text-white hover:bg-black/70'
                    }`}
                  >
                    <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{autoTrack ? 'Auto-Track On' : 'Auto-Track'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={handleManualCapture}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-blue-500 disabled:opacity-60 cursor-pointer"
                  >
                    <ScanFace className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Capture Frame</span>
                  </button>

                  <button
                    type="button"
                    disabled={isAnalyzing || isCalibrating}
                    onClick={handleCalibrateNeutral}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-black/50 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-black/70 disabled:opacity-60 cursor-pointer"
                  >
                    <Target className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{isCalibrating ? 'Calibrating...' : 'Calibrate Neutral'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={stopCamera}
                    aria-label="Stop camera stream"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/25 bg-black/50 px-2.5 py-1.5 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-black/70 cursor-pointer"
                  >
                    <CameraOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Stop</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Calibrated SVG Computer Vision Overlays */}
        {(showOverlays || showGrid) && (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            {/* Optional Coordinate Calibration Grid */}
            {showGrid && (
              <g stroke="rgba(255,255,255,0.24)" strokeWidth="0.18">
                {[20, 40, 50, 60, 80].map((pos) => (
                  <g key={pos}>
                    <line
                      x1={pos}
                      y1={0}
                      x2={pos}
                      y2={100}
                      strokeDasharray={pos === 50 ? undefined : '1 1.5'}
                    />
                    <line
                      x1={0}
                      y1={pos}
                      x2={100}
                      y2={pos}
                      strokeDasharray={pos === 50 ? undefined : '1 1.5'}
                    />
                  </g>
                ))}
              </g>
            )}

            {/* Bounding Box & Corner Reticles */}
            {showOverlays && showBox && (
              <g>
                {analysis.faces &&
                  analysis.faces.length > 1 &&
                  analysis.faces.slice(1).map((face) => {
                    const faceColor = EMOTION_TAXONOMY[face.dominantEmotion].color;
                    return (
                      <g key={`secondary-face-${face.faceIndex}`}>
                        <rect
                          x={face.boundingBox.x}
                          y={face.boundingBox.y}
                          width={face.boundingBox.width}
                          height={face.boundingBox.height}
                          fill="none"
                          stroke={faceColor}
                          strokeWidth="0.3"
                          strokeDasharray="1.2 0.8"
                          strokeOpacity="0.85"
                        />
                        <text
                          x={face.boundingBox.x + 0.8}
                          y={Math.max(3, face.boundingBox.y - 0.8)}
                          fill="#FFFFFF"
                          fontSize="2.2"
                          fontFamily="monospace"
                        >
                          {`F${face.faceIndex}: ${EMOTION_TAXONOMY[face.dominantEmotion].label} ${face.confidence.toFixed(0)}%`}
                        </text>
                      </g>
                    );
                  })}
                <rect
                  x={analysis.boundingBox.x}
                  y={analysis.boundingBox.y}
                  width={analysis.boundingBox.width}
                  height={analysis.boundingBox.height}
                  fill="none"
                  stroke={dominantMeta.color}
                  strokeWidth="0.35"
                  strokeOpacity="0.85"
                />
                {(() => {
                  const { x, y, width, height } = analysis.boundingBox;
                  const len = Math.min(width, height) * 0.14;
                  return (
                    <g stroke="#FFFFFF" strokeWidth="0.55" fill="none" strokeLinecap="square">
                      <path d={`M ${x} ${y + len} L ${x} ${y} L ${x + len} ${y}`} />
                      <path
                        d={`M ${x + width - len} ${y} L ${x + width} ${y} L ${x + width} ${y + len}`}
                      />
                      <path
                        d={`M ${x} ${y + height - len} L ${x} ${y + height} L ${x + len} ${y + height}`}
                      />
                      <path
                        d={`M ${x + width - len} ${y + height} L ${x + width} ${y + height} L ${x + width} ${y + height - len}`}
                      />
                    </g>
                  );
                })()}
              </g>
            )}

            {/* Facial Landmarks Mesh (Keypoint-anchored when available) */}
            {showOverlays && showLandmarks && (
              <g>
                <polyline
                  points={groupedPoints('leftBrow')}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="0.28"
                  strokeOpacity="0.85"
                />
                <polyline
                  points={groupedPoints('rightBrow')}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="0.28"
                  strokeOpacity="0.85"
                />
                <polygon
                  points={groupedPoints('leftEye')}
                  fill="none"
                  stroke={dominantMeta.color}
                  strokeWidth="0.28"
                  strokeOpacity="0.95"
                />
                <polygon
                  points={groupedPoints('rightEye')}
                  fill="none"
                  stroke={dominantMeta.color}
                  strokeWidth="0.28"
                  strokeOpacity="0.95"
                />
                <polyline
                  points={groupedPoints('nose')}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="0.24"
                  strokeOpacity="0.75"
                />
                <polygon
                  points={groupedPoints('mouth')}
                  fill="none"
                  stroke={dominantMeta.color}
                  strokeWidth="0.3"
                  strokeOpacity="0.95"
                />
                <polyline
                  points={groupedPoints('jaw')}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="0.22"
                  strokeOpacity="0.55"
                  strokeDasharray="0.8 0.8"
                />
                {landmarks.map((pt) => (
                  <circle
                    key={pt.id}
                    cx={pt.x}
                    cy={pt.y}
                    r="0.48"
                    fill="#FFFFFF"
                    stroke={dominantMeta.color}
                    strokeWidth="0.2"
                  />
                ))}
              </g>
            )}
          </svg>
        )}

        {/* Measured Contrast Scrim HUD Bar on Still Images */}
        {hasDisplayedImage && !cameraActive && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 via-black/40 to-transparent px-4 py-3 text-xs text-white">
            <div className="flex items-center gap-2 font-mono tabular-nums">
              <span className="font-semibold">
                {analysis.faceDetected
                  ? `${dominantMeta.label} ${analysis.scores[analysis.dominantEmotion].toFixed(1)}%`
                  : 'No face detected'}
              </span>
              <span aria-hidden="true" className="text-white/50">
                ·
              </span>
              <span className="text-white/80">{analysis.sourceLabel}</span>
            </div>
            <div className="hidden sm:flex items-center gap-2 font-mono tabular-nums text-[11px] text-white/80">
              {cursorCoords ? (
                <span>
                  X {cursorCoords.x.toFixed(1)}% · Y {cursorCoords.y.toFixed(1)}%
                </span>
              ) : (
                <span>
                  ROI {analysis.boundingBox.width.toFixed(0)}×{analysis.boundingBox.height.toFixed(0)}%
                </span>
              )}
            </div>
          </div>
        )}

        {/* Analyzing Loading Overlay (non-blocking during continuous Auto-Track) */}
        {isAnalyzing && !autoTrack && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-slate-950/65 text-white backdrop-blur-[2px]"
          >
            <Loader2 className="h-7 w-7 animate-spin text-blue-400" aria-hidden="true" />
            <p className="text-sm font-medium">
              {isCalibrating
                ? 'Calibrating neutral facial baseline...'
                : 'Analyzing facial keypoints & 7 emotion classes...'}
            </p>
          </div>
        )}
      </div>

      {/* Live Camera Precision Calibration Strip (visible in Live Camera mode) */}
      {mode === 'camera' && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-blue-600 shrink-0" aria-hidden="true" />
              <span className="font-display text-xs font-semibold text-slate-900">
                Live Camera Accuracy Controls
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              {neutralBaseline ? (
                <>
                  <span className="font-mono text-teal-700 font-medium">
                    Neutral Baseline Active
                  </span>
                  <button
                    type="button"
                    onClick={onClearBaseline}
                    className="text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900 cursor-pointer"
                  >
                    Reset
                  </button>
                </>
              ) : (
                <span>Calibrate neutral resting face to remove anatomy bias</span>
              )}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* Auto-Track Engine & Interval */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">
                Auto-Track Engine (Rate-Limit Safe)
              </span>
              <div
                role="group"
                aria-label="Auto-track engine and interval"
                className="grid grid-cols-4 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5"
              >
                {(
                  [
                    { id: 'on-device', label: '0-Token' },
                    { id: 'groq-10s', label: '10s' },
                    { id: 'groq-20s', label: '20s' },
                    { id: 'groq-30s', label: '30s' },
                  ] as { id: AutoTrackEngine; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={autoTrackEngine === item.id}
                    onClick={() => onAutoTrackEngineChange(item.id)}
                    className={`rounded-md px-1.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      autoTrackEngine === item.id
                        ? 'bg-white text-slate-950 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Precision Mode */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Inference Precision</span>
              <div
                role="group"
                aria-label="Vision inference precision"
                className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={accuracyMode === 'fast'}
                  onClick={() => onAccuracyModeChange('fast')}
                  className={`rounded-md px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    accuracyMode === 'fast'
                      ? 'bg-white text-slate-950 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Fast Live
                </button>
                <button
                  type="button"
                  aria-pressed={accuracyMode === 'high'}
                  onClick={() => onAccuracyModeChange('high')}
                  className={`rounded-md px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    accuracyMode === 'high'
                      ? 'bg-white text-slate-950 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  High Accuracy
                </button>
              </div>
            </div>

            {/* Temporal Smoothing */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">
                Temporal Smoothing (Anti-Blink)
              </span>
              <div
                role="group"
                aria-label="Temporal smoothing strength"
                className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5"
              >
                {(['off', 'balanced', 'stable'] as SmoothingPreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={smoothingPreset === preset}
                    onClick={() => onSmoothingPresetChange(preset)}
                    className={`rounded-md px-2 py-1.5 text-[11px] font-medium capitalize whitespace-nowrap transition-colors cursor-pointer ${
                      smoothingPreset === preset
                        ? 'bg-white text-slate-950 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Mirror & Resume Controls */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Optical Orientation</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={mirrorCamera}
                  onClick={() => setMirrorCamera((prev) => !prev)}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    mirrorCamera
                      ? 'border-blue-200 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{mirrorCamera ? 'Mirror On' : 'Mirror Off'}</span>
                </button>

                {!cameraActive && cameraSnapshotUrl && (
                  <button
                    type="button"
                    onClick={startCamera}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-white whitespace-nowrap hover:bg-slate-800 cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Resume</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inline Error Banner (if API or file validation fails) */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={onClearError}
            className="text-xs font-medium text-red-700 underline underline-offset-2 hover:text-red-900 shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Multi-Face Group Summary Strip (when >1 faces detected) */}
      {analysis.faces && analysis.faces.length > 1 && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-display font-semibold text-slate-900">
              Multi-Face Group Detection ({analysis.faces.length} Faces)
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              Primary: Face 1 ({dominantMeta.label})
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {analysis.faces.map((face) => {
              const meta = EMOTION_TAXONOMY[face.dominantEmotion];
              return (
                <div
                  key={`face-chip-${face.faceIndex}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: meta.color }}
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[11px] text-slate-500">F{face.faceIndex}</span>
                  <span className="font-semibold text-slate-800">{meta.label}</span>
                  <span className="font-mono text-[11px] text-slate-600">
                    {face.confidence.toFixed(0)}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Batch / Video Emotion Timeline Strip */}
      {mode === 'upload' && batchTimeline.length > 1 && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-display font-semibold text-slate-900">
              Batch / Video Keyframe Timeline ({batchTimeline.length} Frames · 0 Tokens)
            </span>
            <span className="text-[11px] text-slate-500">Click any frame to inspect</span>
          </div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
            {batchTimeline.map((item) => {
              const meta = EMOTION_TAXONOMY[item.analysis.dominantEmotion];
              const isSelected = uploadedFileName === item.label || analysis.id === item.analysis.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTimelineFrame(item)}
                  className={`flex flex-col overflow-hidden rounded-lg border text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-blue-600 ring-1 ring-blue-600 bg-blue-50/40'
                      : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                  }`}
                >
                  <div className="relative aspect-[4/3] w-full bg-slate-900 overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.dataUrl} alt={item.label} className="h-full w-full object-cover" />
                  </div>
                  <div className="px-1.5 py-1">
                    <div className="truncate text-[10px] font-semibold" style={{ color: meta.color }}>
                      {meta.label}
                    </div>
                    <div className="truncate font-mono text-[9px] text-slate-500">{item.label}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Primary Stage Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
        <div className="text-xs text-slate-500">
          {analysis.sourceType === 'benchmark'
            ? 'Benchmark reference annotation · Run live vision to re-infer via computer vision API'
            : analysis.sourceType === 'upload'
            ? `Uploaded image analyzed · ${uploadedFileName ?? 'Custom frame'}`
            : analysis.sourceType === 'camera'
            ? neutralBaseline
              ? 'Live camera inference · Neutral baseline & 4:3 keypoint lock active'
              : 'Live camera inference · 4:3 aligned keypoint tracking active'
            : 'Live computer vision inference complete'}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'upload' && uploadedImageUrl && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Replace Photo</span>
            </button>
          )}

          {hasDisplayedImage && !cameraActive && (
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={onRunLiveVisionOnCurrent}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 shrink-0 ${isAnalyzing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isAnalyzing ? 'Analyzing...' : 'Run Live Vision'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={isAnalyzing || !analysis.faceDetected}
            onClick={onSaveToSession}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {justSaved ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-teal-400" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{justSaved ? 'Saved to Log' : 'Save to Session Log'}</span>
          </button>
        </div>
      </div>

      {/* Benchmark Sample Selector Strip */}
      <div className="pt-1">
        <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
          <span className="font-medium text-slate-700">Benchmark Portrait Dataset</span>
          <span>Select a studio portrait or upload any expression including Neutral</span>
        </div>

        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {samples.map((sample) => {
            const img = SAMPLE_PORTRAIT_IMAGES[sample.id];
            const isSelected = mode === 'samples' && activeSampleId === sample.id;
            const emotionDef = EMOTION_TAXONOMY[sample.targetEmotion];
            return (
              <button
                key={sample.id}
                type="button"
                aria-label={`Inspect ${sample.label} portrait (${sample.subjectCode})`}
                aria-pressed={isSelected}
                onClick={() => {
                  stopCamera();
                  onModeChange('samples');
                  onSelectSample(sample);
                }}
                className={`group flex flex-col overflow-hidden rounded-lg border text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/40 ring-1 ring-blue-600'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                  {img && (
                    <Image
                      src={img}
                      alt={`${sample.label} sample thumbnail`}
                      fill
                      sizes="140px"
                      referrerPolicy="no-referrer"
                      className="object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                  )}
                </div>
                <div className="flex flex-col px-2 py-1.5">
                  <span
                    className={`text-xs font-semibold leading-tight ${
                      isSelected ? 'text-blue-700' : 'text-slate-800'
                    }`}
                  >
                    {emotionDef.label}
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-slate-500">
                    {sample.subjectCode}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
