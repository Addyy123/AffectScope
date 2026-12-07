'use client';

import { useState } from 'react';
import { EMOTION_TAXONOMY, rankEmotions } from '@/lib/emotion-math';
import {
  EMOTION_KEYS,
  EmotionAnalysisResult,
  SessionRecord,
} from '@/lib/emotion-types';
import { CircumplexPlot, EmotionRadarChart } from './EmotionVisualizations';

interface TelemetryPanelProps {
  analysis: EmotionAnalysisResult;
  sessionRecords: SessionRecord[];
  baselineCalibrated?: boolean;
}

export default function TelemetryPanel({
  analysis,
  sessionRecords,
  baselineCalibrated = false,
}: TelemetryPanelProps) {
  const [sortMode, setSortMode] = useState<'ranked' | 'canonical'>('ranked');
  const [chartTab, setChartTab] = useState<'radar' | 'circumplex'>('radar');

  const dominantMeta = EMOTION_TAXONOMY[analysis.dominantEmotion];
  const secondaryMeta = EMOTION_TAXONOMY[analysis.secondaryEmotion];

  const orderedScores =
    sortMode === 'ranked'
      ? rankEmotions(analysis.scores)
      : EMOTION_KEYS.map((key) => ({ key, score: analysis.scores[key] }));

  return (
    <div className="flex flex-col gap-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      {/* Primary Classification Readout */}
      <div className="border-b border-slate-200 pb-4">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Dominant Classification</p>
            <h2
              data-testid="dominant-emotion-heading"
              className="mt-0.5 font-display text-2xl font-bold tracking-tight text-slate-950"
            >
              {analysis.faceDetected ? dominantMeta.label : 'No Face Detected'}
            </h2>
          </div>

          <div className="text-right">
            <p className="text-xs font-medium text-slate-500">Confidence</p>
            <p className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-slate-950">
              {analysis.faceDetected
                ? `${analysis.scores[analysis.dominantEmotion].toFixed(1)}%`
                : '0.0%'}
            </p>
          </div>
        </div>

        {/* Clean unboxed inline telemetry metadata */}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 font-mono tabular-nums">
          <span>
            Valence {analysis.valence >= 0 ? `+${analysis.valence.toFixed(2)}` : analysis.valence.toFixed(2)}
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span>Arousal {analysis.arousal.toFixed(2)}</span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span>
            Secondary {secondaryMeta.label} {analysis.scores[analysis.secondaryEmotion].toFixed(1)}%
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span>Face Det {analysis.faceConfidence.toFixed(1)}%</span>
          {analysis.poseNote && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>Pose {analysis.poseNote}</span>
            </>
          )}
          {baselineCalibrated && analysis.sourceType === 'camera' && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="text-teal-700 font-medium">Neutral Calibrated</span>
            </>
          )}
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          {analysis.visualSummary}
        </p>
      </div>

      {/* 7-Class Probability Distribution */}
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            7-Emotion Probability Distribution
          </h3>
          <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setSortMode('ranked')}
              className={`rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                sortMode === 'ranked'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Ranked
            </button>
            <button
              type="button"
              onClick={() => setSortMode('canonical')}
              className={`rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                sortMode === 'canonical'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Canonical
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          {orderedScores.map(({ key, score }) => {
            const meta = EMOTION_TAXONOMY[key];
            const isTop = key === analysis.dominantEmotion && analysis.faceDetected;
            return (
              <div key={key} className="grid grid-cols-[74px_1fr_50px] items-center gap-3">
                <span
                  className={`text-xs ${
                    isTop ? 'font-semibold text-slate-950' : 'font-medium text-slate-600'
                  }`}
                >
                  {meta.label}
                </span>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${meta.barClass}`}
                    style={{ width: `${Math.max(score > 0 ? 1.5 : 0, score)}%` }}
                  />
                </div>
                <span
                  className={`text-right font-mono text-xs tabular-nums ${
                    isTop ? 'font-semibold text-slate-950' : 'text-slate-500'
                  }`}
                >
                  {score.toFixed(1)}%
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Scientific Geometry Chart Switcher */}
      <div className="border-t border-slate-200 pt-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Affective Geometry
          </h3>
          <div
            role="tablist"
            aria-label="Affective visualization mode"
            className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={chartTab === 'radar'}
              onClick={() => setChartTab('radar')}
              className={`rounded px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                chartTab === 'radar'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Radar Profile
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={chartTab === 'circumplex'}
              onClick={() => setChartTab('circumplex')}
              className={`rounded px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                chartTab === 'circumplex'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Circumplex Map
            </button>
          </div>
        </div>

        {chartTab === 'radar' ? (
          <EmotionRadarChart
            scores={analysis.scores}
            dominantEmotion={analysis.dominantEmotion}
          />
        ) : (
          <CircumplexPlot
            valence={analysis.valence}
            arousal={analysis.arousal}
            dominantEmotion={analysis.dominantEmotion}
            history={sessionRecords}
          />
        )}
      </div>

      {/* FACS Action Units */}
      <div className="border-t border-slate-200 pt-4">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Detected Facial Action Units (FACS)
          </h3>
          <span className="font-mono text-[11px] text-slate-500">
            {analysis.actionUnits.length} active
          </span>
        </div>

        {analysis.actionUnits.length === 0 ? (
          <p className="text-xs text-slate-500">
            No activated muscular units recorded for this frame.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {analysis.actionUnits.map((unit) => (
              <div key={`${unit.code}-${unit.name}`} className="py-2 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900">
                    <span className="font-mono text-blue-700">{unit.code}</span>{' '}
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>{' '}
                    {unit.name}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                    Intensity {unit.intensity} · {unit.region}
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  {unit.observation}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
