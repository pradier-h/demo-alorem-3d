import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const root = import.meta.dirname;

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    rolldownOptions: {
      input: {
        index: resolve(root, 'index.html'),
        embed: resolve(root, 'embed.html'),
        'fiche-produit': resolve(root, 'fiche-produit.html'),
        'alorem-viewer': resolve(root, 'src/element.js'),
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === 'alorem-viewer' ? 'alorem-viewer.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
});
