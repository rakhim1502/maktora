import { notFound } from 'next/navigation';
import { DemoSent } from '@/components/studio/demo-studio';
import { areDevRoutesEnabled } from '@/lib/env';

export const dynamic = 'force-dynamic';

export default function DemoSentPage() {
  if (!areDevRoutesEnabled()) notFound();
  return <DemoSent />;
}
