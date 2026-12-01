import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { cleanupProbe, type OwnedProbe } from './helpers/probe-cleanup'

describe('U-O7 fixture cleanup', () => {
  it('successful exit waits for close without any subsequent termination', async () => {
    const calls: string[] = []
    let close!: () => void
    const owned: OwnedProbe = {
      child: { exitCode: 0, signalCode: null, kill: vi.fn(() => { calls.push('kill'); return true }) },
      closed: new Promise<void>(resolve => { close = resolve }),
      dir: 'synthetic-owned-root',
    }
    const cleanup = cleanupProbe(owned, async () => { calls.push('remove') })
    expect(calls).toEqual([])
    close()
    await cleanup
    expect(calls).toEqual(['remove'])
    expect(owned.child.kill).not.toHaveBeenCalled()
  })

  it('an already signalled child is not terminated again', async () => {
    const child = { exitCode: null, signalCode: 'SIGTERM' as const, kill: vi.fn(() => true) }
    await cleanupProbe({ child, closed: Promise.resolve(), dir: 'synthetic-owned-root' }, async () => {})
    expect(child.kill).not.toHaveBeenCalled()
  })

  it('cleans a live timed-out fixture using its handle and waits for close before removal', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'uo7-timeout-'))
    const child = spawn(process.execPath, ['-e', 'process.stdout.write("ready"); setInterval(() => {}, 1000)'], {
      cwd: dir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    })
    const closed = new Promise<void>(resolve => { child.once('close', () => resolve()) })
    try {
      await once(child.stdout!, 'data')
      expect(child.exitCode).toBe(null)
      const kill = vi.spyOn(child, 'kill')
      await cleanupProbe({ child, closed, dir }, async path => {
        expect(child.exitCode !== null || child.signalCode !== null).toBe(true)
        await rm(path, { recursive: true, force: true })
      })
      expect(kill).toHaveBeenCalledExactlyOnceWith('SIGKILL')
      await expect(stat(dir)).rejects.toMatchObject({ code: 'ENOENT' })
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
      await closed
      await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 })
    }
  }, 10000)

  it('reports final directory removal errors', async () => {
    const error = Object.assign(new Error('synthetic exhausted sharing violation'), { code: 'EBUSY' })
    const child = { exitCode: 0, signalCode: null, kill: vi.fn(() => true) }
    await expect(cleanupProbe(
      { child, closed: Promise.resolve(), dir: 'synthetic-owned-root' },
      async () => { throw error },
    )).rejects.toBe(error)
    expect(child.kill).not.toHaveBeenCalled()
  })
})
