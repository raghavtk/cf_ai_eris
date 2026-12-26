import type { CreateTaskInput, Task } from '../../shared/contracts'
import type { GitHubItem } from './services/githubService'

/**
 * Turns a GitHub item into an Eris task. The URL stays in the description: it
 * identifies items that are already tracked, and it makes the Worker's OpenAI
 * guard treat the task as work context that needs consent.
 */
export const taskFromGitHub = (item: GitHubItem, reviewRequested: boolean): CreateTaskInput => ({
  title: `${reviewRequested ? 'Review: ' : ''}${item.title}`.slice(0, 200),
  description: `${item.repository} #${item.number}\n${item.html_url}`,
  priority: reviewRequested || /\b(?:critical|urgent|high|p0|p1)\b/i.test(item.labels_json) ? 'high' : 'medium',
  status: 'pending',
  category: 'work',
  subcategory: 'GitHub',
  due_date: '',
  estimated_duration: reviewRequested ? 30 : 60,
  note: '',
})

export const isTracked = (item: GitHubItem, tasks: Pick<Task, 'description'>[]) =>
  tasks.some((task) => task.description.split('\n').includes(item.html_url))
