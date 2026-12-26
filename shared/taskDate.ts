const DAY_MS = 86_400_000

/** Returns the calendar date that starts a string, or undefined if there is no real one. */
export const toTaskDate = (value: unknown): string | undefined => {
  const date = typeof value === 'string' ? value.trim().match(/^\d{4}-\d{2}-\d{2}(?=$|T)/)?.[0] : undefined
  if (!date) return
  const time = Date.parse(`${date}T00:00:00Z`)
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(date) ? date : undefined
}

const weekday = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })

/** Two weeks of dates, so a model can look up a day instead of calculating it. */
export const describeDates = (today: string) => {
  const start = Date.parse(`${today}T00:00:00Z`)
  const days = Array.from({ length: 14 }, (_, index) => new Date(start + (index + 1) * DAY_MS).toISOString().slice(0, 10))
  return `Today is ${weekday(today)}, ${today}. Tomorrow is ${weekday(days[0])}, ${days[0]}. The days after that are ${days.slice(1).map((date) => `${weekday(date)} ${date}`).join(', ')}.`
}
