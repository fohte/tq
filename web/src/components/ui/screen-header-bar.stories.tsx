import type { Meta, StoryObj } from '@storybook/react-vite'

import { ScreenHeaderBar } from '#components/ui/screen-header-bar'
import { SectionHeading } from '#components/ui/section-heading'

const meta = {
  title: 'UI/ScreenHeaderBar',
  component: ScreenHeaderBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof ScreenHeaderBar>

export default meta
type Story = StoryObj<typeof meta>

export const WithLabelAndAction: Story = {
  name: 'shows the queue header with a new action',
  args: {
    children: null,
  },
  render: () => (
    <div className="w-full max-w-96 border border-border">
      <ScreenHeaderBar>
        <SectionHeading level={2}>queue</SectionHeading>
        <button
          type="button"
          className="ml-auto font-mono text-xs text-muted-foreground hover:text-foreground"
        >
          + new
        </button>
      </ScreenHeaderBar>
    </div>
  ),
}

export const WithScreenTitle: Story = {
  name: 'shows the tasks screen title in the header',
  args: {
    children: null,
  },
  render: () => (
    <div className="w-full max-w-96 border border-border">
      <ScreenHeaderBar>
        <SectionHeading level={2}>tasks</SectionHeading>
      </ScreenHeaderBar>
    </div>
  ),
}

export const Compact: Story = {
  name: 'the compact queue header fits status and task actions together',
  args: {
    children: null,
    spacing: 'compact',
  },
  render: (args) => (
    <div className="w-full max-w-96 border border-border">
      <ScreenHeaderBar spacing={args.spacing ?? 'normal'}>
        <SectionHeading level={2}>queue</SectionHeading>
        <span className="ml-auto font-mono text-2xs text-muted-foreground">
          3 tasks
        </span>
        <button
          type="button"
          className="font-mono text-2xs text-muted-foreground hover:text-foreground"
        >
          auto
        </button>
        <button
          type="button"
          className="font-mono text-2xs text-muted-foreground hover:text-foreground"
        >
          + new
        </button>
      </ScreenHeaderBar>
    </div>
  ),
}
