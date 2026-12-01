import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = mode === 'm1-check' ? {} : loadEnv(mode, '.', '')
  const apiProxyTarget = mode === 'm1-check' ? 'http://127.0.0.1:43180' : env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:4180'

  return {
    envDir: mode === 'm1-check' ? false : undefined,
    plugins: [react()],
    server: {
      port: 4173,
      host: '0.0.0.0',
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
    preview: {
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
  }
})
