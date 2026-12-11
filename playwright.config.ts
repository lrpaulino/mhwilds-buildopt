import { defineConfig, devices } from '@playwright/test';

const PORT = 4180;

// Testes de ponta a ponta no build de produção (npm run build + vite preview)
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // O service worker cachearia builds antigos entre execuções
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects: [
    // Cada projeto roda só os testes do seu layout (tags nos describe)
    {
      name: 'desktop',
      grep: /@desktop/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } },
    },
    { name: 'mobile', grep: /@mobile/, use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
