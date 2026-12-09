'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Camera, Upload } from 'lucide-react';
import {
  applyBaselineCalibration,
  assembleAnalysisResult,
  smoothEmotionAnalysis,
} from '@/lib/emotion-math';
import { analyzeDataUrlOnDevice } from '@/lib/mediapipe-vision';
import { openPrintablePdfReport } from '@/lib/pdf-report';
import {
  AutoTrackEngine,
  DomainKey,
  EmotionAnalysisResult,
  EmotionKey,
  InputSourceMode,
  NeutralBaselineProfile,
  SamplePortraitDefinition,
  SessionRecord,
  SmoothingPreset,
  VisionAccuracyMode,
} from '@/lib/emotion-types';
import { INITIAL_SESSION_RECORDS, SAMPLE_PORTRAITS } from '@/lib/sample-datasets';
import { SAMPLE_PORTRAIT_IMAGES } from './sample-portrait-images';
import TopNav from './TopNav';
import OpticalViewport from './OpticalViewport';
import TelemetryPanel from './TelemetryPanel';
import DomainInsightsSection from './DomainInsightsSection';
import SessionHistorySection from './SessionHistorySection';
import EmotionTaxonomySection from './EmotionTaxonomySection';

const ALLOWED_FILE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
const SESSION_STORAGE_KEY = 'affectscope_session_records_v1';

export interface TimelineFrameItem {
  id: string;
  label: string;
  dataUrl: string;
  analysis: EmotionAnalysisResult;
}

function formatClockTime(date: Date): string {
  return date.toTimeString().slice(0, 8);
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode image payload.'));
      }
    };
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.readAsDataURL(blob);
  });
}

