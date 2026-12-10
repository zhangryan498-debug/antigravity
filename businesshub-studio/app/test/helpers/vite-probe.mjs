// U-O7 fixture-owned probe child. Runs the REAL project vite.config.ts but with
// cwd = a synthetic temporary root, so loadEnv(mode, '.', '') can only read
// fixture env files and the sanitized environment this child was spawned with.
// Never binds fixed/shared ports: listening probes use port 0; config-only
// probes (m1-check) never listen at all.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

async function main() {
  const req = JSON.parse(process.argv[2] ?? '{}')
  for (const [key, value] of Object.entries(req.env ?? {})) process.env[key] = value
  const appDir = resolve(req.appDir)
  const vite = await import(
    pathToFileURL(resolve(appDir, 'node_modules', 'vite', 'dist', 'node', 'index.js')).href
  )
  const base = {
    configFile: resolve(appDir, 'vite.config.ts'),
    root: process.cwd(),
    mode: req.mode ?? 'development',
    logLevel: 'silent',
  }
  const inline = req.inline ?? {}
  let server
  if (req.command === 'preview') {
    // Vite 6 preview() returns an already-listening server.
    server = await vite.preview({ ...base, ...inline, preview: { port: 0, ...(inline.preview ?? {}) } })
  } else {
    const serverInline = req.listen ? { port: 0, ...(inline.server ?? {}) } : (inline.server ?? {})
    server = await vite.createServer({ ...base, ...inline, server: serverInline })
    if (req.listen) await server.listen()
  }
  const addr = server.httpServer?.address()
  const out = {
    host: server.config.server.host,
    previewHost: server.config.preview.host,
    proxy: server.config.server.proxy?.['/api'] ?? null,
    previewProxy: server.config.preview.proxy?.['/api'] ?? null,
    envDir: server.config.envDir,
    port: server.config.server.port,
    address: addr && typeof addr === 'object' ? addr.address : null,
    listening: Boolean(server.httpServer?.listening),
  }
  await server.close()
  process.stdout.write(JSON.stringify(out))
  process.exit(0)
}

main().catch((err) => {
  process.stderr.write(String(err && err.stack ? err.stack : err))
  process.exit(1)
})