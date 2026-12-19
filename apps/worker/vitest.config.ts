import { defineConfig } from 'vitest/config';

// Worker is normally built with esbuild, but its unit specs (e.g. the
// multi-user sync fan-out) run under vitest. The package root has no
// package.json, so resolve dependencies from the monorepo root.
export default defineConfig({
  test: {
    root: __dirname,
    include: ['src/**/*.spec.ts'],
    environment: 'node',
    globals: true,
  },
});
