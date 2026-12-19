'use client';

import type { StudioStep } from '@/features/letters/steps';
import { LetterStep } from './letter-step';
import { MediaStep } from './media-step';
import { OccasionStep } from './occasion-step';
import { PreviewStep } from './preview-step';
import { PrivacyStep } from './privacy-step';
import { RecipientStep } from './recipient-step';
import { ReviewStep } from './review-step';
import { SurpriseStep } from './surprise-step';
import { ThemeStep } from './theme-step';

/** The step's own column, chosen from the URL segment. */
export function StepView({ step }: { step: StudioStep }) {
  switch (step) {
    case 'occasion':
      return <OccasionStep />;
    case 'recipient':
      return <RecipientStep />;
    case 'letter':
      return <LetterStep />;
    case 'media':
      return <MediaStep />;
    case 'theme':
      return <ThemeStep />;
    case 'surprise':
      return <SurpriseStep />;
    case 'privacy':
      return <PrivacyStep />;
    case 'preview':
      return <PreviewStep />;
    case 'review':
      return <ReviewStep />;
  }
}
