import { describe, expect, it } from 'vitest'
import type { ScheduleEntry } from '../../../shared/contracts'
import { addDays, blockPosition, formatDuration, freeGaps, visibleHourRange, weekOf } from './scheduleLayout'

const entry = (id: string, start_time: string, end_time: string): ScheduleEntry => ({
  id, owner_id: 'local-dev', task_id: null, title: id, scheduled_date: '2026-08-27', start_time, end_time,
  timezone: 'America/New_York', locked: 0, source: 'local', external_calendar_id: null,
  external_event_id: null, external_etag: null, sync_status: 'local', last_synced_at: null,
  created_at: '', updated_at: '',
})

describe('schedule timeline layout', () => {
  it('expands beyond work hours for early and late calendar events', () => {
    expect(visibleHourRange('09:00', '17:00', [entry('early', '06:30', '07:00'), entry('late', '21:00', '22:15')]))
      .toEqual({ startHour: 6, endHour: 23 })
  })

  it('never lets consecutive quarter-hour blocks overlap', () => {
    const first = blockPosition(entry('first', '09:00', '09:15'), 9)
    const second = blockPosition(entry('second', '09:15', '09:30'), 9)
    expect(first.top + first.height).toBeLessThanOrEqual(second.top)
  })

  it('finds free time around overlapping and out-of-hours entries', () => {
    const entries = [entry('late', '16:30', '18:00'), entry('a', '10:00', '11:00'), entry('b', '10:30', '11:30'), entry('early', '07:00', '09:15')]
    expect(freeGaps(entries, '09:00', '17:00')).toEqual([{ start: 555, end: 600 }, { start: 690, end: 990 }])
    expect(freeGaps([], '09:00', '10:00')).toEqual([{ start: 540, end: 600 }])
  })

  it('builds Monday-first weeks across month, year, and daylight-saving boundaries', () => {
    expect(weekOf('2027-01-03')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'])
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01')
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02')
  })

  it('formats durations without empty units', () => {
    expect([0, 45, 60, 95].map(formatDuration)).toEqual(['0m', '45m', '1h', '1h 35m'])
  })
})
