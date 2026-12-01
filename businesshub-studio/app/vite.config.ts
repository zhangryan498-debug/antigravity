import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const isolated = mode === 'm1-check' || mode === 'm1-test'
  const env = isolated ? {} : loadEnv(mode, '.', '')
  const apiProxyTarget = isolated
    ? `http://127.0.0.1:${mode === 'm1-check' ? 43180 : 43181}`
    : env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:4180'

  return {
    envDir: isolated ? false : undefined,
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
