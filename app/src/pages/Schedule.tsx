import { useEffect, useRef, useState } from 'react'
import { Button } from '@mui/material'
import type { ScheduleEntry, Task } from '../../../shared/contracts'
import { scheduleService } from '../services/scheduleService'
import { buildDailyPlan } from '../../../shared/scheduler'
import ScheduleTimeline from '../components/ScheduleTimeline'
import { createFixedEvents } from '../demo'
import { localDate } from '../localDate'
import { addDays, formatDuration, freeGaps, timeToMinutes, weekOf } from './scheduleLayout'
import './Schedule.css'

const formatDate = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...options }).format(new Date(`${date}T00:00:00Z`))

const byStart = (a: ScheduleEntry, b: ScheduleEntry) => a.start_time.localeCompare(b.start_time)
const readClock = () => {
  const now = new Date()
  return { today: localDate(), minutes: now.getHours() * 60 + now.getMinutes() }
}

function useClock() {
  const [clock, setClock] = useState(readClock)
  useEffect(() => {
    const timer = window.setInterval(() => setClock(readClock()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  return clock
}

export default function Schedule({ demoTasks }: { demoTasks?: Task[] }) {
  const clock = useClock()
  const [date, setDate] = useState(localDate)
  const [start, setStart] = useState('09:00')
  const [end, setEnd] = useState('17:00')
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const isDemo = Boolean(demoTasks)
  const [entries, setEntries] = useState<ScheduleEntry[]>(() => isDemo ? createFixedEvents(date, timezone) : [])
  const [unscheduled, setUnscheduled] = useState<Task[] | null>(null)
  const [loading, setLoading] = useState(!isDemo)
  const [planning, setPlanning] = useState(false)
  const [error, setError] = useState('')
  const visibleDate = useRef(date)

  useEffect(() => {
    let active = true
    visibleDate.current = date
    setError(''); setUnscheduled(null)
    if (isDemo) {
      setEntries(createFixedEvents(date, timezone))
      return
    }
    setEntries([]); setLoading(true)
    scheduleService.getDay(date)
      .then((day) => { if (active) setEntries(day) })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'Could not load the schedule') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [date, isDemo, timezone])

  const plan = async () => {
    setError('')
    if (start >= end) { setError('The day has to end after it starts.'); return }
    setPlanning(true)
    try {
      if (demoTasks) {
        const fixed = entries.filter((entry) => entry.locked)
        const { planned, unscheduled } = buildDailyPlan(demoTasks, fixed, date, start, end)
        const blocks = planned.map(({ task, start_time, end_time }): ScheduleEntry => ({
          id: task.id, owner_id: 'demo', task_id: task.id, title: task.title,
          scheduled_date: date, start_time, end_time, timezone, locked: 0, source: 'local',
          external_calendar_id: null, external_event_id: null, external_etag: null,
          sync_status: 'local', last_synced_at: null, created_at: task.created_at, updated_at: task.updated_at,
        }))
        setEntries([...fixed, ...blocks].sort(byStart)); setUnscheduled(unscheduled)
        return
      }
      const result = await scheduleService.planDay({ date, timezone, workday_start: start, workday_end: end })
      if (visibleDate.current !== date) return
      setEntries(result.entries); setUnscheduled(result.unscheduled)
    } catch (err) {
      if (visibleDate.current === date) setError(err instanceof Error ? err.message : 'Could not plan the day')
    } finally { setPlanning(false) }
  }

  const remove = async (entry: ScheduleEntry) => {
    try {
      if (!isDemo) await scheduleService.delete(entry.id)
      setEntries((current) => current.filter((item) => item.id !== entry.id))
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not remove the block') }
  }

  const isToday = date === clock.today
  const dayLength = Math.max(0, timeToMinutes(end) - timeToMinutes(start))
  const gaps = dayLength ? freeGaps(entries, start, end) : []
  const free = gaps.reduce((total, gap) => total + gap.end - gap.start, 0)
  const longestGap = Math.max(0, ...gaps.map((gap) => gap.end - gap.start))
  const current = isToday ? entries.find((entry) =>
    timeToMinutes(entry.start_time) <= clock.minutes && timeToMinutes(entry.end_time) > clock.minutes) : undefined

  return (
    <div className='planner'>
      <header className='planner-header'>
        <h1><span>{formatDate(date, { weekday: 'long' })}</span> {formatDate(date, { day: 'numeric', month: 'long' })}</h1>
        <div className='planner-jump'>
          {!isToday && <button type='button' onClick={() => setDate(clock.today)}>Back to today</button>}
          <input type='date' aria-label='Go to date' value={date} onChange={(event) => { if (event.target.value) setDate(event.target.value) }} />
        </div>
      </header>

      <nav className='planner-week' aria-label='Week'>
        <button type='button' aria-label='Previous week' onClick={() => setDate(addDays(date, -7))}>‹</button>
        {weekOf(date).map((day) => (
          <button type='button' key={day} className='planner-day' aria-pressed={day === date} data-today={day === clock.today || undefined}
            aria-label={formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' }) + (day === clock.today ? ', today' : '')} onClick={() => setDate(day)}>
            <span>{formatDate(day, { weekday: 'short' })}</span>
            <strong>{formatDate(day, { day: 'numeric' })}</strong>
          </button>
        ))}
        <button type='button' aria-label='Next week' onClick={() => setDate(addDays(date, 7))}>›</button>
      </nav>

      {error && <p className='planner-error' role='alert'>{error}</p>}

      <div className='planner-body'>
        <ScheduleTimeline entries={entries} loading={loading} workdayStart={start} workdayEnd={end}
          now={isToday ? clock.minutes : null} onRemove={(entry) => void remove(entry)} />

        <aside className='planner-rail' aria-label='Day summary'>
          <div className='planner-hours'>
            <label>Day starts <input type='time' value={start} step={900} onChange={(event) => { if (event.target.value) setStart(event.target.value) }} /></label>
            <label>Day ends <input type='time' value={end} step={900} onChange={(event) => { if (event.target.value) setEnd(event.target.value) }} /></label>
          </div>
          <Button variant='contained' size='large' fullWidth onClick={() => void plan()} disabled={planning || loading}>
            {planning ? 'Planning…' : unscheduled ? 'Plan again' : 'Plan my day'}
          </Button>

          <section className='planner-capacity' role='status'>
            <p><strong>{formatDuration(free)}</strong> free of {formatDuration(dayLength)}</p>
            <div className='planner-meter' aria-hidden='true'><span style={{ width: `${dayLength ? 100 - (free / dayLength) * 100 : 0}%` }} /></div>
            {current && <p className='planner-current'>Now: {current.title}, {formatDuration(timeToMinutes(current.end_time) - clock.minutes)} left</p>}
          </section>

          {unscheduled === null ? (
            <p className='planner-hint'>Planning places your open tasks around fixed events, overdue and high priority first.</p>
          ) : unscheduled.length === 0 ? (
            <p className='planner-hint'>Every open task fits.</p>
          ) : (
            <section className='planner-overflow'>
              <h2>Didn’t fit</h2>
              <p>The longest gap left is {formatDuration(longestGap)}.</p>
              <ul>{unscheduled.map((task) => (
                <li key={task.id}><span>{task.title}</span><span>{formatDuration(task.estimated_duration || 60)}</span></li>
              ))}</ul>
            </section>
          )}
          <p className='planner-zone'>Times in {timezone.replaceAll('_', ' ')}</p>
        </aside>
      </div>
    </div>
  )
}
