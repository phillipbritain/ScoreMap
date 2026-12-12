import { once } from 'node:events'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { parseCLI, type TestProject } from 'vitest/node'

// Full browser runs in neighboring worktrees can starve one another's animation frames.
// The OS releases the loopback port even if a test process is killed.
export default async function setup(project: TestProject) {
  if (project.vitest.config.watch || project.vitest.config.testNamePattern) return
  // Leave focused file reruns free to run while a full suite is busy.
  if (parseCLI(['vitest', ...process.argv.slice(2)]).filter.length) return

  const lock = createServer((socket) => socket.destroy())
  const port = 42731
  const deadline = Date.now() + 10 * 60_000
  let waiting = false
  for (;;) {
    try {
      lock.listen(port, '127.0.0.1')
      await once(lock, 'listening')
      return () => { lock.close() }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error
      if (Date.now() >= deadline) throw new Error(`Timed out waiting for the ScoreMap browser tests on port ${port}`)
      if (!waiting) console.log('Waiting for another ScoreMap browser test run to finish…')
      waiting = true
      await delay(1000)
    }
  }
}
