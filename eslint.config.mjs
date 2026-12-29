import { fixupConfigRules, fixupPluginRules } from '@eslint/compat';
import airbnb from 'eslint-stylistic-airbnb';
import prettier from 'eslint-config-prettier/flat';
import globals from 'globals';
import compat from 'eslint-plugin-compat';
import ftFlow from 'eslint-plugin-ft-flow';
import importX from 'eslint-plugin-import-x';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import promise from 'eslint-plugin-promise';
import hermesParser from 'hermes-eslint';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  {
    ignores: [
      '**/node_modules/**',
      'app/dist/**',
      'release/**',
      'dll/**',
      '.eslintcache',
      '.flow-autofix/**',
      'flow-typed/**',
      'logs/**',
      'pids/**',
      'lib-cov/**',
      'coverage/**',
      '.grunt/**',
      '.lock-wscript',
      'build/Release/**',
      '.DS_Store',
      'app/main.prod.js',
      'app/main.prod.js.map',
    ],
  },
  {
    files: ['**/*.{js,jsx,mjs,cjs}'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    settings: {
      // Avoid legacy React version auto-detection calling context.getFilename(),
      // which ESLint 10 removed. Keep the actual major/minor used by this app.
      react: {
        version: '19.3',
      },
    },
  },

  // Keep the import-resolution rules from the previous Airbnb configuration.
  importX.configs['flat/recommended'],
  airbnb.configs['flat/compat'],
  airbnb.configs['flat/addon-import'],
  airbnb.configs['flat/addon-jsx'],

  // eslint-plugin-react 7.37.x predates ESLint 10's rule-context API.
  // ESLint's official compatibility wrapper backfills the removed context APIs.
  ...fixupConfigRules([react.configs.flat.recommended]),
  reactHooks.configs.flat.recommended,
  airbnb.configs['flat/addon-react'],

  // Preserve the promise checks previously enabled by eslint-config-erb.
  promise.configs['flat/recommended'],
  {
    rules: {
      'import-x/no-unresolved': 'error',
      'import-x/no-extraneous-dependencies': 'off',
    },
  },
  {
    files: ['**/*.{js,jsx}'],
    plugins: {
      'jsx-a11y': fixupPluginRules(jsxA11y),
    },
    rules: {
      ...jsxA11y.configs.recommended.rules,
      'jsx-a11y/anchor-is-valid': 'off',
    },
  },

  // Flow syntax is only used in the renderer source; keep normal Espree parsing
  // for Node scripts and the build configuration.
  {
    files: ['app/**/*.{js,jsx}', 'internals/scripts/**/*.js'],
    languageOptions: {
      parser: hermesParser,
      parserOptions: {
        sourceType: 'module',
        ecmaFeatures: {
          jsx: true,
        },
      },
    },
    plugins: {
      'ft-flow': fixupPluginRules(ftFlow),
    },
    settings: {
      'ft-flow': {
        onlyFilesWithFlowAnnotation: true,
      },
    },
    rules: {
      'ft-flow/boolean-style': ['error', 'boolean'],
      'ft-flow/define-flow-type': 'warn',
      'ft-flow/delimiter-dangle': ['error', 'never'],
      'ft-flow/generic-spacing': ['error', 'never'],
      'ft-flow/no-primitive-constructor-types': 'error',
      'ft-flow/no-weak-types': 'warn',
      'ft-flow/object-type-delimiter': ['error', 'comma'],
      'ft-flow/require-parameter-type': 'off',
      'ft-flow/require-return-type': 'off',
      'ft-flow/require-valid-file-annotation': 'off',
      'ft-flow/semi': ['error', 'always'],
      'ft-flow/space-after-type-colon': ['error', 'always'],
      'ft-flow/space-before-generic-bracket': ['error', 'never'],
      'ft-flow/space-before-type-colon': ['error', 'never'],
      'ft-flow/union-intersection-spacing': ['error', 'always'],
      'ft-flow/use-flow-type': 'error',
      'ft-flow/valid-syntax': 'error',

      // Flow is the source of truth for component prop types in these files;
      // eslint-plugin-react's PropTypes rule cannot reliably infer Hermes Flow ASTs.
      'react/prop-types': 'off',
      'react/no-unused-prop-types': 'off',
    },
  },

  // The target Browserslist in package.json still governs renderer compatibility.
  {
    ...compat.configs['flat/recommended'],
    files: ['app/**/*.{js,jsx}'],
  },

  // Existing MoviePrint conventions and React 19 adjustments.
  {
    rules: {
      // Preserve the project-specific legacy ERB overrides.
      'arrow-parens': 'off',
      'comma-dangle': 'off',
      'consistent-return': 'off',
      'no-console': 'off',
      'no-multi-assign': 'off',
      'no-use-before-define': 'off',
      'react/require-default-props': 'off',
      'react/default-props-match-prop-types': 'off',
      'react/function-component-definition': 'off',
      'react/jsx-filename-extension': 'off',
      'react/jsx-no-bind': 'off',
      'react/jsx-props-no-spreading': 'off',
      'react/prefer-stateless-function': 'off',
      'react/react-in-jsx-scope': 'off',
      'react/static-property-placement': 'off',
      'react/sort-comp': [
        'error',
        {
          order: [
            'type-annotations',
            'static-methods',
            'lifecycle',
            'everything-else',
            'render',
          ],
        },
      ],
    },
  },

  // Prettier owns formatting; ESLint reports correctness and code-quality issues.
  prettier,
];
