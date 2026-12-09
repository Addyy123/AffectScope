import { NextRequest, NextResponse } from 'next/server';
import { assembleAnalysisResult } from '@/lib/emotion-math';
import { ActionUnit, EmotionKey, FacialKeypoints, Point2D, VisionAccuracyMode } from '@/lib/emotion-types';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const MAX_BASE64_LENGTH = 14_000_000; // ~10MB image payload ceiling

interface RawVisionPayload {
  faceDetected?: boolean;
  faceConfidence?: number;
  poseNote?: string;
  scores?: Partial<Record<EmotionKey, number>>;
  boundingBox?: {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
  };
  keypoints?: Partial<Record<keyof FacialKeypoints, Partial<Point2D>>>;
  actionUnits?: {
    code?: string;
    name?: string;
    intensity?: string;
    region?: string;
    observation?: string;
  }[];
  visualSummary?: string;
}

function sanitizeIntensity(value?: string): ActionUnit['intensity'] {
  if (value === 'A' || value === 'B' || value === 'C' || value === 'D' || value === 'E') {
    return value;
  }
  return 'C';
}

function sanitizeRegion(value?: string): ActionUnit['region'] {
  if (value === 'upper' || value === 'mid' || value === 'lower') {
    return value;
  }
  return 'mid';
}

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_VISION_MODEL = 'qwen/qwen3.8-27b';

interface GroqChatCompletionResponse {
  choices?: {
    message?: {
      content?: string | null;
    };
  }[];
  error?: {
    message?: string;
    type?: string;
    code?: string;
  };
}

