'use client';

import { Brain, Cpu, ShieldAlert, CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import { EMOTION_TAXONOMY } from '@/lib/emotion-math';
import { DomainKey, EMOTION_KEYS, EmotionAnalysisResult } from '@/lib/emotion-types';

interface DomainInsightsSectionProps {
  activeDomain: DomainKey;
  onDomainChange: (domain: DomainKey) => void;
  analysis: EmotionAnalysisResult;
}

const DOMAIN_TABS: { key: DomainKey; label: string; icon: typeof Brain }[] = [
  { key: 'psychology', label: 'Psychology', icon: Brain },
  { key: 'security', label: 'Security', icon: ShieldAlert },
  { key: 'hci', label: 'Human-Computer Interaction', icon: Cpu },
];

export default function DomainInsightsSection({
  activeDomain,
  onDomainChange,
  analysis,
}: DomainInsightsSectionProps) {
  const detail = analysis.domainInsights[activeDomain];
  const dominantMeta = EMOTION_TAXONOMY[analysis.dominantEmotion];

  const getStateMeta = (level: typeof detail.riskOrStateLevel) => {
    if (level === 'Elevated' || level === 'High') {
      return {
        colorClass: 'text-red-700',
        icon: AlertTriangle,
      };
    }
    if (level === 'Moderate') {
      return {
        colorClass: 'text-amber-700',
        icon: Info,
      };
    }
    return {
      colorClass: 'text-teal-700',
      icon: CheckCircle2,
    };
  };

  const stateMeta = getStateMeta(detail.riskOrStateLevel);
  const StateIcon = stateMeta.icon;

  return (
    <section
      id="insights"
      aria-labelledby="insights-heading"
      className="border-t border-slate-200 bg-white py-14 sm:py-16"
    >
      <div className="mx-auto max-w-[1360px] px-5 sm:px-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-blue-700">Applied Affective Intelligence</p>
            <h2
              id="insights-heading"
              className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl text-balance"
            >
              Real-world insights for {dominantMeta.label.toLowerCase()} expressions
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Translate raw 7-class facial probability vectors and FACS muscular cues into structured operational guidance across psychology, security, and human-computer interaction.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Application domain"
            className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 self-start lg:self-auto"
          >
            {DOMAIN_TABS.map(({ key, label, icon: Icon }) => {
              const isSelected = activeDomain === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => onDomainChange(key)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Frame Domain Brief + 7-Emotion Cross-Reference */}
        <div className="mt-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Live Contextual Interpretation */}
          <div className="lg:col-span-5 flex flex-col gap-5 rounded-xl border border-slate-200 bg-slate-50/70 p-6">
            <div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-500">{detail.title}</span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${stateMeta.colorClass}`}
                >
                  <StateIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{detail.riskOrStateLevel} Priority</span>
                </span>
              </div>

              <h3 className="mt-2 font-display text-xl font-bold text-slate-950">
                {detail.signalLabel}
              </h3>

              <p className="mt-3 text-sm leading-relaxed text-slate-700">
                {detail.summary}
              </p>

              <div className="mt-5 grid grid-cols-3 gap-3 border-y border-slate-200 py-4">
                {detail.metrics.map((metric) => (
                  <div key={metric.label}>
                    <p className="text-[11px] font-medium text-slate-500">{metric.label}</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-950 truncate">
                      {metric.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-500">Recommended Operational Protocol</p>
              <p className="mt-1 text-sm font-medium leading-relaxed text-slate-900">
                {detail.recommendedAction}
              </p>
            </div>

            <div className="border-t border-slate-200 pt-4">
              <p className="text-xs font-medium text-slate-500">
                Observed Anatomical Basis ({dominantMeta.primaryAUs.join(' · ')})
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {dominantMeta.anatomicalMarkers}
              </p>
            </div>
          </div>

          {/* 7-Class Application Matrix for Selected Domain */}
          <div className="lg:col-span-7 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                7-Emotion Decision Matrix · {detail.title}
              </h3>
              <span className="font-mono text-xs text-slate-500">
                Active: {dominantMeta.label}
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {EMOTION_KEYS.map((key) => {
                const def = EMOTION_TAXONOMY[key];
                const isCurrent = key === analysis.dominantEmotion;
                const roleCopy =
                  activeDomain === 'psychology'
                    ? def.psychologyRole
                    : activeDomain === 'security'
                    ? def.securityRole
                    : def.hciRole;

                return (
                  <div
                    key={key}
                    className={`grid grid-cols-1 gap-1 px-5 py-3 sm:grid-cols-[120px_1fr_64px] sm:items-baseline sm:gap-4 transition-colors ${
                      isCurrent ? 'bg-blue-50/60' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          isCurrent ? 'text-blue-700' : 'text-slate-900'
                        }`}
                      >
                        {def.label}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {def.primaryAUs[0]}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600">{roleCopy}</p>
                    <span className="font-mono text-xs tabular-nums text-slate-700 sm:text-right">
                      {analysis.scores[key].toFixed(1)}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
