'use client';

import { EMOTION_TAXONOMY, rankEmotions } from './emotion-math';
import { EmotionAnalysisResult, SessionRecord } from './emotion-types';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function openPrintablePdfReport(params: {
  analysis: EmotionAnalysisResult;
  imageUrl?: string | null;
  records: SessionRecord[];
}) {
  const { analysis, imageUrl, records } = params;
  const ranked = rankEmotions(analysis.scores);
  const domDef = EMOTION_TAXONOMY[analysis.dominantEmotion];

  const scoresHtml = ranked
    .map(
      ({ key, score }) => `
        <tr>
          <td>${escapeHtml(EMOTION_TAXONOMY[key].label)}</td>
          <td style="width: 55%;">
            <div style="background:#e2e8f0;height:10px;border-radius:999px;overflow:hidden;">
              <div style="background:${EMOTION_TAXONOMY[key].color};height:100%;width:${Math.max(0, Math.min(100, score))}%;"></div>
            </div>
          </td>
          <td style="text-align:right;font-family:monospace;">${score.toFixed(1)}%</td>
        </tr>
      `
    )
    .join('');

  const auHtml =
    analysis.actionUnits.length > 0
      ? analysis.actionUnits
          .map(
            (au) => `
          <tr>
            <td style="font-family:monospace;font-weight:600;">${escapeHtml(au.code)}</td>
            <td>${escapeHtml(au.name)}</td>
            <td style="text-align:center;font-family:monospace;">${escapeHtml(au.intensity)}</td>
            <td style="text-transform:capitalize;">${escapeHtml(au.region)}</td>
            <td>${escapeHtml(au.observation)}</td>
          </tr>
        `
          )
          .join('')
      : '<tr><td colspan="5" style="color:#64748b;">No active FACS units recorded.</td></tr>';

  const domainsHtml = (['psychology', 'security', 'hci'] as const)
    .map((key) => {
      const d = analysis.domainInsights[key];
      return `
        <div style="border:1px solid #e2e8f0;border-radius:8px;padding:12px;margin-bottom:10px;break-inside:avoid;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <strong style="font-size:13px;color:#0f172a;">${escapeHtml(d.title)}</strong>
            <span style="font-size:11px;padding:2px 8px;border-radius:999px;background:#f1f5f9;color:#334155;">${escapeHtml(d.riskOrStateLevel)} · ${escapeHtml(d.signalLabel)}</span>
          </div>
          <p style="margin:0 0 6px;font-size:12px;color:#334155;line-height:1.45;">${escapeHtml(d.summary)}</p>
          <p style="margin:0;font-size:11.5px;color:#1d4ed8;"><strong>Recommended Action:</strong> ${escapeHtml(d.recommendedAction)}</p>
        </div>
      `;
    })
    .join('');

  const sessionRowsHtml = records
    .slice(0, 20)
    .map(
      (rec) => `
      <tr>
        <td style="font-family:monospace;">${escapeHtml(rec.id)}</td>
        <td style="font-family:monospace;">${escapeHtml(rec.recordedAt)}</td>
        <td>${escapeHtml(rec.frameLabel)}</td>
        <td>${escapeHtml(EMOTION_TAXONOMY[rec.dominantEmotion].label)}</td>
        <td style="text-align:right;font-family:monospace;">${rec.confidence.toFixed(1)}%</td>
        <td style="text-align:right;font-family:monospace;">${rec.valence >= 0 ? '+' : ''}${rec.valence.toFixed(2)}</td>
        <td style="text-align:right;font-family:monospace;">${rec.arousal.toFixed(2)}</td>
      </tr>
    `
    )
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>AffectScope Clinical & Affective Report</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 28px; line-height: 1.45; }
    h1, h2, h3 { margin: 0; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; text-align: left; }
    th { background: #f8fafc; color: #475569; font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
    .grid { display: grid; grid-template-columns: 220px 1fr; gap: 20px; align-items: start; margin-top: 16px; }
    .card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; margin-top: 16px; }
    .stat-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 12px; }
    .stat { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; background: #f8fafc; }
    .stat-label { font-size: 10px; text-transform: uppercase; color: #64748b; }
    .stat-val { font-size: 16px; font-weight: 700; margin-top: 2px; }
    @media print {
      body { margin: 14px; }
      .no-print { display: none; }
    }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:12px;">
    <div>
      <div style="font-size:11px;font-weight:700;color:#1d4ed8;text-transform:uppercase;letter-spacing:0.06em;">AffectScope — Facial Emotion Detection System</div>
      <h1 style="font-size:22px;margin-top:4px;">Clinical & Affective Telemetry Report</h1>
      <div style="font-size:12px;color:#475569;margin-top:4px;">
        Source: ${escapeHtml(analysis.sourceLabel)} · Generated: ${escapeHtml(new Date().toLocaleString())}
      </div>
    </div>
    <button class="no-print" onclick="window.print()" style="padding:8px 14px;background:#0f172a;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:12px;">Print / Save PDF</button>
  </div>

  <div class="grid">
    <div>
      ${
        imageUrl
          ? `<img src="${escapeHtml(imageUrl)}" alt="Analyzed Subject" style="width:100%;border-radius:10px;border:1px solid #cbd5e1;object-fit:cover;max-height:260px;" />`
          : `<div style="height:180px;border:1px dashed #cbd5e1;border-radius:10px;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:12px;">No Image Preview</div>`
      }
    </div>
    <div>
      <div class="stat-row" style="margin-top:0;">
        <div class="stat">
          <div class="stat-label">Dominant Class</div>
          <div class="stat-val" style="color:${domDef.color};">${escapeHtml(domDef.label)}</div>
        </div>
        <div class="stat">
          <div class="stat-label">Confidence</div>
          <div class="stat-val">${analysis.scores[analysis.dominantEmotion].toFixed(1)}%</div>
        </div>
        <div class="stat">
          <div class="stat-label">Valence / Arousal</div>
          <div class="stat-val">${analysis.valence >= 0 ? '+' : ''}${analysis.valence.toFixed(2)} / ${analysis.arousal.toFixed(2)}</div>
        </div>
        <div class="stat">
          <div class="stat-label">Face Det / Pose</div>
          <div class="stat-val">${analysis.faceConfidence.toFixed(1)}% · ${escapeHtml(analysis.poseNote ?? 'Frontal')}</div>
        </div>
      </div>
      <div class="card" style="margin-top:12px;">
        <div style="font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;margin-bottom:6px;">Visual Summary</div>
        <p style="margin:0;font-size:12.5px;color:#1e293b;">${escapeHtml(analysis.visualSummary)}</p>
      </div>
    </div>
  </div>

  <div class="card">
    <h2 style="font-size:14px;margin-bottom:8px;">7-Emotion Probability Distribution</h2>
    <table>
      <tbody>${scoresHtml}</tbody>
    </table>
  </div>

  <div class="card">
    <h2 style="font-size:14px;margin-bottom:8px;">Detected Facial Action Units (FACS)</h2>
    <table>
      <thead>
        <tr><th>Code</th><th>Action Unit</th><th>Intensity</th><th>Region</th><th>Observation</th></tr>
      </thead>
      <tbody>${auHtml}</tbody>
    </table>
  </div>

  <div class="card">
    <h2 style="font-size:14px;margin-bottom:10px;">Applied Affective Intelligence (Psychology · Security · HCI)</h2>
    ${domainsHtml}
  </div>

  ${
    records.length > 0
      ? `<div class="card">
          <h2 style="font-size:14px;margin-bottom:8px;">Session Log Summary (Latest ${Math.min(20, records.length)} of ${records.length} Frames)</h2>
          <table>
            <thead>
              <tr><th>ID</th><th>Time</th><th>Frame</th><th>Dominant</th><th style="text-align:right;">Conf</th><th style="text-align:right;">Valence</th><th style="text-align:right;">Arousal</th></tr>
            </thead>
            <tbody>${sessionRowsHtml}</tbody>
          </table>
        </div>`
      : ''
  }

  <script>
    window.addEventListener('load', () => {
      setTimeout(() => window.print(), 250);
    });
  </script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=960,height=800');
  if (!win) {
    window.print();
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}
