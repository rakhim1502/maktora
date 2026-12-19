import { useTranslations } from 'next-intl';
import { routes } from '@/config/routes';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';

/**
 * "Kirish" / "Hisob ochish" switch (A7). Drawn as tabs, built as links to
 * /login and /register so each has its own URL (the pricing page links
 * straight to registration).
 */
export function AuthTabs({ active, next }: { active: 'signIn' | 'register'; next?: string }) {
  const t = useTranslations('auth');
  // Switching tabs keeps where the visitor was heading (e.g. the studio).
  const query = next ? { next } : undefined;
  const tabs = [
    { id: 'signIn', href: { pathname: routes.login, query }, label: t('signInTab') },
    { id: 'register', href: { pathname: routes.register, query }, label: t('registerTab') },
  ] as const;

  return (
    <nav aria-label={t('tabsLabel')}>
      <ul className="m-0 flex list-none gap-7 border-b border-ink/16 p-0">
        {tabs.map((tab) => {
          const current = tab.id === active;
          return (
            <li key={tab.id}>
              <Link
                href={tab.href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  '-mb-px inline-flex min-h-12 items-center border-b-2 text-[15px] no-underline',
                  current
                    ? 'border-burgundy font-medium text-ink hover:text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink',
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The legal line under every account form. */
export function AuthLegalNote() {
  const t = useTranslations('auth');
  const linkClass = 'text-ink-muted underline underline-offset-2 hover:text-ink';
  return (
    <p className="m-0 text-small leading-[1.6] text-ink-muted">
      {t.rich('legal', {
        terms: (chunks) => (
          <Link href={routes.terms} className={linkClass}>
            {chunks}
          </Link>
        ),
        privacy: (chunks) => (
          <Link href={routes.privacy} className={linkClass}>
            {chunks}
          </Link>
        ),
      })}
    </p>
  );
}
