import { BrowserUseClient } from 'browser-use-sdk'
import z from 'zod'

const config = z
  .object({
    BROWSER_USE_API_KEY: z.string(),
    REDDIT_PROFILE_ID: z.string(),
    REDDIT_USERNAME: z.string(),
    REDDIT_PASSWORD: z.string(),
  })
  .parse(process.env)

const client = new BrowserUseClient({
  apiKey: config.BROWSER_USE_API_KEY,
})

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

const redditProfile = await client.profiles.getProfile(config.REDDIT_PROFILE_ID)

if (!redditProfile) {
  console.error('Reddit profile not found')

  process.exit(1)
}

// Pre-configure profile with logins
async function warmUpProfile() {
  const session = await client.sessions.createSession({ profileId: redditProfile.id })
  activeSessions.add(session.id)

  const loginTask = await client.tasks.createTask({
    sessionId: session.id,
    task: 'Log into Reddit',
    startUrl: 'https://www.reddit.com/login/',
    secrets: {
      REDDIT_USERNAME: config.REDDIT_USERNAME,
      REDDIT_PASSWORD: config.REDDIT_PASSWORD,
    },
    maxSteps: 10,
  })
  await loginTask.complete()

  await client.sessions.updateSession(session.id, {})
  activeSessions.delete(session.id)
}

await warmUpProfile()

const redditSession = await client.sessions.createSession({ profileId: redditProfile.id })
activeSessions.add(redditSession.id)

const TaskOutputSchema = z.object({
  threads: z.array(
    z.object({
      title: z.string(),
      url: z.string().url(),
      createdAt: z.iso.date(),
      comments: z.array(
        z.object({
          text: z.string(),
          author: z.string(),
          createdAt: z.string().datetime(),
        }),
      ),
    }),
  ),
})

const task = await client.tasks.createTask({
  task: 'Find threads related to the sustainable fashion lingerie brand. Keep in mind that I plan to jump into the conversation for my brand promotion.',
  sessionId: redditSession.id,
  schema: TaskOutputSchema,
})

const result = await task.complete()
await client.sessions.updateSession(redditSession.id, {})
activeSessions.delete(redditSession.id)
console.warn('Result: ', result)
console.warn('Result parsed: ', result.parsed)
