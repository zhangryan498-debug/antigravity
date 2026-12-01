// U-O7 regression: dev + preview must bind loopback by default; LAN only via
// explicit opt-in (BUSINESSHUB_DEV_HOST env or Vite CLI --host). Proxy preserved.
// Hermetic: every probe runs the real vite.config.ts inside a bounded child
// process whose cwd is a fixture-owned temporary root, so developer .env files
// and the developer environment can never influence a probe. m1-check probes
// resolve config only and never listen (dedicated check ports stay untouched).
import { afterEach, describe, expect, it } from 'vitest'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const runner = resolve(appDir, 'test', 'helpers', 'vite-probe.mjs')
const OPT_IN = 'BUSINESSHUB_DEV_HOST'
const PROXY_VAR = 'VITE_API_PROXY_TARGET'
const HOSTILE_HOST = '127.0.0.2'
const HOSTILE_PROXY = 'http://127.0.0.1:43299'

interface ProbeRequest {
  command: 'config' | 'dev' | 'preview'
  mode?: string
  listen?: boolean
  env?: Record<string, string>
  inline?: Record<string, unknown>
  files?: Record<string, string>
}

interface ProbeResult {
  host: string | boolean
  previewHost: string | boolean
  proxy: { target?: string; changeOrigin?: boolean } | null
  previewProxy: { target?: string; changeOrigin?: boolean } | null
  envDir: string | false
  port: number
  address: string | null
  listening: boolean
}

const owned: Array<{ child: ChildProcess; dir: string }> = []

