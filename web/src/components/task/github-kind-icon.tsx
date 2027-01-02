import { CircleDot, GitPullRequest } from 'lucide-react'

import type { GithubLink } from '#hooks/use-github-link'

export function GithubKindIcon({
  kind,
  state,
}: Pick<GithubLink, 'kind' | 'state'>) {
  const Icon = kind === 'pull_request' ? GitPullRequest : CircleDot

  return (
    <Icon
      role="img"
      aria-label={`${state} ${kind === 'pull_request' ? 'pull request' : 'issue'}`}
      className="size-4"
    />
  )
}
