/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { serviceWorkerAssets } from './scripts/sw-assets.ts';

// base './' keeps asset paths relative so the build runs from any folder,
// including inside the iOS wrapper later.
export default defineConfig({
  base: './',
  plugins: [react(), serviceWorkerAssets()],
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'scripts/**/*.test.ts'],
    globals: true,
    environment: 'node',
    testTimeout: 120000,
  },
});
