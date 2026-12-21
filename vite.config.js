import { defineConfig, loadEnv } from 'vite'
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const https = env.TLS_CERT_PATH && env.TLS_KEY_PATH ? { cert: readFileSync(env.TLS_CERT_PATH), key: readFileSync(env.TLS_KEY_PATH) } : undefined;
  const proxy = { '/api': `${https ? 'https' : 'http'}://127.0.0.1:${env.PORT || 3001}` };
  return { plugins: [react()], server: { https, proxy }, preview: { https, proxy } };
})
