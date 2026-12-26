import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { createInterface } from 'node:readline'

export async function freePort() {
  const server = createServer().listen(0)
  await once(server, 'listening')
  const { port } = server.address() as { port: number }
  server.close()
  return port
}

/** Runs the server as its own process, configured only by its environment. */
export async function startServerProcess(env: Record<string, string>) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/server/main.ts'], {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const exited = once(child, 'exit')

  const listening = new Promise<void>((resolve) => {
    createInterface(child.stdout).on('line', (line) => line.startsWith('Taskboard is running') && resolve())
  })
  await Promise.race([
    listening,
    exited.then(([code]) => Promise.reject(new Error(`The server stopped with exit code ${code}`))),
  ])

  return {
    async stop() {
      child.kill('SIGTERM')
      const [code] = await exited
      return code as number | null
    },
  }
}
