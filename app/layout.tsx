import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, DM_Sans, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ibm-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'AffectScope — Facial Emotion Detection System',
  description:
    'Computer vision facial expression analysis detecting neutral, angry, disgust, fear, happy, sad, and surprise with FACS action units and insights for psychology, security, and HCI.',
  openGraph: {
    title: 'AffectScope — Facial Emotion Detection System',
    description:
      'Computer vision facial expression analysis detecting neutral, angry, disgust, fear, happy, sad, and surprise with FACS action units and insights for psychology, security, and HCI.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AffectScope — Facial Emotion Detection System',
    description:
      'Computer vision facial expression analysis detecting neutral, angry, disgust, fear, happy, sad, and surprise with FACS action units and insights for psychology, security, and HCI.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${dmSans.variable} ${ibmPlexMono.variable} scroll-smooth`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#F8FAFC] font-sans text-slate-900 antialiased selection:bg-blue-100 selection:text-blue-900"
      >
        {children}
      </body>
    </html>
  );
}
