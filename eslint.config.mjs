import js from '@eslint/js';
import globals from 'globals';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
  globalIgnores(['node_modules/', 'lib/cubejs/', 'lib/three/']),
  {
    files: ['**/*.{js,mjs}'],
    extends: [js.configs.recommended],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
  },
  {
    files: ['js/**/*.js', 'tests/*browser-checks.js'],
    ignores: ['js/solver-worker.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['js/solver-worker.js'],
    languageOptions: { globals: globals.worker },
  },
  {
    files: ['sw.js'],
    languageOptions: { sourceType: 'script', globals: globals.serviceworker },
  },
  {
    files: ['tests/**/*.mjs', 'eslint.config.mjs'],
    languageOptions: { globals: globals.nodeBuiltin },
  },
]);
