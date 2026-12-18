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

// Stories may also import the Storybook preview and the generated MSW handlers.
const storyLayers = layers.map((constraint) => ({
  ...constraint,
  onlyDependOnLibsWithTags: [
    ...constraint.onlyDependOnLibsWithTags,
    'type:storybook',
    'type:api-client',
  ],
}));

const boundaries = (depConstraints) => [
  'error',
  {
    enforceBuildableLibDependency: true,
    allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$'],
    depConstraints,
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
    },
  },
  {
    files: ['**/*.stories.ts'],
    rules: {
      '@nx/enforce-module-boundaries': boundaries(storyLayers),
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@kontorfish/api-client',
              message:
                'Stories mock the API with @kontorfish/api-client/mocks; data goes through a data-access store.',
            },
          ],
        },
      ],
    },
  },
  prettier,
];

export default eslintConfig;
