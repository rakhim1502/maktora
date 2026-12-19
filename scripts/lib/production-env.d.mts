/** Types for production-env.mjs (a plain script, also imported by tests). */
export function checkProductionEnv(env: Record<string, string | undefined>): {
  errors: string[];
  warnings: string[];
};
