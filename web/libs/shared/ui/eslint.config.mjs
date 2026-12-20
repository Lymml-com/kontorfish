import nx from '@nx/eslint-plugin';
import baseConfig from '../../../eslint.config.mjs';

const eslintConfig = [
  ...nx.configs['flat/angular'],
  ...nx.configs['flat/angular-template'],
  ...baseConfig,
  {
    files: ['**/*.ts'],
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'kf',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'kf',
          style: 'kebab-case',
        },
      ],
    },
  },
  {
    // The only place that uses Transloco itself.
    files: ['**/translations.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['**/*.html'],
    // Override or add rules here
    rules: {},
  },
];

export default eslintConfig;
