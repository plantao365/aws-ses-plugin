import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { federation } from '@module-federation/vite';
import { fileURLToPath } from 'node:url';

// PLUGIN_ID e PLUGIN_VERSION vêm do `plantao-plugin build`; os assets são servidos pela API.
const id = process.env.PLUGIN_ID ?? 'aws-ses';
const version = process.env.PLUGIN_VERSION ?? '0.0.0';

export default defineConfig({
  // `root` absoluto: sem isso o Module Federation não usa o React singleton do host.
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: `/plugins-assets/${id}/${version}/web/`,
  plugins: [
    react(),
    federation({
      name: 'plugin_aws_ses',
      filename: 'remoteEntry.js',
      exposes: { './web': './index.tsx' },
      shared: {
        react: { singleton: true },
        'react-dom': { singleton: true },
        'react-router': { singleton: true },
        '@plantao365/web-sdk': { singleton: true },
      },
      dts: false,
    }),
  ],
  build: {
    target: 'esnext',
    outDir: '../dist/web',
    emptyOutDir: true,
    rollupOptions: {
      // Nomes curtos: o kernel limita o caminho a 200.
      output: { chunkFileNames: 'assets/[hash].js', assetFileNames: 'assets/[hash][extname]' },
    },
  },
});
