import type { BrowserUseClient } from 'browser-use-sdk'

export const cleanupSessions = (client: BrowserUseClient) => {
  // Track all created sessions for cleanup
  const activeSessions = new Set<string>()

  // Cleanup function to stop all active sessions
  const cleanupSessions = async () => {
    if (!activeSessions.size) return

    console.warn(`Cleaning up ${activeSessions.size} session(s)...`)
    await Promise.all(
      Array.from(activeSessions).map(async sessionId => {
        try {
          // updateSession stops a session and all its running tasks
          await client.sessions.updateSession(sessionId, {})
          activeSessions.delete(sessionId)
          console.warn(`Stopped session: ${sessionId}`)
        } catch (error) {
          console.error(`Failed to stop session ${sessionId}:`, error)
        }
      }),
    )
  }

  // Register cleanup handlers for various exit scenarios
  const exitHandler = async (signal: string) => {
    console.warn(`Received ${signal}, cleaning up sessions...`)
    await cleanupSessions()
    process.exit(0)
  }

  process.on('SIGINT', () => exitHandler('SIGINT'))
  process.on('SIGTERM', () => exitHandler('SIGTERM'))
  // Note: 'exit' event doesn't support async operations well, so we rely on SIGINT/SIGTERM
  // and handle normal completion at the end of the script

  // Handle uncaught errors
  process.on('uncaughtException', async error => {
    console.error('Uncaught exception:', error)
    await cleanupSessions()
    process.exit(1)
  })

  process.on('unhandledRejection', async reason => {
    console.error('Unhandled rejection:', reason)
    await cleanupSessions()
    process.exit(1)
  })

  return activeSessions
}