function childEnv(extra: Record<string, string>, home: string): Record<string, string> {
  const env: Record<string, string> = { CI: 'true', HOME: home, USERPROFILE: home }
  for (const key of ['PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'TEMP', 'TMP']) {
    const value = process.env[key]
    if (value !== undefined) env[key] = value
  }
  return { ...env, ...extra }
}

async function probe(req: ProbeRequest): Promise<ProbeResult> {
  const dir = await mkdtemp(join(tmpdir(), 'uo7-probe-'))
  await mkdir(join(dir, 'dist'), { recursive: true })
  await writeFile(join(dir, 'index.html'), '<!doctype html><html><body>uo7 probe</body></html>\n')
  await writeFile(join(dir, 'dist', 'index.html'), '<!doctype html><html><body>uo7 probe</body></html>\n')
  for (const [name, content] of Object.entries(req.files ?? {})) {
    await writeFile(join(dir, name), content)
  }
  const child = spawn(
    process.execPath,
    [runner, JSON.stringify({ appDir, command: req.command, mode: req.mode, listen: req.listen, env: req.env, inline: req.inline })],
    { cwd: dir, env: childEnv(req.env ?? {}, dir), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  owned.push({ child, dir })
  let stdout = ''
  let stderr = ''
  child.stdout?.on('data', (chunk) => { stdout += String(chunk) })
  child.stderr?.on('data', (chunk) => { stderr += String(chunk) })
  const code = await new Promise<number | null>((resolveExit, rejectExit) => {
    const timer = setTimeout(() => rejectExit(new Error('probe child timed out: ' + stderr)), 60000)
    child.on('error', (err) => { clearTimeout(timer); rejectExit(err) })
    child.on('exit', (c) => { clearTimeout(timer); resolveExit(c) })
  })
  if (code !== 0) throw new Error('probe child exit ' + code + ': ' + stderr)
  return JSON.parse(stdout) as ProbeResult
}

afterEach(async () => {
  // Close only fixture-owned children (and their vite/esbuild descendants) and
  // temporary roots. On Windows a lingering descendant keeps the cwd locked,
  // so reap the owned tree first and retry the removal briefly.
  for (const { child, dir } of owned.splice(0)) {
    if (child.exitCode === null && !child.killed) child.kill('SIGKILL')
    if (process.platform === 'win32' && child.pid !== undefined) {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await rm(dir, { recursive: true, force: true })
        break
      } catch {
        // transient Windows lock; retry after a short pause
        await new Promise((r) => setTimeout(r, 200))
      }
    }
  }
})

describe('U-O7 localhost dev defaults (hermetic probes)', () => {
  it('dev and preview config bind 127.0.0.1 by default and read only the probe cwd', async () => {
    const res = await probe({ command: 'config' })
    expect(res.host).toBe('127.0.0.1')
    expect(res.previewHost).toBe('127.0.0.1')
    expect(res.envDir).not.toBe(false)
    expect(res.listening).toBe(false)
  }, 60000)

  it('live dev listener is loopback-only by default', async () => {
    const res = await probe({ command: 'dev', listen: true })
    expect(res.listening).toBe(true)
    expect(res.address).toBe('127.0.0.1')
  }, 60000)

  it('live preview listener is loopback-only by default', async () => {
    const res = await probe({ command: 'preview' })
    expect(res.listening).toBe(true)
    expect(res.address).toBe('127.0.0.1')
  }, 60000)

  it('live dev listener honors BUSINESSHUB_DEV_HOST from the probe cwd env file', async () => {
    const res = await probe({
      command: 'dev',
      listen: true,
      files: { '.env.development.local': OPT_IN + '=0.0.0.0\n' },
    })
    expect(res.address).toBe('0.0.0.0')
  }, 60000)

  it('explicit process env opt-in exposes LAN for dev and preview', async () => {
    const res = await probe({ command: 'config', env: { [OPT_IN]: '0.0.0.0' } })
    expect(res.host).toBe('0.0.0.0')
    expect(res.previewHost).toBe('0.0.0.0')
  }, 60000)

  it('Vite CLI --host override still wins over the loopback default', async () => {
    const dev = await probe({ command: 'config', inline: { server: { host: true } } })
    expect(dev.host).toBe(true)
    const pre = await probe({ command: 'config', inline: { preview: { host: '0.0.0.0' } } })
    expect(pre.previewHost).toBe('0.0.0.0')
  }, 60000)

  it('api proxy target and changeOrigin are preserved by default', async () => {
    const res = await probe({ command: 'config' })
    expect(res.proxy).toMatchObject({ target: 'http://127.0.0.1:4180', changeOrigin: true })
    expect(res.previewProxy).toMatchObject({ target: 'http://127.0.0.1:4180', changeOrigin: true })
  }, 60000)

  it('ordinary dev honors an explicit proxy override from its cwd', async () => {
    const res = await probe({
      command: 'config',
      files: { '.env.development.local': PROXY_VAR + '=' + HOSTILE_PROXY + '\n' },
    })
    expect(res.proxy).toMatchObject({ target: HOSTILE_PROXY })
    expect(res.previewProxy).toMatchObject({ target: HOSTILE_PROXY })
    expect(res.host).toBe('127.0.0.1')
  }, 60000)

  it('ordinary dev reads the probe cwd env file, never the project directory', async () => {
    const res = await probe({
      command: 'config',
      files: { '.env.development.local': OPT_IN + '=' + HOSTILE_HOST + '\n' },
    })
    expect(res.host).toBe(HOSTILE_HOST)
  }, 60000)

  it('m1-check ignores env files and process env, keeps envDir false and the fixed check proxy', async () => {
    const hostile = OPT_IN + '=' + HOSTILE_HOST + '\n' + PROXY_VAR + '=' + HOSTILE_PROXY + '\n'
    const res = await probe({
      command: 'config',
      mode: 'm1-check',
      env: { [OPT_IN]: HOSTILE_HOST, [PROXY_VAR]: HOSTILE_PROXY },
      files: { '.env': hostile, '.env.m1-check.local': hostile },
    })
    expect(res.host).toBe('127.0.0.1')
    expect(res.previewHost).toBe('127.0.0.1')
    expect(res.envDir).toBe(false)
    expect(res.proxy).toMatchObject({ target: 'http://127.0.0.1:43180', changeOrigin: true })
    expect(res.previewProxy).toMatchObject({ target: 'http://127.0.0.1:43180', changeOrigin: true })
    expect(res.listening).toBe(false)
    expect(res.address).toBe(null)
  }, 60000)
})