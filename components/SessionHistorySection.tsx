'use client';

import { useState } from 'react';
import { Download, Eye, FileText, Trash2 } from 'lucide-react';
import { EMOTION_TAXONOMY, exportSessionRecordsToCsv } from '@/lib/emotion-math';
import { EMOTION_KEYS, EmotionKey, SessionRecord } from '@/lib/emotion-types';
import { SessionTimelineChart } from './EmotionVisualizations';

interface SessionHistorySectionProps {
  records: SessionRecord[];
  activeAnalysisId: string;
  onInspectRecord: (record: SessionRecord) => void;
  onDeleteRecord: (id: string) => void;
  onClearAll: () => void;
  onExportPdf: () => void;
}

export default function SessionHistorySection({
  records,
  activeAnalysisId,
  onInspectRecord,
  onDeleteRecord,
  onClearAll,
  onExportPdf,
}: SessionHistorySectionProps) {
  const [filterEmotion, setFilterEmotion] = useState<'all' | EmotionKey>('all');

  const filteredRecords =
    filterEmotion === 'all'
      ? records
      : records.filter((rec) => rec.dominantEmotion === filterEmotion);

  const activeRecordId = records.find((r) => r.analysis.id === activeAnalysisId)?.id;

  const triggerDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const csv = exportSessionRecordsToCsv(filteredRecords);
    triggerDownload(csv, 'affectscope-session-log.csv', 'text/csv;charset=utf-8;');
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(filteredRecords, null, 2);
    triggerDownload(payload, 'affectscope-session-log.json', 'application/json');
  };

  return (
    <section
      id="history"
      aria-labelledby="history-heading"
      className="border-t border-slate-200 bg-[#F8FAFC] py-14 sm:py-16"
    >
      <div className="mx-auto max-w-[1360px] px-5 sm:px-8">
        {/* Section Header */}
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium text-blue-700">Temporal Affect Tracking</p>
            <h2
              id="history-heading"
              className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl"
            >
              Session log & valence trajectory
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Compare facial classifications over time, reload any logged frame into the optical viewport, or export structured telemetry.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={filteredRecords.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              disabled={filteredRecords.length === 0}
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={onExportPdf}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-medium text-blue-700 whitespace-nowrap shrink-0 transition-colors hover:bg-blue-100 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Export PDF Report</span>
            </button>
            {records.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-red-700 whitespace-nowrap shrink-0 transition-colors hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Clear Log</span>
              </button>
            )}
          </div>
        </div>

        {/* Trajectory Chart Card */}
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-4 text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                <span className="inline-block h-0.5 w-4 bg-blue-600" aria-hidden="true" />
                Valence (-1.0 to +1.0)
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <span
                  className="inline-block h-0.5 w-4 border-t-2 border-dashed border-slate-400"
                  aria-hidden="true"
                />
                Arousal (0.0 to 1.0)
              </span>
            </div>
            <span className="font-mono tabular-nums text-slate-500">
              {filteredRecords.length} of {records.length} frames shown
            </span>
          </div>

          <SessionTimelineChart
            records={filteredRecords}
            activeRecordId={activeRecordId}
            onSelectRecord={onInspectRecord}
          />
        </div>

        {/* Filter Bar + Table */}
        <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
            <div
              role="group"
              aria-label="Filter session log by dominant emotion"
              className="flex flex-wrap items-center gap-1"
            >
              <button
                type="button"
                aria-pressed={filterEmotion === 'all'}
                onClick={() => setFilterEmotion('all')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  filterEmotion === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                All ({records.length})
              </button>
              {EMOTION_KEYS.map((key) => {
                const count = records.filter((r) => r.dominantEmotion === key).length;
                const isSelected = filterEmotion === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setFilterEmotion(key)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {EMOTION_TAXONOMY[key].label}{' '}
                    <span className="font-mono tabular-nums opacity-75">({count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {filteredRecords.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-sm font-medium text-slate-800">
                No logged frames for{' '}
                {filterEmotion === 'all'
                  ? 'this session yet'
                  : EMOTION_TAXONOMY[filterEmotion].label.toLowerCase()}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Analyze a portrait, upload an image, or capture a webcam frame and click Save to Session Log.
              </p>
              {filterEmotion !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilterEmotion('all')}
                  className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Show All Frames
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500">
                    <th className="px-5 py-3 font-medium">Frame</th>
                    <th className="px-4 py-3 font-medium">Time</th>
                    <th className="px-4 py-3 font-medium">Subject / Input</th>
                    <th className="px-4 py-3 font-medium">Dominant Class</th>
                    <th className="px-4 py-3 text-right font-medium">Confidence</th>
                    <th className="px-4 py-3 text-right font-medium">Valence</th>
                    <th className="px-4 py-3 text-right font-medium">Arousal</th>
                    <th className="px-5 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRecords.map((rec) => {
                    const meta = EMOTION_TAXONOMY[rec.dominantEmotion];
                    const isCurrent = rec.id === activeRecordId;
                    return (
                      <tr
                        key={rec.id}
                        className={`transition-colors ${
                          isCurrent ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-5 py-3 font-mono tabular-nums font-medium text-slate-900">
                          {rec.id}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-500">
                          {rec.recordedAt}
                        </td>
                        <td className="px-4 py-3 text-slate-800">{rec.frameLabel}</td>
                        <td className={`px-4 py-3 font-semibold ${meta.textClass}`}>
                          {meta.label}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {rec.confidence.toFixed(1)}%
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                          {rec.valence >= 0 ? `+${rec.valence.toFixed(2)}` : rec.valence.toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                          {rec.arousal.toFixed(2)}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              aria-label={`Inspect frame ${rec.id} (${meta.label})`}
                              onClick={() => onInspectRecord(rec)}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Eye className="h-3 w-3" aria-hidden="true" />
                              <span>Inspect</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete frame ${rec.id}`}
                              onClick={() => onDeleteRecord(rec.id)}
                              className="inline-flex items-center justify-center rounded border border-slate-200 bg-white p-1 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
