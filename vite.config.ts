import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(() => {
  const isHmrDisabled =
    process.env.DISABLE_HMR === 'true' || Boolean(process.env.K_SERVICE);

  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        // Monaco ships a vendored sanitizer that npm overrides alone cannot update.
        './dompurify/dompurify.js': 'dompurify',
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // Disable HMR and Vite WebSocket transport when running in the hosted preview
      // reverse-proxy environment (DISABLE_HMR=true or Cloud Run K_SERVICE),
      // while preserving standard HMR in local development.
      hmr: isHmrDisabled ? false : true,
      ...(isHmrDisabled ? { ws: false as const } : {}),
      watch: isHmrDisabled ? null : {},
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:3000',
          changeOrigin: false,
        },
      },
    },
    preview: {
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:3000',
          changeOrigin: false,
        },
      },
    },
  };
});
