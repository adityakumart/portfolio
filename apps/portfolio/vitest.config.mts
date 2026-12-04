import { defineConfig } from 'vitest/config';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/portfolio',
  plugins: [nxViteTsPaths()],
  test: {
    name: 'portfolio-utils',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['src/app/modules/rr/shared/utils/*.spec.ts'],
    reporters: ['default'],
  },
}));
