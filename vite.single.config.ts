import { defineConfig, mergeConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import base from './vite.config';

// One self-contained HTML file (JS and CSS inlined) for hosts that serve a
// single page, like a claude.ai artifact preview. Output: dist-single/index.html
export default mergeConfig(base, defineConfig({
  plugins: [viteSingleFile()],
  build: { outDir: 'dist-single' },
}));
