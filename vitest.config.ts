import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['tests/e2e/**', 'node_modules/**', 'dist/**'],
    testTimeout: 20000,
    hookTimeout: 20000,
    coverage: {
      provider: 'v8',
      reportsDirectory: './tests/reports/coverage',
      reporter: ['text', 'json-summary', 'html'],
      include: [
        'src/schemas/**/*.ts',
        'src/utils/**/*.ts',
        'src/services/**/*.ts',
        'src/components/ProtectedRoute.tsx',
        'src/context/AuthContext.tsx',
        'src/pages/LoginPage.tsx',
        'src/pages/RegisterPage.tsx',
        'server.ts',
      ],
      exclude: ['src/types.ts', '**/*.d.ts'],
    },
  },
});
