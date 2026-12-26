import type { ScheduleEntry } from '../../../shared/contracts'

export const PIXELS_PER_HOUR = 96

export const timeToMinutes = (time: string) => {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

const clockFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const clockDate = (minutes: number) => new Date(2020, 0, 1, 0, minutes)

/** Clock times in the reader's own 12- or 24-hour style. */
export const formatClock = (minutes: number) => clockFormat.format(clockDate(minutes))
export const formatClockRange = (start: string, end: string) =>
  clockFormat.formatRange(clockDate(timeToMinutes(start)), clockDate(timeToMinutes(end)))

export const formatDuration = (minutes: number) => {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours && `${hours}h`, (rest || !hours) && `${rest}m`].filter(Boolean).join(' ')
}

export const addDays = (date: string, days: number) => {
  const next = new Date(`${date}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + days)
  return next.toISOString().slice(0, 10)
}

/** The Monday-to-Sunday week that contains the date. */
export const weekOf = (date: string) => {
  const monday = addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index))
}

export const visibleHourRange = (workdayStart: string, workdayEnd: string, entries: ScheduleEntry[]) => {
  const starts = [timeToMinutes(workdayStart), ...entries.map((entry) => timeToMinutes(entry.start_time))]
  const ends = [timeToMinutes(workdayEnd), ...entries.map((entry) => timeToMinutes(entry.end_time))]
  const startHour = Math.max(0, Math.floor(Math.min(...starts) / 60))
  const endHour = Math.min(24, Math.max(startHour + 1, Math.ceil(Math.max(...ends) / 60)))
  return { startHour, endHour }
}

export const blockPosition = (entry: Pick<ScheduleEntry, 'start_time' | 'end_time'>, startHour: number, pixelsPerHour = PIXELS_PER_HOUR) => {
  const start = timeToMinutes(entry.start_time)
  const end = timeToMinutes(entry.end_time)
  return {
    top: ((start - startHour * 60) / 60) * pixelsPerHour + 1,
    height: Math.max(20, ((end - start) / 60) * pixelsPerHour - 2),
  }
}

/** Unbooked stretches inside the workday, with overlapping entries merged. */
export const freeGaps = (entries: ScheduleEntry[], workdayStart: string, workdayEnd: string) => {
  const dayEnd = timeToMinutes(workdayEnd)
  const gaps: { start: number; end: number }[] = []
  let cursor = timeToMinutes(workdayStart)
  for (const entry of [...entries].sort((a, b) => a.start_time.localeCompare(b.start_time))) {
    const start = Math.min(timeToMinutes(entry.start_time), dayEnd)
    if (start > cursor) gaps.push({ start: cursor, end: start })
    cursor = Math.max(cursor, timeToMinutes(entry.end_time))
  }
  if (cursor < dayEnd) gaps.push({ start: cursor, end: dayEnd })
  return gaps
}
