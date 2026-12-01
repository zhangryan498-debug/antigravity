import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// U-O7: dev and preview bind loopback by default. LAN exposure is explicit
// opt-in via BUSINESSHUB_DEV_HOST (e.g. 0.0.0.0) or the Vite CLI (--host).
// m1-check (Role 1 unified gate) never reads developer env files or env vars;
// the gate itself passes --host/--port/--strictPort on the CLI.
export default defineConfig(({ mode }) => {
  const check = mode === 'm1-check'
  const env = check ? {} : loadEnv(mode, '.', '')
  const apiProxyTarget = check
    ? 'http://127.0.0.1:43180'
    : env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:4180'
  const devHost = check ? '127.0.0.1' : env.BUSINESSHUB_DEV_HOST || '127.0.0.1'

  return {
    envDir: check ? false : undefined,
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
