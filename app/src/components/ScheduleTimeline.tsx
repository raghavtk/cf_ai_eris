import { useMemo } from 'react'
import type { ScheduleEntry } from '../../../shared/contracts'
import { blockPosition, formatClock, formatClockRange, formatDuration, freeGaps, PIXELS_PER_HOUR, timeToMinutes, visibleHourRange } from '../pages/scheduleLayout'

const hourLabel = (hour: number) => new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).format(new Date(2020, 0, 1, hour))
const MIN_LABELLED_GAP = 30

type Props = {
  entries: ScheduleEntry[]
  loading: boolean
  workdayStart: string
  workdayEnd: string
  /** Minutes since midnight when the visible day is today. */
  now: number | null
  onRemove: (entry: ScheduleEntry) => void
}

export default function ScheduleTimeline({ entries, loading, workdayStart, workdayEnd, now, onRemove }: Props) {
  const { startHour, endHour } = useMemo(
    () => visibleHourRange(workdayStart, workdayEnd, entries),
    [workdayStart, workdayEnd, entries],
  )
  const gaps = useMemo(
    () => entries.length ? freeGaps(entries, workdayStart, workdayEnd).filter((gap) => gap.end - gap.start >= MIN_LABELLED_GAP) : [],
    [entries, workdayStart, workdayEnd],
  )
  const hours = Array.from({ length: endHour - startHour + 1 }, (_, index) => startHour + index)
  const offset = (minutes: number) => ((minutes - startHour * 60) / 60) * PIXELS_PER_HOUR
  const nowVisible = now !== null && now >= startHour * 60 && now <= endHour * 60

  return (
    <div className='day-timeline' aria-busy={loading} style={{ height: (endHour - startHour) * PIXELS_PER_HOUR }}>
      <div aria-hidden='true'>
        {hours.map((hour) => (
          <div className='day-hour' key={hour} style={{ top: offset(hour * 60) }}>
            <span>{hour < 24 ? hourLabel(hour) : ''}</span>
          </div>
        ))}
        {gaps.map((gap) => (
          <div className='day-gap' key={gap.start} style={{ top: offset(gap.start), height: offset(gap.end) - offset(gap.start) }}>
            {formatDuration(gap.end - gap.start)} free
          </div>
        ))}
      </div>
      <ol className='day-blocks' aria-label='Scheduled blocks'>
        {entries.map((entry) => {
          const length = timeToMinutes(entry.end_time) - timeToMinutes(entry.start_time)
          const fixed = Boolean(entry.locked) || entry.source !== 'local'
          const state = now === null ? undefined :
            timeToMinutes(entry.end_time) <= now ? 'past' : timeToMinutes(entry.start_time) <= now ? 'current' : undefined
          return (
            <li key={entry.id} className='day-block' style={blockPosition(entry, startHour)}
              data-fixed={fixed || undefined} data-state={state} data-size={length <= 30 ? 'line' : undefined}>
              <span className='day-block-title' title={entry.title}>{entry.title}</span>
              <span className='day-block-time'>
                {formatClockRange(entry.start_time, entry.end_time)}
                {fixed && <span> · {entry.source === 'google' ? 'Google Calendar' : 'Fixed'}</span>}
              </span>
              {!fixed && (
                <button type='button' aria-label={`Remove ${entry.title} from the schedule`} title='Remove' onClick={() => onRemove(entry)}>
                  <svg viewBox='0 0 16 16' width='12' height='12' aria-hidden='true'><path d='M3 3l10 10M13 3L3 13' stroke='currentColor' strokeWidth='1.75' strokeLinecap='round' /></svg>
                </button>
              )}
            </li>
          )
        })}
      </ol>
      {nowVisible && (
        <div className='day-now' style={{ top: offset(now) }}>
          <span><span className='visually-hidden'>Current time </span>{formatClock(now)}</span>
        </div>
      )}
    </div>
  )
}
