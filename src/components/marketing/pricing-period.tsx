'use client';

import { useTranslations } from 'next-intl';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { SegmentedControl } from '@/components/ui/segmented-control';
import type { BillingPeriod } from '@/config/plans';
import { cn } from '@/lib/utils/cn';

/**
 * Monthly / yearly switch for the Maktubdosh subscription (A5). The header
 * toggle and the plan's price live in different parts of the page, so they
 * share the period through context.
 */

const PeriodContext = createContext<{
  period: BillingPeriod;
  setPeriod: (period: BillingPeriod) => void;
} | null>(null);

function usePeriod() {
  const context = useContext(PeriodContext);
  if (!context) throw new Error('usePeriod must be used inside <PricingPeriodProvider>');
  return context;
}

export function PricingPeriodProvider({ children }: { children: ReactNode }) {
  const [period, setPeriod] = useState<BillingPeriod>('month');
  return <PeriodContext.Provider value={{ period, setPeriod }}>{children}</PeriodContext.Provider>;
}

export function PeriodToggle() {
  const t = useTranslations('pricing');
  const { period, setPeriod } = usePeriod();
  return (
    <SegmentedControl<BillingPeriod>
      name="billing-period"
      legend={t('periodLabel')}
      className="mt-2"
      value={period}
      onValueChange={setPeriod}
      options={(['month', 'year'] as const).map((value) => ({
        value,
        label: <span className="px-1.5 text-[14px]">{t(`periods.${value}`)}</span>,
      }))}
    />
  );
}

/**
 * The subscription price for the chosen period. Prices arrive pre-formatted
 * from the server; `null` means "not announced yet".
 */
export function SubscriptionPrice({
  prices,
  className,
}: {
  prices: Record<BillingPeriod, string | null>;
  className?: string;
}) {
  const t = useTranslations('pricing');
  const { period } = usePeriod();
  return (
    <PlanPriceView
      amount={prices[period]}
      suffix={t(`per.${period}`)}
      soon={t('priceSoon')}
      soonLabel={t('priceSoonLabel')}
      className={className}
    />
  );
}

/** Price line: serif amount and its unit, or "coming soon" when unset. */
export function PlanPriceView({
  amount,
  prefix,
  suffix,
  soon,
  soonLabel,
  onDark = false,
  className,
}: {
  amount: string | null;
  prefix?: string;
  suffix?: string;
  soon: string;
  soonLabel: string;
  onDark?: boolean;
  className?: string;
}) {
  const unit = cn('text-[14px]', onDark ? 'text-ivory/80' : 'text-ink-muted');
  if (!amount) {
    return (
      <p className={cn('m-0 flex min-h-[54px] items-end', className)}>
        <span aria-hidden className="font-serif text-[clamp(36px,3.6vw,44px)] leading-none italic">
          {soon}
        </span>
        <span className="sr-only">{soonLabel}</span>
      </p>
    );
  }
  return (
    <p className={cn('m-0 flex items-baseline gap-2.5', className)}>
      {prefix ? <span className={unit}>{prefix}</span> : null}
      <span className="font-serif text-[54px] leading-none">{amount}</span>
      {suffix ? <span className={unit}>{suffix}</span> : null}
    </p>
  );
}
