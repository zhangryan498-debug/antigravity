import { defineConfig } from 'vitest/config'

// Unit tests never load the development Vite config or developer env files.
export default defineConfig({
  envDir: false,
  test: { include: ['src/domain/**/*.test.ts', 'test/**/*.test.ts'] },
})
