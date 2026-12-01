import type { ChildProcess } from 'node:child_process'
import { rm } from 'node:fs/promises'

export interface OwnedProbe {
  child: Pick<ChildProcess, 'exitCode' | 'signalCode' | 'kill'>
  closed: Promise<void>
  dir: string
}

// Keep the ChildProcess handle: never send a command to an exited numeric PID.
export async function cleanupProbe(
  owned: OwnedProbe,
  remove = (dir: string) => rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }),
) {
  if (owned.child.exitCode === null && owned.child.signalCode === null) {
    owned.child.kill('SIGKILL')
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      owned.closed,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('probe did not close after termination')), 5000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
  // Node retries Windows sharing violations; exhaustion must fail the test.
  await remove(owned.dir)
}
