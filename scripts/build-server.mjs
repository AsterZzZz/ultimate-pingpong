#!/usr/bin/env node
/**
 * Bundles the Node authoritative room server (`server/index.ts`) into
 * `dist-server/` for self-hosting (`TASK-028`/`TASK-030`). Keeps `ws` and
 * Node built-ins external so `npm install` supplies them at runtime.
 */
import { build } from 'vite';

await build({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  build: {
    ssr: 'server/index.ts',
    outDir: 'dist-server',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    sourcemap: false,
    rollupOptions: {
      external: ['ws', /^node:/],
    },
  },
});

console.log('Built authoritative room server → dist-server/index.js');
