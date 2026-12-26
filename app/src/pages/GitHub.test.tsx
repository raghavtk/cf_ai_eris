import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import GitHub from './GitHub'
import { githubService } from '../services/githubService'
import { taskService } from '../services/taskService'
import { createDemoDashboard } from '../demoGitHub'

vi.mock('../services/githubService', () => ({
  githubService: {
    config: vi.fn(), connections: vi.fn(), dashboard: vi.fn(), pending: vi.fn(),
  },
}))

vi.mock('../services/taskService', () => ({ taskService: { getAll: vi.fn(), create: vi.fn() } }))

const service = vi.mocked(githubService)
const tasks = vi.mocked(taskService)

describe('GitHub dashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.history.replaceState({}, '', '/github')
    service.config.mockResolvedValue({ install_url: 'https://github.com/apps/eris/installations/new', personal_projects_available: true })
    service.connections.mockResolvedValue({ connections: [] })
    tasks.getAll.mockResolvedValue([])
    service.dashboard.mockResolvedValue({ items: [], milestones: [], projects: [], labels: [] })
  })

  it('starts in personal context and switches to work only when selected', async () => {
    render(<GitHub />)
    expect(await screen.findByText('Engineering inbox')).toBeInTheDocument()
    expect(service.dashboard).toHaveBeenCalledWith('personal')
    fireEvent.click(screen.getByRole('button', { name: 'Work' }))
    await waitFor(() => expect(service.dashboard).toHaveBeenCalledWith('work'))
    expect(screen.getByRole('button', { name: 'Work' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('keeps the combined view an explicit choice', async () => {
    render(<GitHub />)
    await screen.findByText('Engineering inbox')
    fireEvent.click(screen.getByRole('button', { name: 'All accounts' }))
    await waitFor(() => expect(service.dashboard).toHaveBeenCalledWith('all'))
  })

  it('shows where each item lives and narrows the inbox to one repository', async () => {
    const [review, , , draft] = createDemoDashboard().items
    service.connections.mockResolvedValue({ connections: [{ id: 'demo', context: 'personal', status: 'ready' } as never] })
    service.dashboard.mockResolvedValue({ items: [review, draft], milestones: [], projects: [], labels: [] })
    render(<GitHub />)
    const row = (await screen.findByText(review.title)).closest('.github-item')
    expect(row).toHaveTextContent('sample/orbit-api #48')
    expect(row).toHaveTextContent(review.head_ref!)
    expect(screen.getByText('Draft PR')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Repository'), { target: { value: 'sample/orbit-web' } })
    expect(screen.queryByText(review.title)).toBeNull()
    expect(screen.getByText(draft.title)).toBeInTheDocument()
  })

  it('adds an item to tasks once and recognizes items that are already tracked', async () => {
    const [review, assigned] = createDemoDashboard().items
    service.connections.mockResolvedValue({ connections: [{ id: 'demo', context: 'personal', status: 'ready' } as never] })
    service.dashboard.mockResolvedValue({ items: [review, assigned], milestones: [], projects: [], labels: [] })
    tasks.getAll.mockResolvedValue([{ description: `sample/orbit-api #41\n${assigned.html_url}` } as never])
    tasks.create.mockImplementation(async (input) => ({ ...input, id: 'new', created_at: '', updated_at: '' }))
    render(<GitHub />)
    expect(await screen.findByText('In tasks')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: `Add ${review.title} to tasks` }))
    await waitFor(() => expect(screen.getAllByText('In tasks')).toHaveLength(2))
    expect(tasks.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      title: `Review: ${review.title}`, priority: 'high', estimated_duration: 30, description: expect.stringContaining(review.html_url),
    }))
  })
})
