import { CircleDot, GitPullRequest } from 'lucide-react'

import type { GithubLink } from '#hooks/use-github-link'
import { GITHUB_STATE_COLORS } from '#lib/github-state-colors'
import { cn } from '#lib/utils'

export interface GithubRef {
  kind: GithubLink['kind']
  state: GithubLink['state']
  owner: string
  repo: string
  number: number
  title: string
}

export function GithubRefSummary({
  kind,
  state,
  owner,
  repo,
  number,
  title,
  titleClassName,
  refClassName,
}: GithubRef & { titleClassName?: string; refClassName?: string }) {
  const Icon = kind === 'pull_request' ? GitPullRequest : CircleDot

  return (
    <>
      <Icon className={cn('size-3.5 shrink-0', GITHUB_STATE_COLORS[state])} />
      <span className={cn('shrink-0 text-muted-foreground', refClassName)}>
        {owner}/{repo}#{number}
      </span>
      <span className={cn('truncate', titleClassName)}>{title}</span>
    </>
  )
}
