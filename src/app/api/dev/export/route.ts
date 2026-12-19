import { NextResponse } from 'next/server';
import { fixtureDesk } from '@/features/dashboard/fixtures';
import { areDevRoutesEnabled } from '@/lib/env';

export const dynamic = 'force-dynamic';

/** DEVELOPMENT FIXTURE — the export download for /dev/dashboard (made-up letters only). */
export function GET() {
  if (!areDevRoutesEnabled()) return new NextResponse(null, { status: 404 });
  const desk = fixtureDesk('en');
  return new NextResponse(JSON.stringify({ fixture: true, letters: desk.letters }, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': 'attachment; filename="maktora-fixture.json"',
      'cache-control': 'no-store',
    },
  });
}
