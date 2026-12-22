'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { AdminOverview, DailySeries } from '@/features/admin/model';
import { useAdminWords } from './format';

const WIDTH = 300;
const HEIGHT = 84;

/**
 * One measure over the last days: its total, and a bar for each day. Pointing
 * at a day names it in the line above the bars; the overview's table has every
 * number for readers who cannot point.
 */
export function DailyChart({
  series,
  daily,
}: {
  series: DailySeries;
  daily: AdminOverview['daily'];
}) {
  const t = useTranslations('admin.overview');
  // Days come from the database already in the viewer's zone.
  const words = useAdminWords('UTC');
  const [active, setActive] = useState<number | null>(null);

  const values = daily.map((d) => d[series]);
  const total = values.reduce((sum, n) => sum + n, 0);
  const max = Math.max(...values, 0);
  const step = WIDTH / Math.max(daily.length, 1);
  const title = t(`series.${series}`);
  const day = (index: number) => words.date(`${daily[index]!.day}T00:00:00Z`, { shortMonth: true });

  return (
    <figure className="m-0 flex min-w-0 flex-col gap-2 border border-ink/14 bg-paper p-5">
      <figcaption className="flex flex-col gap-1">
        <span className="text-[13px] text-ink-muted">{title}</span>
        <span className="flex items-baseline justify-between gap-3">
          <span className="font-serif text-[36px] leading-none">{words.number(total)}</span>
          <span aria-hidden className="text-[13px] text-ink-soft tabular-nums">
            {active === null
              ? ''
              : t('dayValue', { date: day(active), n: words.number(values[active]!) })}
          </span>
        </span>
      </figcaption>
      <svg
        role="img"
        aria-label={t('chartLabel', { title, days: daily.length, total, max })}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="block w-full"
        onPointerLeave={() => setActive(null)}
      >
        {values.map((value, index) => {
          const height = value === 0 ? 0 : Math.max(3, (value / Math.max(max, 1)) * (HEIGHT - 6));
          const x = index * step + 1;
          const width = step - 2;
          const r = Math.min(3, height, width / 2);
          const top = HEIGHT - 1 - height;
          return (
            <g key={daily[index]!.day} onPointerEnter={() => setActive(index)}>
              {/* The whole column answers the pointer, not only the bar. */}
              <rect
                x={index * step}
                width={step}
                height={HEIGHT}
                className={active === index ? 'fill-ink/6' : 'fill-transparent'}
              />
              {height > 0 ? (
                <path
                  d={`M${x},${HEIGHT - 1}V${top + r}q0,-${r} ${r},-${r}H${x + width - r}q${r},0 ${r},${r}V${HEIGHT - 1}Z`}
                  className="fill-burgundy"
                />
              ) : null}
            </g>
          );
        })}
        <line x2={WIDTH} y1={HEIGHT - 0.5} y2={HEIGHT - 0.5} className="stroke-ink/30" />
      </svg>
      <div aria-hidden className="flex justify-between text-[12px] text-ink-muted">
        <span>{daily.length > 0 ? day(0) : ''}</span>
        <span>{daily.length > 0 ? day(daily.length - 1) : ''}</span>
      </div>
    </figure>
  );
}
