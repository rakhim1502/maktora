import { notFound } from 'next/navigation';
import { StepView } from '@/components/studio/steps/step-view';
import { isStudioStep } from '@/features/letters/steps';
import { areDevRoutesEnabled } from '@/lib/env';

export const dynamic = 'force-dynamic';

export default async function DemoStepPage({ params }: { params: Promise<{ step: string }> }) {
  const { step } = await params;
  if (!areDevRoutesEnabled() || !isStudioStep(step)) notFound();
  return <StepView step={step} />;
}
