import { BrowserUseClient } from 'browser-use-sdk'
import z from 'zod'
import { cleanupSessions } from './src/sessions-cleanup.ts'

const config = z
  .object({
    BROWSER_USE_API_KEY: z.string(),
    REDDIT_PROFILE_ID: z.string(),
    REDDIT_USERNAME: z.string(),
    REDDIT_PASSWORD: z.string(),
    PROXY_COUNTRY_CODE: z.enum(['us', 'uk', 'fr', 'it', 'jp', 'au', 'de', 'fi', 'ca', 'in']).optional().default('ca'),
  })
  .parse(process.env)

console.warn('Initializing Browser Use client...')
const client = new BrowserUseClient({
  apiKey: config.BROWSER_USE_API_KEY,
})

console.warn('Setting up session cleanup handlers...')
const activeSessions = cleanupSessions(client)

console.warn(`Fetching Reddit profile with ID: ${config.REDDIT_PROFILE_ID}`)
const redditProfile = await client.profiles.getProfile(config.REDDIT_PROFILE_ID)

if (!redditProfile) {
  console.error('Reddit profile not found')

  process.exit(1)
}

console.warn(`Successfully loaded Reddit profile: ${redditProfile.id}`)

// Pre-configure profile with logins
async function warmUpProfile() {
  console.warn('Starting profile warm-up: creating session and logging into Reddit...')
  console.warn(`Using ${config.PROXY_COUNTRY_CODE.toUpperCase()} proxy to bypass network security blocks...`)
  const session = await client.sessions.createSession({
    profileId: redditProfile.id,
    proxyCountryCode: config.PROXY_COUNTRY_CODE,
  })
  activeSessions.add(session.id)
  console.warn(`Warm-up session created: ${session.id}`)

  console.warn('Creating login task for Reddit authentication...')
  const loginTask = await client.tasks.createTask({
    sessionId: session.id,
    task: 'Log into Reddit. If you encounter a network security block or captcha, wait for it to complete and then continue with the login process.',
    startUrl: 'https://www.reddit.com/login/',
    secrets: {
      REDDIT_USERNAME: config.REDDIT_USERNAME,
      REDDIT_PASSWORD: config.REDDIT_PASSWORD,
    },
    maxSteps: 8, // Increased from 4 to handle security checks and potential captchas
  })
  console.warn(`Login task created: ${loginTask.id}, waiting for completion...`)
  const result = await loginTask.complete()

  await client.sessions.updateSession(session.id, {})
  activeSessions.delete(session.id)
  console.warn('Profile warm-up completed and session cleaned up')

  if (!result.isSuccess) {
    const errorOutput = typeof result.output === 'string' ? result.output : JSON.stringify(result.output, null, 2)
    console.error('Login task failed!')
    console.error('Error output:', errorOutput)

    if (
      errorOutput.toLowerCase().includes('network security block') ||
      errorOutput.toLowerCase().includes('security')
    ) {
      console.error('\n⚠️  Network security block detected!')
      console.error('This may indicate:')
      console.error('  - Reddit detected automated browser activity')
      console.error('  - IP address may be flagged')
      console.error('  - Try using a different proxy country code (uk, ca, de, etc.)')
      console.error('  - Consider warming up the profile manually first')
    }

    return process.exit(1)
  }

  console.warn('Login task completed successfully')
}

await warmUpProfile()

console.warn('Creating main Reddit session for thread search...')
console.warn(`Using ${config.PROXY_COUNTRY_CODE.toUpperCase()} proxy to bypass network security blocks...`)
const redditSession = await client.sessions.createSession({
  profileId: redditProfile.id,
  proxyCountryCode: config.PROXY_COUNTRY_CODE,
})
activeSessions.add(redditSession.id)
console.warn(`Main session created: ${redditSession.id}`)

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

console.warn('Creating task to find Reddit threads about sustainable fashion lingerie...')
const task = await client.tasks.createTask({
  task: 'Find reddit threads related to the sustainable fashion lingerie brand. Keep in mind that I plan to jump into the conversation for my brand promotion.',
  sessionId: redditSession.id,
  schema: TaskOutputSchema,
  startUrl: 'https://www.reddit.com/search/?q=fashion',
  maxSteps: 10,
})
console.warn(`Task created: ${task.id}, starting execution (max ${10} steps)...`)

console.warn('Waiting for task completion...')
const result = await task.complete()
console.warn(`Task ${task.id} completed successfully`)
await client.sessions.updateSession(redditSession.id, {})
activeSessions.delete(redditSession.id)
console.warn('Main session cleaned up')
console.warn('Result: ', result)
console.warn('Result parsed: ', result.parsed)
