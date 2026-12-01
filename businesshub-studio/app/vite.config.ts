import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// U-O7: dev and preview bind loopback by default. LAN exposure is explicit
// opt-in via BUSINESSHUB_DEV_HOST (e.g. 0.0.0.0) or the Vite CLI (--host).
// The ordinary test run and the unified check each use their own local API.
export default defineConfig(({ mode }) => {
  const isolated = mode === 'm1-check' || mode === 'm1-test'
  const env = isolated ? {} : loadEnv(mode, '.', '')
  const apiProxyTarget = isolated
    ? `http://127.0.0.1:${mode === 'm1-check' ? 43180 : 43181}`
    : env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:4180'
  const devHost = isolated ? '127.0.0.1' : env.BUSINESSHUB_DEV_HOST || '127.0.0.1'

  return {
    envDir: isolated ? false : undefined,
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
