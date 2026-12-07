'use client';

import { ArrowUpRight } from 'lucide-react';
import { EMOTION_TAXONOMY } from '@/lib/emotion-math';
import { EMOTION_KEYS, EmotionKey } from '@/lib/emotion-types';

interface EmotionTaxonomySectionProps {
  activeEmotion: EmotionKey;
  onSelectEmotionReference: (emotion: EmotionKey) => void;
}

export default function EmotionTaxonomySection({
  activeEmotion,
  onSelectEmotionReference,
}: EmotionTaxonomySectionProps) {
  return (
    <section
      id="taxonomy"
      aria-labelledby="taxonomy-heading"
      className="border-t border-slate-200 bg-white py-14 sm:py-16"
    >
      <div className="mx-auto max-w-[1360px] px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-blue-700">Ekman 7-Class Reference</p>
          <h2
            id="taxonomy-heading"
            className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl text-balance"
          >
            Seven universal facial emotion classes
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Every classification outputs normalized probability weights across all seven facial states—neutral, happy, sad, angry, fear, disgust, and surprise—anchored to standardized Facial Action Coding System biomarkers.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {EMOTION_KEYS.map((key) => {
            const def = EMOTION_TAXONOMY[key];
            const isActive = key === activeEmotion;
            return (
              <div
                key={key}
                className={`flex flex-col justify-between rounded-xl border p-5 transition-colors ${
                  isActive
                    ? 'border-blue-600 bg-blue-50/35'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-slate-950">
                      {def.label}
                    </h3>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">
                      {def.primaryAUs.join(' · ')}
                    </span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-slate-600">
                    {def.anatomicalMarkers}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    V {def.valenceAnchor >= 0 ? `+${def.valenceAnchor.toFixed(2)}` : def.valenceAnchor.toFixed(2)} · A{' '}
                    {def.arousalAnchor.toFixed(2)}
                  </span>

                  <button
                    type="button"
                    aria-label={
                      key === 'neutral'
                        ? 'Load Neutral baseline analysis'
                        : `Inspect ${def.label} sample portrait`
                    }
                    onClick={() => onSelectEmotionReference(key)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap cursor-pointer"
                  >
                    <span>{key === 'neutral' ? 'Load baseline' : 'Inspect sample'}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
