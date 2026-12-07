'use client';

import type { StaticImageData } from 'next/image';
import portraitHappy from '@/src/assets/images/portrait_happy_1796625821365.jpg';
import portraitSurprise from '@/src/assets/images/portrait_surprise_1796625821615.jpg';
import portraitAngry from '@/src/assets/images/portrait_angry_1796625822508.jpg';
import portraitSad from '@/src/assets/images/portrait_sad_1796625822572.jpg';
import portraitFear from '@/src/assets/images/portrait_fear_1796625824841.jpg';
import portraitDisgust from '@/src/assets/images/portrait_disgust_1796625823379.jpg';

export const SAMPLE_PORTRAIT_IMAGES: Record<string, StaticImageData> = {
  'sample-happy': portraitHappy,
  'sample-surprise': portraitSurprise,
  'sample-angry': portraitAngry,
  'sample-sad': portraitSad,
  'sample-fear': portraitFear,
  'sample-disgust': portraitDisgust,
};
