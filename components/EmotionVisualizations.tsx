'use client';

import { useState } from 'react';
import { EMOTION_TAXONOMY } from '@/lib/emotion-math';
import { EMOTION_KEYS, EmotionKey, EmotionScores, SessionRecord } from '@/lib/emotion-types';

interface EmotionRadarChartProps {
  scores: EmotionScores;
  dominantEmotion: EmotionKey;
}

export function EmotionRadarChart({ scores, dominantEmotion }: EmotionRadarChartProps) {
  const [hoveredKey, setHoveredKey] = useState<EmotionKey | null>(null);
  const cx = 160;
  const cy = 132;
  const maxRadius = 86;
  const levels = [25, 50, 75, 100];

  const getPoint = (index: number, valuePercent: number) => {
    const angle = (Math.PI * 2 * index) / EMOTION_KEYS.length - Math.PI / 2;
    // Slight floor of 6% visual radius only when value > 0 so subtle secondary cues remain visible on polygon
    const normalizedRadius = (Math.max(0, Math.min(100, valuePercent)) / 100) * maxRadius;
    return {
      x: cx + Math.cos(angle) * normalizedRadius,
      y: cy + Math.sin(angle) * normalizedRadius,
    };
  };

  const polygonPoints = EMOTION_KEYS.map((key, idx) => {
    const pt = getPoint(idx, scores[key]);
    return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
  }).join(' ');

  const activeColor = EMOTION_TAXONOMY[dominantEmotion].color;
  const activeHoverKey = hoveredKey ?? dominantEmotion;

  return (
    <div className="flex flex-col items-center">
      <div className="flex w-full items-center justify-between text-xs text-slate-500 mb-1">
        <span>7-Class Radial Profile</span>
        <span className="font-mono tabular-nums text-slate-700 font-medium">
          {EMOTION_TAXONOMY[activeHoverKey].label}: {scores[activeHoverKey].toFixed(1)}%
        </span>
      </div>

      <svg
        viewBox="0 0 320 264"
        className="h-[228px] w-full max-w-[320px] select-none"
        role="img"
        aria-label={`Seven-emotion radar profile. Dominant emotion: ${EMOTION_TAXONOMY[dominantEmotion].label} at ${scores[dominantEmotion].toFixed(1)} percent.`}
      >
        {/* Concentric grid polygons */}
        {levels.map((lvl) => {
          const ringPoints = EMOTION_KEYS.map((_, idx) => {
            const pt = getPoint(idx, lvl);
            return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
          }).join(' ');
          return (
            <polygon
              key={lvl}
              points={ringPoints}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth={lvl === 100 ? 1.2 : 0.9}
              strokeDasharray={lvl === 100 ? undefined : '2 2'}
            />
          );
        })}

        {/* Radial axes */}
        {EMOTION_KEYS.map((key, idx) => {
          const outer = getPoint(idx, 100);
          return (
            <line
              key={key}
              x1={cx}
              y1={cy}
              x2={outer.x}
              y2={outer.y}
              stroke="#CBD5E1"
              strokeWidth={0.9}
            />
          );
        })}

        {/* Scale ring markers positioned cleanly along a clear diagonal */}
        {[50, 100].map((lvl) => {
          const angle = Math.PI / 6; // 30 deg right-down clear channel
          const r = (lvl / 100) * maxRadius;
          return (
            <text
              key={lvl}
              x={cx + Math.cos(angle) * r - 10}
              y={cy + Math.sin(angle) * r - 4}
              className="fill-slate-400 font-mono text-[8.5px]"
            >
              {lvl}%
            </text>
          );
        })}

        {/* Data polygon */}
        <polygon
          points={polygonPoints}
          fill={activeColor}
          fillOpacity={0.18}
          stroke={activeColor}
          strokeWidth={2}
          strokeLinejoin="round"
        />

        {/* Vertex dots and labels */}
        {EMOTION_KEYS.map((key, idx) => {
          const pt = getPoint(idx, scores[key]);
          const labelPt = getPoint(idx, 124);
          const isDominant = key === dominantEmotion;
          const isHovered = key === hoveredKey;
          return (
            <g
              key={key}
              onMouseEnter={() => setHoveredKey(key)}
              onMouseLeave={() => setHoveredKey(null)}
              className="cursor-pointer"
            >
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isDominant || isHovered ? 4.5 : 3}
                fill={isDominant || isHovered ? EMOTION_TAXONOMY[key].color : '#FFFFFF'}
                stroke={EMOTION_TAXONOMY[key].color}
                strokeWidth={2}
              />
              <text
                x={labelPt.x}
                y={labelPt.y}
                textAnchor="middle"
                dominantBaseline="middle"
                className={`text-[10.5px] font-medium transition-colors ${
                  isDominant || isHovered ? 'fill-slate-900 font-semibold' : 'fill-slate-500'
                }`}
              >
                {EMOTION_TAXONOMY[key].label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

interface CircumplexPlotProps {
  valence: number;
  arousal: number;
  dominantEmotion: EmotionKey;
  history: SessionRecord[];
}

export function CircumplexPlot({
  valence,
  arousal,
  dominantEmotion,
  history,
}: CircumplexPlotProps) {
  const width = 320;
  const height = 240;
  const padL = 36;
  const padR = 18;
  const padT = 20;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const mapX = (v: number) => padL + ((v + 1) / 2) * plotW;
  const mapY = (a: number) => padT + (1 - a) * plotH;

  const currentX = mapX(valence);
  const currentY = mapY(arousal);
  const color = EMOTION_TAXONOMY[dominantEmotion].color;

  return (
    <div className="flex flex-col items-center">
      <div className="flex w-full items-center justify-between text-xs text-slate-500 mb-1">
        <span>Russell Circumplex (Valence × Arousal)</span>
        <span className="font-mono tabular-nums text-slate-700 font-medium">
          V {valence >= 0 ? `+${valence.toFixed(2)}` : valence.toFixed(2)} · A {arousal.toFixed(2)}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[228px] w-full max-w-[320px] select-none"
        role="img"
        aria-label={`Valence-arousal circumplex plot showing valence ${valence.toFixed(2)} and arousal ${arousal.toFixed(2)}.`}
      >
        {/* Plot area background */}
        <rect
          x={padL}
          y={padT}
          width={plotW}
          height={plotH}
          fill="#F8FAFC"
          stroke="#CBD5E1"
          strokeWidth={1}
          rx={4}
        />

        {/* Quadrant dividers */}
        <line
          x1={mapX(0)}
          y1={padT}
          x2={mapX(0)}
          y2={padT + plotH}
          stroke="#CBD5E1"
          strokeDasharray="3 3"
        />
        <line
          x1={padL}
          y1={mapY(0.5)}
          x2={padL + plotW}
          y2={mapY(0.5)}
          stroke="#CBD5E1"
          strokeDasharray="3 3"
        />

        {/* Quadrant labels */}
        <text x={padL + 6} y={padT + 14} className="fill-slate-400 text-[9px] font-medium">
          Tense / Distressed
        </text>
        <text
          x={padL + plotW - 6}
          y={padT + 14}
          textAnchor="end"
          className="fill-slate-400 text-[9px] font-medium"
        >
          Alert / Joyful
        </text>
        <text x={padL + 6} y={padT + plotH - 8} className="fill-slate-400 text-[9px] font-medium">
          Low / Subdued
        </text>
        <text
          x={padL + plotW - 6}
          y={padT + plotH - 8}
          textAnchor="end"
          className="fill-slate-400 text-[9px] font-medium"
        >
          Calm / Serene
        </text>

        {/* Session history dots */}
        {history.slice(0, 12).map((rec) => (
          <circle
            key={rec.id}
            cx={mapX(rec.valence)}
            cy={mapY(rec.arousal)}
            r={3.2}
            fill={EMOTION_TAXONOMY[rec.dominantEmotion].color}
            fillOpacity={0.35}
          />
        ))}

        {/* Active subject crosshair and dot */}
        <line
          x1={currentX}
          y1={padT}
          x2={currentX}
          y2={padT + plotH}
          stroke={color}
          strokeOpacity={0.3}
          strokeWidth={1}
        />
        <line
          x1={padL}
          y1={currentY}
          x2={padL + plotW}
          y2={currentY}
          stroke={color}
          strokeOpacity={0.3}
          strokeWidth={1}
        />
        <circle cx={currentX} cy={currentY} r={8} fill={color} fillOpacity={0.18} />
        <circle cx={currentX} cy={currentY} r={4.5} fill={color} stroke="#FFFFFF" strokeWidth={1.5} />

        {/* Axis labels */}
        <text
          x={padL + plotW / 2}
          y={height - 6}
          textAnchor="middle"
          className="fill-slate-500 font-mono text-[9.5px]"
        >
          Valence (-1.00 Negative → +1.00 Positive)
        </text>
        <text
          x={11}
          y={padT + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 11 ${padT + plotH / 2})`}
          className="fill-slate-500 font-mono text-[9.5px]"
        >
          Arousal (0 → 1)
        </text>
      </svg>
    </div>
  );
}

interface SessionTimelineChartProps {
  records: SessionRecord[];
  activeRecordId?: string;
  onSelectRecord: (record: SessionRecord) => void;
}

export function SessionTimelineChart({
  records,
  activeRecordId,
  onSelectRecord,
}: SessionTimelineChartProps) {
  if (records.length === 0) {
    return (
      <div className="flex h-[170px] items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-500">
        No recorded frames match this filter. Save an analyzed frame to plot its trajectory.
      </div>
    );
  }

  const ordered = [...records].reverse(); // chronological left-to-right
  const width = 760;
  const height = 176;
  const padL = 42;
  const padR = 24;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const getX = (idx: number) => {
    if (ordered.length === 1) return padL + plotW / 2;
    return padL + (idx / (ordered.length - 1)) * plotW;
  };
  const mapValenceY = (v: number) => padT + ((1 - v) / 2) * plotH;
  const mapArousalY = (a: number) => padT + (1 - a) * plotH;

  const valencePath = ordered
    .map((rec, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${mapValenceY(rec.valence).toFixed(1)}`)
    .join(' ');

  const arousalPath = ordered
    .map((rec, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${mapArousalY(rec.arousal).toFixed(1)}`)
    .join(' ');

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[176px] w-full min-w-[520px] select-none"
        role="img"
        aria-label="Session valence and arousal trajectory across recorded frames"
      >
        {/* Horizontal gridlines */}
        {[0, 0.5, 1].map((t) => {
          const y = padT + t * plotH;
          return (
            <line
              key={t}
              x1={padL}
              y1={y}
              x2={padL + plotW}
              y2={y}
              stroke="#E2E8F0"
              strokeDasharray={t === 0.5 ? '3 3' : undefined}
            />
          );
        })}

        {/* Y axis labels */}
        <text x={padL - 6} y={padT + 4} textAnchor="end" className="fill-slate-400 font-mono text-[9.5px]">
          +1.0
        </text>
        <text x={padL - 6} y={padT + plotH / 2 + 3} textAnchor="end" className="fill-slate-400 font-mono text-[9.5px]">
          0.0
        </text>
        <text x={padL - 6} y={padT + plotH + 3} textAnchor="end" className="fill-slate-400 font-mono text-[9.5px]">
          -1.0
        </text>

        {/* Arousal dashed curve */}
        {ordered.length > 1 && (
          <path
            d={arousalPath}
            fill="none"
            stroke="#94A3B8"
            strokeWidth={1.6}
            strokeDasharray="4 3"
          />
        )}

        {/* Valence solid curve */}
        {ordered.length > 1 && (
          <path
            d={valencePath}
            fill="none"
            stroke="#2563EB"
            strokeWidth={2.2}
            strokeLinejoin="round"
          />
        )}

        {/* Interactive frame nodes */}
        {ordered.map((rec, idx) => {
          const x = getX(idx);
          const yV = mapValenceY(rec.valence);
          const color = EMOTION_TAXONOMY[rec.dominantEmotion].color;
          const isSelected = rec.id === activeRecordId;
          return (
            <g
              key={rec.id}
              onClick={() => onSelectRecord(rec)}
              className="cursor-pointer"
            >
              <circle
                cx={x}
                cy={yV}
                r={isSelected ? 6.5 : 4.5}
                fill={color}
                stroke="#FFFFFF"
                strokeWidth={2}
              />
              <text
                x={x}
                y={height - 8}
                textAnchor="middle"
                className="fill-slate-500 font-mono text-[9px]"
              >
                {rec.id}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
