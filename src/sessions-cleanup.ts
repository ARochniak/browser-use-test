import type { BrowserUseClient } from 'browser-use-sdk'

export const cleanupSessions = (client: BrowserUseClient) => {
  // Track all created sessions for cleanup
  const activeSessions = new Set<string>()
  console.warn('Session cleanup handler initialized')

  // Cleanup function to stop all active sessions
  const cleanupSessions = async () => {
    if (!activeSessions.size) {
      console.warn('No active sessions to clean up')

      return
    }

    console.warn(`Cleaning up ${activeSessions.size} active session(s)...`)
    const sessionIds = Array.from(activeSessions)
    await Promise.all(
      sessionIds.map(async sessionId => {
        try {
          // updateSession stops a session and all its running tasks
          console.warn(`Attempting to stop session: ${sessionId}`)
          await client.sessions.updateSession(sessionId, {})
          activeSessions.delete(sessionId)
          console.warn(`Successfully stopped session: ${sessionId}`)
        } catch (error) {
          console.error(`Failed to stop session ${sessionId}:`, error)
        }
      }),
    )
    console.warn(`Cleanup complete. Remaining active sessions: ${activeSessions.size}`)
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
