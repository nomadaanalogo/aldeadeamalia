// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import cloudflare from '@astrojs/cloudflare';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  site: 'https://aldeadeamalia.com',
  output: 'static',
  adapter: cloudflare({
    imageService: 'compile',
  }),
  // La portada se arma en el servidor (lee las casas de D1): se agrega al sitemap a mano.
  integrations: [react(), sitemap({
      customPages: ['https://aldeadeamalia.com/'],
      filter: (page) => !page.includes('/admin'),
    })],
  vite: {
    plugins: [tailwindcss()],
  },
});
