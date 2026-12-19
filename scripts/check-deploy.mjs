/**
 * Pre-deploy check, run by Vercel before `next build` (vercel.json buildCommand).
 *
 *   Production deployment (VERCEL_ENV=production): any error fails the build,
 *   so a site without its secrets, email or https address never goes live.
 *   Preview deployments and local runs: prints what production would need and
 *   passes. `--strict` enforces it anywhere.
 *
 * Prints variable names only, never values.
 */
import { checkProductionEnv } from './lib/production-env.mjs';

const strict = process.argv.includes('--strict') || process.env.VERCEL_ENV === 'production';
const { errors, warnings } = checkProductionEnv(process.env);

for (const warning of warnings) console.warn(`! ${warning}`);

if (errors.length === 0) {
  console.log('✓ Production settings look complete.');
  process.exit(0);
}

const mark = strict ? '✗' : '·';
for (const error of errors) console.error(`${mark} ${error}`);

if (strict) {
  console.error(
    `\n${errors.length} problem(s). Set them in Vercel → Project → Settings → Environment ` +
      'Variables (Production), then redeploy. See docs/DEPLOYMENT.md.',
  );
  process.exit(1);
}
console.log(
  `\nNot a production deployment: ${errors.length} item(s) above are needed only for production.`,
);
