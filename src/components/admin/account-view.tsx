import type { ReactNode } from 'react';
import { StatusBadge } from '@/components/ui/status-badge';
import { PRE_BILLING_ACCESS } from '@/config/plans';
import { adminRoutes } from '@/config/routes';
import type { AdminAccount, AdminLetter, AdminPage } from '@/features/admin/model';
import { Link } from '@/i18n/navigation';
import { AccessControls, BlockControl } from './account-actions';
import { useAdminWords } from './format';
import { AdminLettersTable } from './letters-table';
import { AdminPageFrame, Panel } from './parts';

/** /admin/users/[id]: one account, what it may do, and its letters as facts. */
export function AccountView({
  account,
  letters,
  isSelf,
  timeZone,
}: {
  account: AdminAccount;
  letters: AdminPage<AdminLetter>;
  isSelf: boolean;
  timeZone: string;
}) {
  const words = useAdminWords(timeZone);
  const { t, number } = words;
  const name = account.name ?? t('users.noName');
  const plan = account.plan;
  const planText = plan
    ? plan.until
      ? t('user.planUntil', { plan: t(`plans.${plan.id}`), date: words.date(plan.until) })
      : t('user.planForever', { plan: t(`plans.${plan.id}`) })
    : t('user.planNone');
  const yes = (value: boolean) => (value ? t('user.yes') : t('user.no'));

  const facts: [string, ReactNode][] = [
    [t('user.email'), account.email ?? t('users.noEmail')],
    [t('user.joined'), words.dateTime(account.joinedAt)],
    [
      t('user.lastSeen'),
      account.lastSignInAt ? words.dateTime(account.lastSignInAt) : t('users.never'),
    ],
    [t('user.language'), t(account.locale === 'en' ? 'user.languages.en' : 'user.languages.uz')],
    [t('user.telegram'), yes(account.telegram)],
    [t('user.twoStep'), yes(account.twoStep)],
    [t('user.sealed'), number(account.sealed)],
    [t('user.opened'), number(account.opened)],
    [t('user.drafts'), number(account.drafts)],
    [t('user.storage'), words.bytes(account.mediaBytes)],
    [
      t('user.id'),
      <code key="id" className="font-mono text-[12px]">
        {account.id}
      </code>,
    ],
  ];

  return (
    <AdminPageFrame title={name}>
      <div className="flex flex-wrap items-center gap-4">
        <Link
          href={adminRoutes.users}
          className="inline-flex min-h-11 items-center text-[14px] text-ink"
        >
          ← {t('user.back')}
        </Link>
        {account.blocked ? <StatusBadge tone="closed">{t('users.blocked')}</StatusBadge> : null}
      </div>

      <div className="grid items-start gap-4 desktop:grid-cols-2">
        <Panel id="facts" title={t('user.facts')}>
          <dl className="m-0 flex flex-col">
            {facts.map(([label, value]) => (
              <div
                key={label}
                className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-b border-ink/12 py-2.5 text-[14px] last:border-0"
              >
                <dt className="text-ink-muted">{label}</dt>
                <dd className="m-0 [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>

        <div className="flex min-w-0 flex-col gap-4">
          <Panel id="access" title={t('user.access')}>
            {PRE_BILLING_ACCESS !== null ? (
              <p className="m-0 text-[13px] leading-[1.55] text-ink-muted">
                {t('user.accessNote')}
              </p>
            ) : null}
            <dl className="m-0 flex flex-col gap-1.5 text-[14px]">
              <div className="flex flex-wrap justify-between gap-x-4">
                <dt className="text-ink-muted">{t('user.currentPlan')}</dt>
                <dd className="m-0">{planText}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-x-4">
                <dt className="text-ink-muted">{t('user.unused')}</dt>
                <dd className="m-0">{number(account.unusedLetters)}</dd>
              </div>
            </dl>
            {plan && !plan.fromPanel ? (
              <p className="m-0 text-[13px] text-ink-muted">{t('user.planPaid')}</p>
            ) : null}
            <AccessControls userId={account.id} canEnd={Boolean(plan?.fromPanel)} />
          </Panel>
          <Panel id="block" title={t('user.blockTitle')}>
            <p className="m-0 text-[14px] leading-[1.55] text-ink-soft">
              {isSelf
                ? t('user.isAdmin')
                : account.blocked
                  ? t('user.unblockBody')
                  : t('user.blockBody')}
            </p>
            {isSelf ? null : (
              <BlockControl userId={account.id} name={name} blocked={account.blocked} />
            )}
          </Panel>
        </div>
      </div>

      <section aria-labelledby="their-letters" className="flex flex-col gap-4">
        <h2 id="their-letters" className="m-0 font-serif text-[28px] leading-none font-normal">
          {t('user.lettersTitle')}
        </h2>
        {letters.items.length > 0 ? (
          <AdminLettersTable items={letters.items} timeZone={timeZone} showSender={false} />
        ) : (
          <p className="m-0 text-[14px] text-ink-muted">{t('letters.none')}</p>
        )}
        {letters.pageCount > 1 ? (
          <Link
            href={{ pathname: adminRoutes.letters, query: { user: account.id } }}
            className="inline-flex min-h-11 w-fit items-center text-[14px] text-burgundy"
          >
            {t('user.lettersAll')} ({number(letters.total)})
          </Link>
        ) : null}
        <p className="m-0 text-[13px] text-ink-muted">{t('privacyNote')}</p>
      </section>
    </AdminPageFrame>
  );
}
