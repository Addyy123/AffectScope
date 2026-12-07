'use client';

import { useCallback, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Camera, Upload } from 'lucide-react';
import {
  applyBaselineCalibration,
  assembleAnalysisResult,
  smoothEmotionAnalysis,
} from '@/lib/emotion-math';
import {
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
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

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
  const [neutralBaseline, setNeutralBaseline] = useState<NeutralBaselineProfile | null>(null);
  const [isCalibrating, setIsCalibrating] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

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

  const handleUploadFile = async (file: File) => {
    setErrorMessage(null);

    if (!ALLOWED_FILE_TYPES.has(file.type)) {
      setErrorMessage('Unsupported file type. Please choose a JPEG, PNG, or WebP portrait image.');
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorMessage('File exceeds the 10 MB upload limit. Please select a smaller image.');
      return;
    }

    try {
      const dataUrl = await blobToDataUrl(file);
      setMode('upload');
      setUploadedImageUrl(dataUrl);
      setUploadedMimeType(file.type);
      setUploadedFileName(file.name);
      previousCameraAnalysisRef.current = null;

      await runServerVisionAnalysis({
        dataUrl,
        mimeType: file.type,
        sourceLabel: file.name,
        sourceType: 'upload',
        requestedAccuracy: 'high',
      });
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
      options?: { isAutoTrack?: boolean; calibrateNeutral?: boolean }
    ) => {
      if (!options?.isAutoTrack) {
        setCameraSnapshotUrl(dataUrl);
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
    [runServerVisionAnalysis]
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
                  onUploadFile={handleUploadFile}
                  onRunLiveVisionOnCurrent={handleRunLiveVisionOnCurrent}
                  onAnalyzeCameraFrame={handleAnalyzeCameraFrame}
                  onSaveToSession={handleSaveToSession}
                  justSaved={justSaved}
                  fileInputRef={fileInputRef}
                  accuracyMode={accuracyMode}
                  onAccuracyModeChange={setAccuracyMode}
                  smoothingPreset={smoothingPreset}
                  onSmoothingPresetChange={setSmoothingPreset}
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
