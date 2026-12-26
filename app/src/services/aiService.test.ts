import { afterEach, expect, it, vi } from 'vitest'
import { localDate } from '../localDate'
import { aiService } from './aiService'

afterEach(() => vi.restoreAllMocks())

it('sends the local calendar date, so relative due dates match the user’s day', async () => {
  const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ parsed: { title: 'Call the dentist' } }))
  await aiService.parseTask('Call the dentist tomorrow', 'session')
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({ input: 'Call the dentist tomorrow', sessionId: 'session', today: localDate() })
})
