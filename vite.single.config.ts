import { defineConfig, mergeConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import base from './vite.config';

// The single file has no manifest, icons or service worker beside it, so drop
// the tags that point at them.
const stripInstallTags: Plugin = {
  name: 'strip-install-tags',
  transformIndexHtml: (html) =>
    html.replace(/\s*<link rel="(manifest|apple-touch-icon)"[^>]*>/g, ''),
};

// One self-contained HTML file (JS and CSS inlined) for hosts that serve a
// single page, like a claude.ai artifact preview. Output: dist-single/index.html
export default mergeConfig(base, defineConfig({
  plugins: [viteSingleFile(), stripInstallTags],
  publicDir: false,
  define: { 'import.meta.env.VITE_SINGLE_FILE': JSON.stringify('1') },
  build: { outDir: 'dist-single' },
}));
