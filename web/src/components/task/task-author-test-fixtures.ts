import type { TaskDetail } from '#hooks/use-tasks'

type AuthorInfo = NonNullable<TaskDetail['createdBy']>

export function makeAuthorInfo(
  overrides: Partial<AuthorInfo> = {},
): AuthorInfo {
  return {
    kind: 'human',
    agent: null,
    ...overrides,
  }
}
