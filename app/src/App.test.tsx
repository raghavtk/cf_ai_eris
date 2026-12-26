import { fireEvent, render, screen } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

function openWorkspace(path = '/') {
  window.history.replaceState({}, '', path)
  return render(<BrowserRouter><App /></BrowserRouter>)
}

describe('Eris workspace', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('creates a task from the redesigned form and opens it from the task table', async () => {
    const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected request'))
    openWorkspace('/tasks')
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Outline the project brief' } })
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Estimate (minutes)' }), { target: { value: '25' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }))
    expect(await screen.findByText(/Task created/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'View tasks', exact: true }))
    fireEvent.click(await screen.findByRole('button', { name: 'Outline the project brief' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('25 min')
    expect(request).not.toHaveBeenCalled()
  })

  it('lets a signed-out visitor parse, save, and plan with demo tasks using only the public AI endpoint', async () => {
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ parsed: { title: 'Draft the portfolio case study', estimated_duration: 90 } }))
    const workspace = openWorkspace()

    expect(screen.getByLabelText('Demo workspace')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Estimate time' })).toBeDisabled()
    expect(screen.getByRole('link', { name: 'Owner sign in' })).toHaveAttribute('href', expect.stringContaining('/api/auth/login'))
    fireEvent.click(screen.getByRole('button', { name: /Add a task/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Use example' }))
    expect(screen.getByRole('textbox', { name: 'Task prompt' })).toHaveValue('Draft the portfolio case study in 90 minutes')
    fireEvent.click(screen.getByRole('button', { name: 'Parse task' }))
    expect(await screen.findByText(/Draft the portfolio case study.*90m/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add to demo tasks' }))
    expect(await screen.findByText('Saved "Draft the portfolio case study" to tasks.')).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Task prompt' }), { key: 'Escape' })

    fireEvent.click(await screen.findByRole('link', { name: 'View Tasks' }))
    expect(await screen.findByRole('button', { name: 'Draft the portfolio case study' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Schedule' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Plan my day' }))
    expect(await screen.findByText('Draft the portfolio case study')).toBeInTheDocument()

    workspace.unmount()
    openWorkspace('/view-tasks')
    expect(screen.getByRole('button', { name: 'Review research notes' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Draft the portfolio case study' })).toBeNull()
    expect(request).toHaveBeenCalledExactlyOnceWith('/api/demo/parse-task', expect.objectContaining({
      method: 'POST', credentials: 'omit', body: JSON.stringify({ input: 'Draft the portfolio case study in 90 minutes' }),
    }))
  })

  it('recommends tasks that fit the selected time without an API request', () => {
    const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected request'))
    openWorkspace('/next')
    expect(screen.getByRole('heading', { name: 'What should I do next?' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Review research notes' })).toBeInTheDocument()
    expect(screen.getByText(/Due today/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Prototype the dashboard' })).toBeNull()

    expect(screen.getByRole('radio', { name: '30 min' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: '15 min' }))
    expect(screen.getByRole('radio', { name: '15 min' })).toBeChecked()
    expect(screen.queryByRole('heading', { name: 'Other options' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Review research notes' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Write the weekly recap' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.getByRole('heading', { name: 'No more suggestions in 15 minutes' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByRole('heading', { name: 'Write the weekly recap' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Not now' })).toHaveFocus()
    expect(request).not.toHaveBeenCalled()
  })

  it('uses and labels the local parser when the daily budget is exhausted', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ code: 'demo_daily_limit' }, { status: 429 }))
    openWorkspace()
    fireEvent.click(screen.getByRole('button', { name: /Add a task/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Use example' }))
    fireEvent.click(screen.getByRole('button', { name: 'Parse task' }))
    expect(await screen.findByText(/shared live AI budget is used up/)).toBeInTheDocument()
    expect(screen.getByText(/Draft the portfolio case study.*90m/)).toBeInTheDocument()
  })

  it('serves connector and About routes publicly without private data requests', async () => {
    const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected request'))
    openWorkspace('/github?github_pending=example')
    expect(await screen.findByRole('link', { name: 'Sign in to manage GitHub' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Connections' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Add Retry webhook deliveries with backoff to tasks' }))
    expect(await screen.findByText('In tasks')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'What’s Next' }))
    expect(await screen.findByText('Review: Retry webhook deliveries with backoff')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'About' }))
    expect(await screen.findByRole('heading', { name: 'Inside Eris' })).toBeInTheDocument()
    expect(request).not.toHaveBeenCalled()
  })

  it('loads owner tasks after a verified Access return', async () => {
    const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      switch (new URL(String(input)).pathname) {
        case '/api/auth/session': return Response.json({ authenticated: true, owner: 'owner@example.com' })
        case '/api/tasks': return Response.json([{ id: 'private', title: 'Owner-only task', priority: 'high', estimated_duration: 60 }])
        default: throw new Error('Unexpected request to ' + input)
      }
    })
    openWorkspace('/?access=granted')
    expect(screen.getByLabelText('Demo workspace')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Owner-only task' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Demo workspace')).toBeNull()
    expect(request).toHaveBeenCalledWith(expect.stringContaining('/api/auth/session'), expect.objectContaining({ credentials: 'include' }))
    expect(window.location.search).toBe('')
  })

  it('keeps the demo usable when the Access return cannot be verified', async () => {
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ authenticated: false }))
    openWorkspace('/view-tasks?access=granted')
    expect(await screen.findByText(/Owner access could not be verified/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Review research notes' })).toBeInTheDocument()
    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith(expect.stringContaining('/api/auth/session'), expect.anything())
  })

  it.each([['denied', /couldn’t confirm that sign-in as the workspace owner/], ['unavailable', /isn’t set up on the server/]])('explains a sign-in that came back %s', async (access, message) => {
    const request = vi.spyOn(globalThis, 'fetch')
    openWorkspace(`/?access=${access}`)
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.getByLabelText('Demo workspace')).toBeInTheDocument()
    expect(request).not.toHaveBeenCalled()
    expect(window.location.search).toBe('')
  })

  it('returns to the demo when an owner API request receives a 401', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      new URL(String(input)).pathname === '/api/auth/session'
        ? Response.json({ authenticated: true, owner: 'owner@example.com' })
        : Response.json({ code: 'authentication_required' }, { status: 401 }),
    )
    openWorkspace('/?access=granted')
    expect(await screen.findByText(/Owner access could not be verified/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Review research notes' })).toBeInTheDocument()
  })

  it('plans demo tasks around fixed events and explains what did not fit', async () => {
    openWorkspace('/schedule')
    const blocks = () => screen.getAllByRole('listitem').filter((item) => item.classList.contains('day-block')).map((item) => item.textContent)
    expect(blocks()).toHaveLength(2)
    fireEvent.change(screen.getByLabelText('Day ends'), { target: { value: '12:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Plan my day' }))
    expect(screen.getByRole('heading', { name: 'Didn’t fit' })).toBeInTheDocument()
    expect(screen.getByText('The longest gap left is 1h 30m.')).toBeInTheDocument()
    expect(blocks().map((text) => text?.match(/^[A-Z][a-z ]+/)?.[0])).toEqual(['Review research notes', 'Write the weekly recap', 'Team sync', 'Lunch'])
    expect(screen.queryByRole('button', { name: /Remove Team sync/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Remove Review research notes/ }))
    expect(blocks()).toHaveLength(3)
  })
})
