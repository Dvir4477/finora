import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // Each major version is served from its own path (/v1/, /v2/...) and stays online,
  // so lifetime-license customers keep the version they bought.
  const base = env.VITE_APP_BASE || '/v1/';
  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt', // never swap the app under the user mid-entry
        injectRegister: false, // registered in main.tsx, which shows the Update banner
        scope: base,
        manifest: {
          name: 'FINORA', short_name: 'FINORA', lang: 'he', dir: 'rtl',
          description: 'Your Money. Your Control.',
          start_url: base, scope: base, display: 'standalone',
          background_color: '#0B1220', theme_color: '#0B1220',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          navigateFallback: `${base}index.html`,
          // Firebase's reserved pages (/__/auth/handler for Google sign-in, /__/auth/iframe) must reach
          // the network — serving the cached app there opened the dashboard inside the sign-in popup.
          navigateFallbackDenylist: [/^\/__\//],
          globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
        },
      }),
    ],
  };
});
