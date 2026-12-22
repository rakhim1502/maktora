/** Types for production-env.mjs (a plain script, also imported by tests). */
export function checkProductionEnv(env: Record<string, string | undefined>): {
  errors: string[];
  warnings: string[];
};

/** True when MAKTORA_TEST_SITE marks this deployment as a test site. */
export function isTestSite(env: Record<string, string | undefined>): boolean;
