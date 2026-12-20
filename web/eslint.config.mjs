import { readdirSync } from 'node:fs';
import nx from '@nx/eslint-plugin';
import prettier from 'eslint-config-prettier';

// Layering from ADR 0005: feature -> ui, data-access; data-access -> api-client; ui -> ui only.
const layers = [
  {
    sourceTag: 'type:app',
    onlyDependOnLibsWithTags: ['type:feature', 'type:ui', 'type:data-access'],
  },
  {
    sourceTag: 'type:feature',
    onlyDependOnLibsWithTags: ['type:ui', 'type:data-access'],
  },
  {
    sourceTag: 'type:ui',
    onlyDependOnLibsWithTags: ['type:ui'],
  },
  {
    sourceTag: 'type:data-access',
    onlyDependOnLibsWithTags: ['type:data-access', 'type:api-client'],
  },
  {
    sourceTag: 'type:api-client',
    onlyDependOnLibsWithTags: [],
  },
];

// Domains (ADR 0008): a domain's libraries, including its api-client and MSW mocks, may only be
// imported from the same domain. Shared code serves every domain; the app (no scope) may use any.
// Every folder in libs/ except shared is a domain, and its libraries carry `scope:<folder>`.
const domains = readdirSync(new URL('./libs', import.meta.url), {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory() && entry.name !== 'shared')
  .map((entry) => entry.name);
const scopes = [
  { sourceTag: 'scope:shared', onlyDependOnLibsWithTags: ['scope:shared'] },
  ...domains.map((domain) => ({
    sourceTag: `scope:${domain}`,
    onlyDependOnLibsWithTags: [`scope:${domain}`, 'scope:shared'],
  })),
];

// Stories may also import the Storybook preview and the generated MSW handlers.
const storyLayers = layers.map((constraint) => ({
  ...constraint,
  onlyDependOnLibsWithTags: [
    ...constraint.onlyDependOnLibsWithTags,
    'type:storybook',
    'type:api-client',
  ],
}));

// Transloco itself would give a domain every other domain's texts. Its `translate` function also uses the app created
// last, which on the server can be another visitor's.
const onlySharedUsesTransloco = {
  regex: '^@jsverse/transloco$',
  message: 'Use injectTranslate() from @kontorfish/shared/ui.',
};

const boundaries = (depConstraints) => [
  'error',
  {
    enforceBuildableLibDependency: true,
    allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$'],
    depConstraints: [...depConstraints, ...scopes],
  },
];

const eslintConfig = [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    ignores: [
      '**/dist',
      '**/out-tsc',
      '**/vite.config.*.timestamp*',
      '**/vitest.config.*.timestamp*',
    ],
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      '@nx/enforce-module-boundaries': boundaries(layers),
      'no-restricted-imports': [
        'error',
        { patterns: [onlySharedUsesTransloco] },
      ],
    },
  },
  {
    files: ['**/*.stories.ts'],
    rules: {
      '@nx/enforce-module-boundaries': boundaries(storyLayers),
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            onlySharedUsesTransloco,
            {
              regex: '^@kontorfish/[^/]+/api-client$',
              message:
                'Stories mock the API with @kontorfish/<domain>/api-client/mocks; data goes through a data-access store.',
            },
          ],
        },
      ],
    },
  },
  prettier,
];

export default eslintConfig;
