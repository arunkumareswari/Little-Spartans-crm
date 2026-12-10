// Minimal lint for the web app: only real bugs are errors (undefined names, broken hook rules); unused
// variables and missing hook dependencies are warnings. No style rules: the code is not reformatted.
// `npm run lint` fails on errors only (CI step in .github/workflows/web.yml).
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['dist/**', 'server/**', 'e2e/**', 'playwright-report/**', 'test-results/**', 'node_modules/**'] },
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser },
    },
    plugins: { react, 'react-hooks': reactHooks },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': 'warn',
      // Not reported themselves: they only tell no-unused-vars that a name used in JSX is used.
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['src/**/*.test.{js,jsx}'],
    languageOptions: { globals: { ...globals.node } },
  },
];
