import { useTranslations } from 'next-intl';
import { ButtonLink } from '@/components/ui/button-link';
import { adminRoutes, dashboardRoutes } from '@/config/routes';
import { AdminPageFrame } from './parts';

/** /admin/two-step: the admin's account has no second factor yet. */
export function TwoStepNotice() {
  const t = useTranslations('admin.twoStep');
  return (
    <AdminPageFrame title={t('title')}>
      <p className="m-0 max-w-[60ch] text-[16px] leading-[1.65] text-ink-soft">{t('body')}</p>
      <div className="flex flex-wrap gap-3">
        <ButtonLink href={dashboardRoutes.privacy}>{t('cta')}</ButtonLink>
        <ButtonLink href={adminRoutes.overview} variant="secondary">
          {t('retry')}
        </ButtonLink>
      </div>
    </AdminPageFrame>
  );
}
