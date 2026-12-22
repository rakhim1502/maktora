'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { controlClasses } from '@/components/ui/field';
import { ADMIN_PLANS, PLAN_MONTHS, type AdminPlan, type PlanMonths } from '@/features/admin/model';
import { cn } from '@/lib/utils/cn';
import { useAdminRunner } from './services';

const monthsKey = (months: PlanMonths) =>
  months === null ? ('forever' as const) : (`m${months}` as const);

/** Give a plan, end it, give one more letter. */
export function AccessControls({ userId, canEnd }: { userId: string; canEnd: boolean }) {
  const t = useTranslations('admin');
  const { busy, run, services } = useAdminRunner();
  const [plan, setPlan] = useState<AdminPlan>('maktubdosh');
  const [months, setMonths] = useState<PlanMonths>(1);
  const [ending, setEnding] = useState(false);
  const id = useId();
  const select = cn(controlClasses, 'min-h-12');

  return (
    <div className="flex flex-col gap-4">
      <form
        className="grid gap-3 tablet:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => services.setPlan(userId, { plan, months }), t('done.plan'));
        }}
      >
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-plan`} className="text-[13px] font-medium">
            {t('user.planField')}
          </label>
          <select
            id={`${id}-plan`}
            value={plan}
            onChange={(e) => setPlan(e.target.value as AdminPlan)}
            className={select}
          >
            {ADMIN_PLANS.map((p) => (
              <option key={p} value={p}>
                {t(`plans.${p}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-months`} className="text-[13px] font-medium">
            {t('user.monthsField')}
          </label>
          <select
            id={`${id}-months`}
            value={monthsKey(months)}
            onChange={(e) =>
              setMonths(PLAN_MONTHS.find((m) => monthsKey(m) === e.target.value) ?? null)
            }
            className={select}
          >
            {PLAN_MONTHS.map((m) => (
              <option key={monthsKey(m)} value={monthsKey(m)}>
                {t(`user.months.${monthsKey(m)}`)}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" loading={busy} className="tablet:col-span-2">
          {t('user.give')}
        </Button>
      </form>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="neutral"
          disabled={busy}
          onClick={() => void run(() => services.grantLetter(userId), t('done.grant'))}
        >
          {t('user.grant')}
        </Button>
        {canEnd ? (
          <Button variant="neutral" disabled={busy} onClick={() => setEnding(true)}>
            {t('user.end')}
          </Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={ending}
        onClose={() => setEnding(false)}
        onConfirm={async () => {
          await run(() => services.endPlan(userId), t('done.end'));
          setEnding(false);
        }}
        loading={busy}
        eyebrow={t('dialogs.eyebrow')}
        title={t('dialogs.end.title')}
        body={t('dialogs.end.body')}
        cancelLabel={t('dialogs.cancel')}
        confirmLabel={t('dialogs.end.confirm')}
        confirmLoadingLabel={t('dialogs.working')}
      />
    </div>
  );
}

/** Blocking asks first; unblocking takes nothing away, so it does not. */
export function BlockControl({
  userId,
  name,
  blocked,
}: {
  userId: string;
  name: string;
  blocked: boolean;
}) {
  const t = useTranslations('admin');
  const { busy, run, services } = useAdminRunner();
  const [asking, setAsking] = useState(false);

  if (blocked) {
    return (
      <Button
        variant="secondary"
        className="self-start"
        loading={busy}
        onClick={() => void run(() => services.setBlocked(userId, false), t('done.unblock'))}
      >
        {t('user.unblock')}
      </Button>
    );
  }
  return (
    <>
      <Button variant="danger" className="self-start" onClick={() => setAsking(true)}>
        {t('user.block')}
      </Button>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={async () => {
          await run(() => services.setBlocked(userId, true), t('done.block'));
          setAsking(false);
        }}
        loading={busy}
        eyebrow={t('dialogs.eyebrow')}
        title={t('dialogs.block.title', { name })}
        body={t('dialogs.block.body')}
        cancelLabel={t('dialogs.cancel')}
        confirmLabel={t('dialogs.block.confirm')}
        confirmLoadingLabel={t('dialogs.working')}
      />
    </>
  );
}
