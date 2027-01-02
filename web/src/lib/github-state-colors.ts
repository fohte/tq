import type { GithubLink } from '#hooks/use-github-link'

export const GITHUB_STATE_COLORS: Record<GithubLink['state'], string> = {
  open: 'text-github-open',
  closed: 'text-github-closed',
  merged: 'text-github-merged',
}
