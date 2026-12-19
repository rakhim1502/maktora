import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

const config = [
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'design-reference/**',
      'playwright-report/**',
      'test-results/**',
      'coverage/**',
      'next-env.d.ts',
    ],
  },
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // The service-role client must only ever be imported from server code.
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@/lib/supabase/admin',
              importNames: ['createAdminClient'],
              message:
                'Admin (service-role) client: import only from server-only modules (features/*/server, route handlers).',
            },
          ],
        },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'react/no-danger': 'error',
    },
  },
  {
    // Server-side modules are allowed to use the admin client.
    files: ['src/features/**/server/**', 'src/app/api/**', 'src/lib/supabase/admin.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
];

export default config;
