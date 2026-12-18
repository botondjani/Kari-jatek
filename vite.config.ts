import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // Két oldal: a játék és a telefonos kontroller
  build: { rollupOptions: { input: { main: 'index.html', phone: 'phone.html' } } },
});