export default function EmotionDetectionWorkspace() {
  const prefersReducedMotion = useReducedMotion();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nextRecordSeq = useRef(106);
  const previousCameraAnalysisRef = useRef<EmotionAnalysisResult | null>(null);

  const [mode, setMode] = useState<InputSourceMode>('samples');
  const [activeSampleId, setActiveSampleId] = useState<string>(SAMPLE_PORTRAITS[0].id);
  const [analysis, setAnalysis] = useState<EmotionAnalysisResult>(SAMPLE_PORTRAITS[0].analysis);
  const [activeDomain, setActiveDomain] = useState<DomainKey>('psychology');
  const [sessionRecords, setSessionRecords] = useState<SessionRecord[]>(INITIAL_SESSION_RECORDS);

  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [uploadedMimeType, setUploadedMimeType] = useState<string>('image/jpeg');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [cameraSnapshotUrl, setCameraSnapshotUrl] = useState<string | null>(null);

  // Live camera accuracy & calibration controls
  const [accuracyMode, setAccuracyMode] = useState<VisionAccuracyMode>('high');
  const [smoothingPreset, setSmoothingPreset] = useState<SmoothingPreset>('balanced');
  const [autoTrackEngine, setAutoTrackEngine] = useState<AutoTrackEngine>('on-device');
  const [neutralBaseline, setNeutralBaseline] = useState<NeutralBaselineProfile | null>(null);
  const [isCalibrating, setIsCalibrating] = useState(false);

  const [batchTimeline, setBatchTimeline] = useState<TimelineFrameItem[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const hasHydratedSessionRef = useRef(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SessionRecord[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSessionRecords(parsed);
        }
      }
    } catch {
      // Ignore malformed localStorage entries
    } finally {
      hasHydratedSessionRef.current = true;
    }
  }, []);

  useEffect(() => {
    if (!hasHydratedSessionRef.current) return;
    try {
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessionRecords));
    } catch {
      // Ignore storage quota errors
    }
  }, [sessionRecords]);

  const runServerVisionAnalysis = useCallback(
    async (params: {
      dataUrl: string;
      mimeType: string;
      sourceLabel: string;
      sourceType: 'live-vision' | 'upload' | 'camera';
      requestedAccuracy?: VisionAccuracyMode;
      isAutoTrack?: boolean;
      calibrateNeutral?: boolean;
    }) => {
      setIsAnalyzing(true);
      if (params.calibrateNeutral) {
        setIsCalibrating(true);
      }
      setErrorMessage(null);
      setJustSaved(false);

      try {
        const effectiveAccuracy: VisionAccuracyMode = params.calibrateNeutral
          ? 'high'
          : params.isAutoTrack && accuracyMode === 'fast'
          ? 'fast'
          : params.requestedAccuracy ?? accuracyMode;

        const response = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: params.dataUrl,
            mimeType: params.mimeType,
            sourceLabel: params.sourceLabel,
            sourceType: params.sourceType,
            accuracyMode: effectiveAccuracy,
          }),
        });

        const payload = (await response.json()) as {
          analysis?: EmotionAnalysisResult;
          error?: string;
        };

        if (!response.ok || !payload.analysis) {
          throw new Error(
            payload.error ||
              'Vision analysis request failed. Please verify the image and try again.'
          );
        }

        let nextAnalysis = payload.analysis;

        // If user calibrated neutral resting face on live camera, store resting bias profile
        if (params.calibrateNeutral) {
          if (!nextAnalysis.faceDetected) {
            throw new Error(
              'No face detected for neutral calibration. Center your face in the frame and try again.'
            );
          }
          const profile: NeutralBaselineProfile = {
            calibratedAt: new Date().toISOString(),
            baselineScores: nextAnalysis.scores,
          };
          setNeutralBaseline(profile);
          const calibratedScores = applyBaselineCalibration(nextAnalysis.scores, profile);
          nextAnalysis = assembleAnalysisResult({
            id: nextAnalysis.id,
            timestamp: nextAnalysis.timestamp,
            sourceLabel: 'Neutral Baseline Calibrated',
            sourceType: 'camera',
            faceDetected: nextAnalysis.faceDetected,
            faceConfidence: nextAnalysis.faceConfidence,
            rawScores: calibratedScores,
            boundingBox: nextAnalysis.boundingBox,
            keypoints: nextAnalysis.keypoints,
            poseNote: nextAnalysis.poseNote,
            actionUnits: nextAnalysis.actionUnits,
            visualSummary:
              'Personal resting neutral baseline locked. Subsequent live camera frames will automatically adjust for resting facial anatomy.',
          });
          previousCameraAnalysisRef.current = nextAnalysis;
          setAnalysis(nextAnalysis);
          return;
        }

        // Apply personal neutral baseline bias subtraction on live camera frames
        if (params.sourceType === 'camera' && nextAnalysis.faceDetected && neutralBaseline) {
          const calibratedScores = applyBaselineCalibration(
            nextAnalysis.scores,
            neutralBaseline
          );
          nextAnalysis = assembleAnalysisResult({
            id: nextAnalysis.id,
            timestamp: nextAnalysis.timestamp,
            sourceLabel: nextAnalysis.sourceLabel,
            sourceType: 'camera',
            faceDetected: nextAnalysis.faceDetected,
            faceConfidence: nextAnalysis.faceConfidence,
            rawScores: calibratedScores,
            boundingBox: nextAnalysis.boundingBox,
            keypoints: nextAnalysis.keypoints,
            poseNote: nextAnalysis.poseNote,
            actionUnits: nextAnalysis.actionUnits,
            visualSummary: nextAnalysis.visualSummary,
          });
        }

        // Apply temporal EMA smoothing across consecutive live camera frames
        if (params.sourceType === 'camera' && params.isAutoTrack) {
          nextAnalysis = smoothEmotionAnalysis(
            previousCameraAnalysisRef.current,
            nextAnalysis,
            smoothingPreset
          );
        }

        if (params.sourceType === 'camera') {
          previousCameraAnalysisRef.current = nextAnalysis.faceDetected ? nextAnalysis : null;
        }

        setAnalysis(nextAnalysis);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Network error while contacting the vision analysis API.';
        setErrorMessage(msg);
      } finally {
        setIsAnalyzing(false);
        setIsCalibrating(false);
      }
    },
    [accuracyMode, neutralBaseline, smoothingPreset]
  );

  const handleSelectSample = (sample: SamplePortraitDefinition) => {
    setActiveSampleId(sample.id);
    setAnalysis(sample.analysis);
    setErrorMessage(null);
    setJustSaved(false);
    previousCameraAnalysisRef.current = null;
  };

  const extractVideoKeyframes = async (file: File): Promise<{ label: string; dataUrl: string }[]> => {
    const objectUrl = URL.createObjectURL(file);
    try {
      const video = document.createElement('video');
      video.src = objectUrl;
      video.muted = true;
      video.playsInline = true;

      await new Promise<void>((resolve, reject) => {
        video.onloadedmetadata = () => resolve();
        video.onerror = () => reject(new Error('Unable to decode video file in this browser.'));
      });

      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 4;
      const frameCount = Math.min(8, Math.max(3, Math.ceil(duration / 3)));
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');

      const frames: { label: string; dataUrl: string }[] = [];
      for (let i = 0; i < frameCount; i++) {
        const targetTime = Math.min(
          Math.max(0.1, duration - 0.1),
          (duration * (i + 0.5)) / frameCount
        );
        video.currentTime = targetTime;
        await new Promise<void>((resolve) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            resolve();
          };
          video.addEventListener('seeked', onSeeked);
        });
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        frames.push({
          label: `${targetTime.toFixed(1)}s`,
          dataUrl: canvas.toDataURL('image/jpeg', 0.85),
        });
      }
      return frames;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const handleUploadFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setErrorMessage(null);
    setBatchTimeline([]);

    const first = files[0];

    // Video upload -> extract keyframes & analyze on-device (0 API tokens)
    if (files.length === 1 && (ALLOWED_VIDEO_TYPES.has(first.type) || /\.(mp4|webm|mov)$/i.test(first.name))) {
      if (first.size > MAX_VIDEO_BYTES) {
        setErrorMessage('Video exceeds the 80 MB limit. Please upload a shorter clip.');
        return;
      }
      setIsAnalyzing(true);
      try {
        setMode('upload');
        const extracted = await extractVideoKeyframes(first);
        const timeline: TimelineFrameItem[] = [];
        for (let i = 0; i < extracted.length; i++) {
          const frame = extracted[i];
          const res = await analyzeDataUrlOnDevice({
            dataUrl: frame.dataUrl,
            sourceLabel: `${first.name} (${frame.label})`,
            sourceType: 'upload',
          });
          timeline.push({
            id: `vid-${i}-${Date.now()}`,
            label: frame.label,
            dataUrl: frame.dataUrl,
            analysis: res,
          });
        }
        setBatchTimeline(timeline);
        if (timeline.length > 0) {
          setUploadedImageUrl(timeline[0].dataUrl);
          setUploadedMimeType('image/jpeg');
          setUploadedFileName(`${first.name} (${timeline[0].label})`);
          setAnalysis(timeline[0].analysis);
        }
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to process video file.');
      } finally {
        setIsAnalyzing(false);
      }
      return;
    }

    // Batch image upload (>1 images) -> analyze all on-device (0 API tokens)
    if (files.length > 1) {
      const validImages = files.filter((f) => ALLOWED_FILE_TYPES.has(f.type) && f.size <= MAX_UPLOAD_BYTES);
      if (validImages.length === 0) {
        setErrorMessage('No valid JPEG, PNG, or WebP images found under 10 MB.');
        return;
      }
      setIsAnalyzing(true);
      try {
        setMode('upload');
        const timeline: TimelineFrameItem[] = [];
        for (let i = 0; i < validImages.length; i++) {
          const file = validImages[i];
          const dataUrl = await blobToDataUrl(file);
          const res = await analyzeDataUrlOnDevice({
            dataUrl,
            sourceLabel: file.name,
            sourceType: 'upload',
          });
          timeline.push({
            id: `batch-${i}-${Date.now()}`,
            label: file.name.slice(0, 18),
            dataUrl,
            analysis: res,
          });
        }
        setBatchTimeline(timeline);
        setUploadedImageUrl(timeline[0].dataUrl);
        setUploadedMimeType('image/jpeg');
        setUploadedFileName(timeline[0].label);
        setAnalysis(timeline[0].analysis);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to process batch images.');
      } finally {
        setIsAnalyzing(false);
      }
      return;
    }

    // Single image upload -> run MediaPipe multi-face check + Groq Vision deep FACS
    if (!ALLOWED_FILE_TYPES.has(first.type)) {
      setErrorMessage('Unsupported file type. Choose JPEG, PNG, WebP, or MP4/WebM video.');
      return;
    }

    if (first.size > MAX_UPLOAD_BYTES) {
      setErrorMessage('File exceeds the 10 MB upload limit. Please select a smaller image.');
      return;
    }

    try {
      const dataUrl = await blobToDataUrl(first);
      setMode('upload');
      setUploadedImageUrl(dataUrl);
      setUploadedMimeType(first.type);
      setUploadedFileName(first.name);
      previousCameraAnalysisRef.current = null;

      // Detect multiple faces locally in parallel (0 tokens) so group overlays appear
      const localCheckPromise = analyzeDataUrlOnDevice({
        dataUrl,
        sourceLabel: first.name,
        sourceType: 'upload',
      }).catch(() => null);

      await runServerVisionAnalysis({
        dataUrl,
        mimeType: first.type,
        sourceLabel: first.name,
        sourceType: 'upload',
        requestedAccuracy: 'high',
      });

      const localCheck = await localCheckPromise;
      if (localCheck?.faces && localCheck.faces.length > 1) {
        setAnalysis((prev) => ({
          ...prev,
          faces: localCheck.faces,
          visualSummary: `${prev.visualSummary} (${localCheck.faces?.length} faces detected in frame.)`,
        }));
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to read selected file.');
    }
  };

  const handleRunLiveVisionOnCurrent = async () => {
    setErrorMessage(null);
    if (mode === 'upload' && uploadedImageUrl) {
      await runServerVisionAnalysis({
        dataUrl: uploadedImageUrl,
        mimeType: uploadedMimeType,
        sourceLabel: uploadedFileName ?? 'Uploaded Portrait',
        sourceType: 'upload',
        requestedAccuracy: 'high',
      });
      return;
    }

    if (mode === 'camera' && cameraSnapshotUrl) {
      await runServerVisionAnalysis({
        dataUrl: cameraSnapshotUrl,
        mimeType: 'image/jpeg',
        sourceLabel: 'Live Camera Frame',
        sourceType: 'camera',
        requestedAccuracy: accuracyMode,
      });
      return;
    }

    const activeSample =
      SAMPLE_PORTRAITS.find((s) => s.id === activeSampleId) ?? SAMPLE_PORTRAITS[0];
    const staticAsset = SAMPLE_PORTRAIT_IMAGES[activeSample.id];
    if (!staticAsset) {
      setErrorMessage('Unable to locate source portrait asset for live vision inference.');
      return;
    }

    try {
      setIsAnalyzing(true);
      const assetRes = await fetch(staticAsset.src);
      if (!assetRes.ok) {
        throw new Error('Could not read benchmark portrait bytes.');
      }
      const blob = await assetRes.blob();
      const dataUrl = await blobToDataUrl(blob);
      await runServerVisionAnalysis({
        dataUrl,
        mimeType: blob.type || 'image/jpeg',
        sourceLabel: `${activeSample.subjectCode} · Live Vision`,
        sourceType: 'live-vision',
        requestedAccuracy: 'high',
      });
    } catch (err) {
      setIsAnalyzing(false);
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to prepare image for live vision analysis.'
      );
    }
  };

  const handleAnalyzeCameraFrame = useCallback(
    async (
      dataUrl: string,
      options?: { isAutoTrack?: boolean; calibrateNeutral?: boolean; useOnDevice?: boolean }
    ) => {
      if (!options?.isAutoTrack) {
        setCameraSnapshotUrl(dataUrl);
      }

      if (options?.useOnDevice && !options?.calibrateNeutral) {
        try {
          let nextAnalysis = await analyzeDataUrlOnDevice({
            dataUrl,
            sourceLabel: `On-Device · ${formatClockTime(new Date())}`,
            sourceType: 'camera',
          });

          if (nextAnalysis.faceDetected && neutralBaseline) {
            const calibratedScores = applyBaselineCalibration(nextAnalysis.scores, neutralBaseline);
            nextAnalysis = assembleAnalysisResult({
              id: nextAnalysis.id,
              timestamp: nextAnalysis.timestamp,
              sourceLabel: nextAnalysis.sourceLabel,
              sourceType: 'camera',
              faceDetected: nextAnalysis.faceDetected,
              faceConfidence: nextAnalysis.faceConfidence,
              rawScores: calibratedScores,
              boundingBox: nextAnalysis.boundingBox,
              keypoints: nextAnalysis.keypoints,
              poseNote: nextAnalysis.poseNote,
              actionUnits: nextAnalysis.actionUnits,
              visualSummary: nextAnalysis.visualSummary,
              faces: nextAnalysis.faces,
            });
          }

          if (options.isAutoTrack) {
            nextAnalysis = smoothEmotionAnalysis(
              previousCameraAnalysisRef.current,
              nextAnalysis,
              smoothingPreset
            );
          }

          previousCameraAnalysisRef.current = nextAnalysis.faceDetected ? nextAnalysis : null;
          setAnalysis(nextAnalysis);
          setErrorMessage(null);
        } catch (err) {
          setErrorMessage(
            err instanceof Error ? err.message : 'On-device MediaPipe tracking failed.'
          );
        }
        return;
      }

      await runServerVisionAnalysis({
        dataUrl,
        mimeType: 'image/jpeg',
        sourceLabel: options?.calibrateNeutral
          ? 'Neutral Calibration'
          : `Webcam · ${formatClockTime(new Date())}`,
        sourceType: 'camera',
        isAutoTrack: options?.isAutoTrack,
        calibrateNeutral: options?.calibrateNeutral,
      });
    },
    [neutralBaseline, runServerVisionAnalysis, smoothingPreset]
  );

  const handleSaveToSession = () => {
    const seq = nextRecordSeq.current++;
    const newRecord: SessionRecord = {
      id: `REC-${seq}`,
      recordedAt: formatClockTime(new Date()),
      frameLabel: analysis.sourceLabel,
      sourceType: analysis.sourceType,
      dominantEmotion: analysis.dominantEmotion,
      confidence: analysis.scores[analysis.dominantEmotion],
      valence: analysis.valence,
      arousal: analysis.arousal,
      scores: analysis.scores,
      sampleId: mode === 'samples' ? activeSampleId : undefined,
      analysis: {
        ...analysis,
        id: `${analysis.id}-log-${seq}`,
      },
    };

    setSessionRecords((prev) => [newRecord, ...prev]);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1800);
  };

  const handleInspectSessionRecord = (record: SessionRecord) => {
    setAnalysis(record.analysis);
    setErrorMessage(null);
    setJustSaved(false);
    if (record.sampleId) {
      setMode('samples');
      setActiveSampleId(record.sampleId);
    }
    document.getElementById('analyzer')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleDeleteSessionRecord = (id: string) => {
    setSessionRecords((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSelectEmotionReference = (emotion: EmotionKey) => {
    if (emotion === 'neutral') {
      const neutralSeed =
        sessionRecords.find((r) => r.dominantEmotion === 'neutral') ?? INITIAL_SESSION_RECORDS[0];
      if (neutralSeed) {
        setMode('samples');
        setActiveSampleId('sample-happy');
        setAnalysis(neutralSeed.analysis);
      }
    } else {
      const matchingSample = SAMPLE_PORTRAITS.find((s) => s.targetEmotion === emotion);
      if (matchingSample) {
        setMode('samples');
        setActiveSampleId(matchingSample.id);
        setAnalysis(matchingSample.analysis);
      }
    }
    setErrorMessage(null);
    document.getElementById('analyzer')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleOpenUploadPicker = () => {
    setMode('upload');
    document.getElementById('analyzer')?.scrollIntoView({ behavior: 'smooth' });
    window.setTimeout(() => {
      fileInputRef.current?.click();
    }, 120);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-slate-900">
      <TopNav onOpenUpload={handleOpenUploadPicker} />

      <main className="flex-1">
        {/* Compact Hero + Immediate Computer Vision Workbench */}
        <section id="analyzer" aria-labelledby="hero-heading" className="py-8 sm:py-10">
          <div className="mx-auto max-w-[1360px] px-5 sm:px-8">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col gap-5 border-b border-slate-200 pb-6 lg:flex-row lg:items-end lg:justify-between"
            >
              <div className="max-w-3xl">
                <p className="text-xs font-medium text-blue-700">
                  Computer Vision · 7-Class Facial Expression Analysis
                </p>
                <h1
                  id="hero-heading"
                  className="mt-1.5 font-display text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl text-balance"
                >
                  Facial Emotion Detection System
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
                  Detect neutral, angry, disgust, fear, happy, sad, and surprise expressions with Facial Action Coding System biomarkers—built for applied research in psychology, security, and human-computer interaction.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handleOpenUploadPicker}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-blue-700 cursor-pointer"
                >
                  <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Analyze Uploaded Photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('camera')}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 cursor-pointer"
                >
                  <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Open Live Camera</span>
                </button>
              </div>
            </motion.div>

            {/* Primary Asymmetric Split Console */}
            <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <OpticalViewport
                  mode={mode}
                  onModeChange={(nextMode) => {
                    setMode(nextMode);
                    setErrorMessage(null);
                    if (nextMode !== 'camera') {
                      previousCameraAnalysisRef.current = null;
                    }
                  }}
                  samples={SAMPLE_PORTRAITS}
                  activeSampleId={activeSampleId}
                  onSelectSample={handleSelectSample}
                  uploadedImageUrl={uploadedImageUrl}
                  uploadedFileName={uploadedFileName}
                  cameraSnapshotUrl={cameraSnapshotUrl}
                  analysis={analysis}
                  isAnalyzing={isAnalyzing}
                  errorMessage={errorMessage}
                  onClearError={() => setErrorMessage(null)}
                  onUploadFiles={handleUploadFiles}
                  batchTimeline={batchTimeline}
                  onSelectTimelineFrame={(item) => {
                    setUploadedImageUrl(item.dataUrl);
                    setUploadedFileName(item.label);
                    setAnalysis(item.analysis);
                  }}
                  onRunLiveVisionOnCurrent={handleRunLiveVisionOnCurrent}
                  onAnalyzeCameraFrame={handleAnalyzeCameraFrame}
                  onSaveToSession={handleSaveToSession}
                  justSaved={justSaved}
                  fileInputRef={fileInputRef}
                  accuracyMode={accuracyMode}
                  onAccuracyModeChange={setAccuracyMode}
                  smoothingPreset={smoothingPreset}
                  onSmoothingPresetChange={setSmoothingPreset}
                  autoTrackEngine={autoTrackEngine}
                  onAutoTrackEngineChange={setAutoTrackEngine}
                  neutralBaseline={neutralBaseline}
                  onClearBaseline={() => {
                    setNeutralBaseline(null);
                    previousCameraAnalysisRef.current = null;
                  }}
                  isCalibrating={isCalibrating}
                />
              </div>

              <div className="lg:col-span-5">
                <TelemetryPanel
                  analysis={analysis}
                  sessionRecords={sessionRecords}
                  baselineCalibrated={Boolean(neutralBaseline)}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Real-World Application Insights: Psychology, Security, HCI */}
        <DomainInsightsSection
          activeDomain={activeDomain}
          onDomainChange={setActiveDomain}
          analysis={analysis}
        />

        {/* Temporal Session History & Trajectory */}
        <SessionHistorySection
          records={sessionRecords}
          activeAnalysisId={analysis.id}
          onInspectRecord={handleInspectSessionRecord}
          onDeleteRecord={handleDeleteSessionRecord}
          onClearAll={() => setSessionRecords([])}
          onExportPdf={() => {
            const activeImage =
              mode === 'upload'
                ? uploadedImageUrl
                : mode === 'camera'
                ? cameraSnapshotUrl
                : SAMPLE_PORTRAIT_IMAGES[activeSampleId]?.src ?? null;
            openPrintablePdfReport({
              analysis,
              imageUrl: activeImage,
              records: sessionRecords,
            });
          }}
        />

        {/* 7-Emotion FACS Taxonomy */}
        <EmotionTaxonomySection
          activeEmotion={analysis.dominantEmotion}
          onSelectEmotionReference={handleSelectEmotionReference}
        />
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-slate-200 bg-[#F8FAFC] py-8">
        <div className="mx-auto flex max-w-[1360px] flex-col items-start justify-between gap-4 px-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-8">
          <p>
            AffectScope · Facial Emotion Detection System covering Neutral, Angry, Disgust, Fear, Happy, Sad, and Surprise.
          </p>
          <div className="flex items-center gap-5">
            <a href="#analyzer" className="hover:text-slate-800 transition-colors">
              Analyzer
            </a>
            <a href="#insights" className="hover:text-slate-800 transition-colors">
              Domain Insights
            </a>
            <a href="#history" className="hover:text-slate-800 transition-colors">
              Session Log
            </a>
            <a href="#taxonomy" className="hover:text-slate-800 transition-colors">
              Emotion Taxonomy
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
