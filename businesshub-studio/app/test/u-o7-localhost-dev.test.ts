// U-O7 regression: dev + preview must bind loopback by default; LAN only via
// explicit opt-in (BUSINESSHUB_DEV_HOST env or Vite CLI --host). Proxy preserved.
import { afterEach, describe, expect, it } from 'vitest'
import { createServer, preview, resolveConfig } from 'vite'
import type { PreviewServer, ViteDevServer } from 'vite'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AddressInfo } from 'node:net'

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const configFile = resolve(appDir, 'vite.config.ts')
const OPT_IN = 'BUSINESSHUB_DEV_HOST'
const PROXY_VAR = 'VITE_API_PROXY_TARGET'

const opened: Array<ViteDevServer | PreviewServer> = []
const savedEnv: Record<string, string | undefined> = {}

function setEnv(name: string, value: string | undefined) {
  if (!(name in savedEnv)) savedEnv[name] = process.env[name]
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

afterEach(async () => {
  for (const s of opened.splice(0)) await s.close()
  for (const [name, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
  for (const key of Object.keys(savedEnv)) delete savedEnv[key]
})

async function resolved(command: 'serve' | 'build', inline: Record<string, unknown> = {}) {
  return resolveConfig({ configFile, ...inline }, command)
}

function boundAddress(server: ViteDevServer | PreviewServer): string {
  const addr = server.httpServer?.address() as AddressInfo | null
  return addr ? addr.address : 'not-listening'
}

describe('U-O7 localhost dev defaults', () => {
  it('dev server config binds 127.0.0.1 by default', async () => {
    setEnv(OPT_IN, undefined)
    const config = await resolved('serve')
    expect(config.server.host).toBe('127.0.0.1')
  })

  it('preview config binds 127.0.0.1 by default', async () => {
    setEnv(OPT_IN, undefined)
    const config = await resolved('serve')
    expect(config.preview.host).toBe('127.0.0.1')
  })

  it('explicit BUSINESSHUB_DEV_HOST opt-in exposes LAN for dev and preview', async () => {
    setEnv(OPT_IN, '0.0.0.0')
    const config = await resolved('serve')
    expect(config.server.host).toBe('0.0.0.0')
    expect(config.preview.host).toBe('0.0.0.0')
  })

  it('Vite CLI --host override still wins over the loopback default', async () => {
    setEnv(OPT_IN, undefined)
    const dev = await resolved('serve', { server: { host: true } })
    expect(dev.server.host).toBe(true)
    const pre = await resolved('serve', { preview: { host: '0.0.0.0' } })
    expect(pre.preview.host).toBe('0.0.0.0')
  })

  it('api proxy target and changeOrigin are preserved', async () => {
    setEnv(OPT_IN, undefined)
    setEnv(PROXY_VAR, undefined)
    const def = await resolved('serve')
    expect(def.server.proxy?.['/api']).toMatchObject({
      target: 'http://127.0.0.1:4180',
      changeOrigin: true,
    })
    expect(def.preview.proxy?.['/api']).toMatchObject({
      target: 'http://127.0.0.1:4180',
      changeOrigin: true,
    })
    setEnv(PROXY_VAR, 'http://127.0.0.1:9999')
    const custom = await resolved('serve')
    expect(custom.server.proxy?.['/api']).toMatchObject({ target: 'http://127.0.0.1:9999' })
    expect(custom.preview.proxy?.['/api']).toMatchObject({ target: 'http://127.0.0.1:9999' })
  })

  it('live dev listener is loopback-only by default', async () => {
    setEnv(OPT_IN, undefined)
    const server = await createServer({ configFile, server: { port: 0 }, logLevel: 'silent' })
    opened.push(server)
    await server.listen()
    expect(boundAddress(server)).toBe('127.0.0.1')
  }, 30000)

  it('live dev listener honors the explicit LAN opt-in', async () => {
    setEnv(OPT_IN, '0.0.0.0')
    const server = await createServer({ configFile, server: { port: 0 }, logLevel: 'silent' })
    opened.push(server)
    await server.listen()
    expect(boundAddress(server)).toBe('0.0.0.0')
  }, 30000)

  it('live preview listener is loopback-only by default', async () => {
    setEnv(OPT_IN, undefined)
    // Vite 6 preview() returns an already-listening server.
    const server = await preview({ configFile, preview: { port: 0 }, logLevel: 'silent' })
    opened.push(server)
    expect(boundAddress(server)).toBe('127.0.0.1')
  }, 30000)
})