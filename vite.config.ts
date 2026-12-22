import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/scrabble-uk-pwa/',
  plugins: [react()],
});