function extractJsonText(raw: string): string {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fencedMatch = withoutThink.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return (fencedMatch ? fencedMatch[1] : withoutThink).trim();
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            'Vision analysis service is not configured. Please check GROQ_API_KEY in .env.local.',
        },
        { status: 503 }
      );
    }

    const body = (await req.json()) as {
      imageBase64?: string;
      mimeType?: string;
      sourceLabel?: string;
      sourceType?: 'live-vision' | 'upload' | 'camera';
      accuracyMode?: VisionAccuracyMode;
    };

    const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase().trim() : '';

    if (!rawBase64) {
      return NextResponse.json(
        { error: 'No image data provided. Upload an image or capture a camera frame first.' },
        { status: 400 }
      );
    }

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        { error: 'Unsupported image format. Please provide a JPEG, PNG, or WebP image.' },
        { status: 400 }
      );
    }

    const cleanedBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    if (cleanedBase64.length > MAX_BASE64_LENGTH) {
      return NextResponse.json(
        { error: 'Image file exceeds the 10 MB limit. Please upload a smaller image.' },
        { status: 413 }
      );
    }

    const normalizedMimeType = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
    const isCamera = body.sourceType === 'camera';
    const accuracyMode: VisionAccuracyMode = body.accuracyMode === 'high' ? 'high' : 'fast';

    const prompt = [
      'Perform high-precision Ekman Facial Action Coding System (FACS) emotion classification on the primary human face in this image across all 7 classes: neutral, happy, sad, angry, fear, disgust, and surprise.',
      'Calibration rules for webcam and natural lighting accuracy:',
      '1) Do NOT confuse a relaxed resting face, heavy brow structure, or looking slightly downward at a screen with anger or sadness. Assign high neutral unless clear muscular contraction is visible.',
      '2) Require corroborating Action Units before assigning strong non-neutral labels: anger needs brow lowering (AU4) plus lid tightening (AU7) or lip compression (AU23/AU24); sadness needs oblique inner brow raise (AU1+AU4) or clear lip corner depression (AU15); fear needs simultaneous raised-knitted brows (AU1+AU2+AU4) with horizontal lip stretch (AU20) rather than simple wide eyes; disgust needs visible nasal bridge wrinkling (AU9) or upper lip lift (AU10); surprise needs arched elevated brows (AU1+AU2), wide upper lids (AU5), and relaxed jaw drop (AU26) distinct from ordinary mid-speech frames.',
      '3) Ignore eyeglass glare, normal blinking, or slight head tilt when scoring emotions.',
      '4) Return calibrated probability percentages (0 to 100) across all 7 classes summing strictly to 100, reflecting subtle expressions faithfully.',
      '5) Measure the tight face boundingBox (x, y, width, height in 0–100 percentages of image width and height) from forehead hairline to chin and cheek/ear edges.',
      '6) Measure accurate normalized 0–100 image coordinates for facial keypoints: leftBrow (viewer-left eyebrow center), rightBrow (viewer-right eyebrow center), leftEye (viewer-left pupil center), rightEye (viewer-right pupil center), noseTip, mouthLeft (viewer-left mouth corner), mouthRight (viewer-right mouth corner), mouthTop (upper lip center), mouthBottom (lower lip center), and chin (lowest chin edge).',
      '7) Report poseNote as one of: "Frontal", "Slight Turn", or "Off-Axis".',
      isCamera
        ? 'This frame comes from a live webcam feed cropped to 4:3; prioritize exact alignment of boundingBox and keypoints to the visible face, and list 2 to 3 active Facial Action Units with intensity A–E.'
        : 'Always list 2 to 4 active Facial Action Units (or baseline AU0/AU41 if neutral) with intensity A–E and concise anatomical observations whenever faceDetected is true.',
      'If no human face is clearly visible, set faceDetected to false and faceConfidence to 0.',
      'Return ONLY a compact, valid JSON object (keep observation and visualSummary concise, under 15 words each; actionUnits MUST have at least 2 items when faceDetected is true) matching this exact schema: {"faceDetected": boolean, "faceConfidence": number (0-100), "poseNote": string, "scores": {"neutral": number, "happy": number, "sad": number, "angry": number, "fear": number, "disgust": number, "surprise": number}, "boundingBox": {"x": number, "y": number, "width": number, "height": number}, "keypoints": {"leftBrow": {"x": number, "y": number}, "rightBrow": {"x": number, "y": number}, "leftEye": {"x": number, "y": number}, "rightEye": {"x": number, "y": number}, "noseTip": {"x": number, "y": number}, "mouthLeft": {"x": number, "y": number}, "mouthRight": {"x": number, "y": number}, "mouthTop": {"x": number, "y": number}, "mouthBottom": {"x": number, "y": number}, "chin": {"x": number, "y": number}}, "actionUnits": [{"code": string, "name": string, "intensity": "A"|"B"|"C"|"D"|"E", "region": "upper"|"mid"|"lower", "observation": string}], "visualSummary": string}.',
    ].join(' ');

    const requestBody = JSON.stringify({
      model: GROQ_VISION_MODEL,
      temperature: accuracyMode === 'high' ? 0.1 : 0.2,
      reasoning_effort: 'none',
      max_completion_tokens: 500,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are a precision computer vision FACS classifier trained to eliminate resting-face bias and localize facial landmarks accurately in live webcam and portrait imagery. Output compact, strict JSON matching the requested schema.',
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            {
              type: 'image_url',
              image_url: {
                url: `data:${normalizedMimeType};base64,${cleanedBase64}`,
              },
            },
          ],
        },
      ],
    });

    let groqResponse: Response | null = null;
    let groqPayload: GroqChatCompletionResponse = {};

    for (let attempt = 0; attempt < 2; attempt++) {
      groqResponse = await fetch(GROQ_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: requestBody,
      });

      groqPayload = (await groqResponse.json().catch(() => ({}))) as GroqChatCompletionResponse;
      if (groqResponse.ok) break;

      const errMsg = groqPayload.error?.message || '';
      const retryMatch = errMsg.match(/try again in\s+([\d.]+)s/i);
      const waitSeconds = retryMatch ? parseFloat(retryMatch[1]) : NaN;
      if (attempt === 0 && groqResponse.status === 429 && Number.isFinite(waitSeconds) && waitSeconds > 0 && waitSeconds <= 12) {
        await new Promise((resolve) => setTimeout(resolve, Math.ceil((waitSeconds + 0.3) * 1000)));
        continue;
      }
      break;
    }

    if (!groqResponse || !groqResponse.ok) {
      const statusCode = groqResponse?.status ?? 500;
      const errMsg = groqPayload.error?.message || `Groq API request failed with status ${statusCode}.`;
      return NextResponse.json({ error: errMsg }, { status: statusCode });
    }

    const rawText = extractJsonText(groqPayload.choices?.[0]?.message?.content ?? '');
    if (!rawText) {
      return NextResponse.json(
        { error: 'Vision model returned an empty response. Please try again.' },
        { status: 502 }
      );
    }

    let parsed: RawVisionPayload;
    try {
      parsed = JSON.parse(rawText) as RawVisionPayload;
    } catch {
      return NextResponse.json(
        { error: 'Vision model returned malformed JSON output. Please retry analysis.' },
        { status: 502 }
      );
    }

    const sanitizedUnits: ActionUnit[] = Array.isArray(parsed.actionUnits)
      ? parsed.actionUnits.slice(0, 5).map((unit, idx) => ({
          code: typeof unit.code === 'string' && unit.code.trim() ? unit.code.trim() : `AU${idx + 1}`,
          name: typeof unit.name === 'string' && unit.name.trim() ? unit.name.trim() : 'Facial Muscle Cue',
          intensity: sanitizeIntensity(unit.intensity),
          region: sanitizeRegion(unit.region),
          observation:
            typeof unit.observation === 'string' && unit.observation.trim()
              ? unit.observation.trim()
              : 'Observable muscular contraction in this facial region.',
        }))
      : [];

    const sourceType =
      body.sourceType === 'upload' || body.sourceType === 'camera' || body.sourceType === 'live-vision'
        ? body.sourceType
        : 'live-vision';

    const rawConfidence = typeof parsed.faceConfidence === 'number' ? parsed.faceConfidence : 0;
    const normalizedConfidence =
      Boolean(parsed.faceDetected) && rawConfidence > 0 && rawConfidence <= 1
        ? rawConfidence * 100
        : rawConfidence;

    const analysis = assembleAnalysisResult({
      id: `vis-${Date.now()}`,
      timestamp: new Date().toISOString(),
      sourceLabel:
        typeof body.sourceLabel === 'string' && body.sourceLabel.trim()
          ? body.sourceLabel.trim().slice(0, 64)
          : 'Live Vision Capture',
      sourceType,
      faceDetected: Boolean(parsed.faceDetected),
      faceConfidence: normalizedConfidence,
      rawScores: parsed.scores ?? {},
      boundingBox: parsed.boundingBox,
      keypoints: parsed.keypoints,
      poseNote:
        typeof parsed.poseNote === 'string' && parsed.poseNote.trim()
          ? parsed.poseNote.trim().slice(0, 24)
          : undefined,
      actionUnits: sanitizedUnits,
      visualSummary:
        typeof parsed.visualSummary === 'string' && parsed.visualSummary.trim()
          ? parsed.visualSummary.trim()
          : 'Facial expression analysis completed across all seven emotion classes.',
    });

    return NextResponse.json({ analysis });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error during vision analysis.';
    const status =
      message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
        ? 429
        : message.includes('403') || message.includes('PERMISSION_DENIED')
        ? 403
        : 500;

    return NextResponse.json({ error: message }, { status });
  }
}
