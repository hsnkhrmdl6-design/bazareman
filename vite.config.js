import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative paths allow the same build to run from GitHub Pages and Android assets.
export default defineConfig({
  plugins: [react()],
  base: './',
});
