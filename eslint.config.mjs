import airbnb from 'eslint-stylistic-airbnb';
import prettier from 'eslint-config-prettier/flat';
import globals from 'globals';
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
      'app/main.prod.js',
      'app/main.prod.js.map',
    ],
  },
  {
    files: ['**/*.{js,jsx,mjs,cjs}'],
    languageOptions: {
      parser: hermesParser,
      parserOptions: {
        sourceType: 'module',
        ecmaFeatures: {
          jsx: true,
        },
      },
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    settings: {
      react: {
        version: 'detect',
      },
    },
  },

  // React and Hooks rules register the plugins before Airbnb's React add-ons.
  react.configs.flat.recommended,
  reactHooks.configs.flat.recommended,
  airbnb.configs['flat/compat'],
  airbnb.configs['flat/addon-jsx'],
  airbnb.configs['flat/addon-react'],

  // Retain the current app's JSX conventions while removing React 18-era
  // function defaultProps requirements that do not apply to React 19.
  {
    rules: {
      'react/require-default-props': 'off',
      'react/default-props-match-prop-types': 'off',
      'react/function-component-definition': 'off',
      'react/jsx-filename-extension': 'off',
      'react/jsx-no-bind': 'off',
      'react/jsx-props-no-spreading': 'off',
    },
  },

  // Prettier owns formatting; ESLint only reports correctness/style issues.
  prettier,
];
