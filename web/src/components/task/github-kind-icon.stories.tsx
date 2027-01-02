import type { Meta, StoryObj } from '@storybook/react-vite'

import { GithubKindIcon } from '#components/task/github-kind-icon'

const meta = {
  title: 'Task/GithubKindIcon',
  component: GithubKindIcon,
} satisfies Meta<typeof GithubKindIcon>

export default meta
type Story = StoryObj<typeof meta>

export const Issue: Story = {
  name: 'shows an issue',
  args: { kind: 'issue', state: 'open' },
}

export const PullRequest: Story = {
  name: 'shows a pull request',
  args: { kind: 'pull_request', state: 'merged' },
}
