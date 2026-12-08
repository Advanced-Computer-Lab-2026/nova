import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';


const serverEnvPath = resolve(dirname(fileURLToPath(import.meta.url)), '../server/.env');
let configuredServerPort = '5000';
try {
  const portSetting = readFileSync(serverEnvPath, 'utf8').match(/^\s*PORT\s*=\s*["']?(\d+)/m);
  if (portSetting) configuredServerPort = portSetting[1];
} catch {
  // The documented backend default is used when server/.env is absent.
}
const apiTarget = process.env.API_PROXY_TARGET || `http://localhost:${configuredServerPort}`;

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
});
