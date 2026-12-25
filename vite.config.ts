import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // TASK-017: relative asset URLs so the same production build works at the
  // local preview root and under a GitHub Pages project sub-path.
  base: './',
  build: {
    // TASK-013: split the vendor libraries into cacheable chunks so no single
    // bundle dominates the app payload (three / postprocessing / react).
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'three-core-vendor',
              test: /node_modules[\\/]three[\\/]build[\\/]three\.core\.js/,
              priority: 40,
            },
            {
              name: 'three-vendor',
              test: /node_modules[\\/]three[\\/]/,
              priority: 30,
            },
            {
              name: 'postprocessing-vendor',
              test: /node_modules[\\/](postprocessing|@react-three[\\/]postprocessing)[\\/]/,
              priority: 30,
            },
            {
              name: 'r3f-vendor',
              test: /node_modules[\\/]@react-three[\\/]/,
              priority: 20,
            },
            {
              name: 'react-vendor',
              test: /node_modules[\\/](react|react-dom|scheduler|zustand)[\\/]/,
              priority: 20,
            },
          ],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
});
