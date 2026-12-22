/**
 * Application route map. Paths are locale-agnostic; the i18n `Link` adds the
 * `/en` prefix when needed. Routes marked with a phase are built in that phase.
 */
export const routes = {
  home: '/',
  howItWorks: '/how-it-works',
  templates: '/templates',
  pricing: '/pricing',
  faq: '/faq',
  privacy: '/legal/privacy',
  terms: '/legal/terms',
  /** The FAQ's closing "Hali ham savolingiz bormi?" section. */
  contact: '/faq#contact',
  login: '/login',
  loginTelegram: '/login/telegram',
  register: '/register',
  forgotPassword: '/forgot-password',
  resetPassword: '/reset-password',
  dashboard: '/dashboard',
  create: '/create', // Phase 4
  sampleLetter: '/letter/sample', // Phase 5 (designed demo letter)
} as const;

/** The desk (DashNav). */
export const dashboardRoutes = {
  archive: '/dashboard',
  all: '/letters',
  drafts: '/letters/drafts',
  scheduled: '/letters/scheduled',
  opened: '/letters/opened',
  analytics: '/letters/analytics',
  account: '/settings/account',
  privacy: '/settings/privacy',
} as const;

/** The owner's admin panel (features/admin). Not linked from anywhere others can see. */
export const adminRoutes = {
  overview: '/admin',
  users: '/admin/users',
  letters: '/admin/letters',
  log: '/admin/log',
  twoStep: '/admin/two-step',
} as const;

export function adminUserRoute(userId: string) {
  return `/admin/users/${userId}` as const;
}

/** The letter lists' tabs (D2–D5, plus sealed and put-away letters). */
export const letterTabRoutes = {
  all: '/letters',
  drafts: '/letters/drafts',
  scheduled: '/letters/scheduled',
  sealed: '/letters/sealed',
  opened: '/letters/opened',
  archived: '/letters/archived',
} as const;

/** D6: one letter's details and what its recipient did. */
export function letterDetailRoute(letterId: string) {
  return `/letters/${letterId}` as const;
}

export function templateRoute(slug: string) {
  return `/templates/${slug}` as const;
}

/** Studio entry with a template pre-selected (Phase 4 reads `?template=`). */
export function createWithTemplate(slug: string) {
  return { pathname: routes.create, query: { template: slug } };
}
