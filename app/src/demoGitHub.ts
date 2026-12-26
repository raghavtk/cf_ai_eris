import type { GitHubDashboard, GitHubItem } from './services/githubService'

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

const item = (overrides: Partial<GitHubItem> & Pick<GitHubItem, 'kind' | 'number' | 'title' | 'repository'>): GitHubItem => ({
  html_url: `https://github.com/${overrides.repository}/${overrides.kind === 'issue' ? 'issues' : 'pull'}/${overrides.number}`,
  state: 'open', draft: 0, author_login: 'sample-dev', assignees_json: '[]', requested_reviewers_json: '[]', labels_json: '[]',
  milestone_title: null, review_state: null, head_ref: null, github_created_at: daysAgo(6), github_updated_at: daysAgo(1), sensitive: 0, connection_id: 'demo',
  context: 'personal', github_login: 'sample-dev', ...overrides,
})

/** Synthetic GitHub data for signed-out visitors. The repositories do not exist, so the page never links to them. */
export const createDemoDashboard = (): GitHubDashboard => ({
  items: [
    item({ kind: 'pull_request', number: 48, title: 'Retry webhook deliveries with backoff', repository: 'sample/orbit-api', author_login: 'teammate', requested_reviewers_json: '["sample-dev"]', review_state: 'REVIEW_REQUIRED', head_ref: 'webhook-backoff', github_updated_at: daysAgo(0) }),
    item({ kind: 'issue', number: 41, title: 'Session refresh fails after a clock change', repository: 'sample/orbit-api', assignees_json: '["sample-dev"]', labels_json: '["bug","priority: high"]', milestone_title: 'Public beta' }),
    item({ kind: 'issue', number: 17, title: 'Document the local setup on Windows', repository: 'sample/orbit-web', assignees_json: '["sample-dev"]', labels_json: '["docs"]', github_updated_at: daysAgo(4) }),
    item({ kind: 'pull_request', number: 46, title: 'Cut the first page load below 200 kB', repository: 'sample/orbit-web', draft: 1, head_ref: 'smaller-first-load', labels_json: '["performance"]', github_updated_at: daysAgo(2) }),
  ],
  milestones: [{ title: 'Public beta', state: 'open', due_on: daysAgo(-12), open_issues: 5, closed_issues: 13, html_url: '', repository: 'sample/orbit-api', context: 'personal', connection_id: 'demo' }],
  projects: [], labels: [],
})
