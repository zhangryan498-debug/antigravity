import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// U-O7: dev and preview bind loopback by default. LAN exposure is explicit
// opt-in via BUSINESSHUB_DEV_HOST (e.g. 0.0.0.0) or the Vite CLI (--host).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const apiProxyTarget = env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:4180'
  const devHost = env.BUSINESSHUB_DEV_HOST || '127.0.0.1'

  return {
    plugins: [react()],
    server: {
      port: 4173,
      host: devHost,
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
    preview: {
      host: devHost,
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
  }
})