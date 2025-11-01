import { BrowserUseClient } from 'browser-use-sdk'
import z from 'zod'
import { cleanupSessions } from './src/sessions-cleanup.ts'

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

const activeSessions = cleanupSessions(client)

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
    maxSteps: 4,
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
  startUrl: 'https://www.reddit.com/search/?q=fashion',
  maxSteps: 10,
})

const result = await task.complete()
await client.sessions.updateSession(redditSession.id, {})
activeSessions.delete(redditSession.id)
console.warn('Result: ', result)
console.warn('Result parsed: ', result.parsed)
