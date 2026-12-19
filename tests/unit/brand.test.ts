import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

describe('brand guard', () => {
  it('finds no references to the design canvas working name in shipped code', () => {
    // Throws (non-zero exit) and prints every offending line if any are found.
    const output = execFileSync(process.execPath, ['scripts/brand-check.mjs'], {
      cwd: process.cwd(),
      encoding: 'utf8',
    });
    expect(output).toContain('No SecretLink references');
  });
});
