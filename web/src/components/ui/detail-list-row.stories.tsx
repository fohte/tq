import type { Meta, StoryObj } from '@storybook/react-vite'
import { Circle, Hourglass } from 'lucide-react'
import { fn } from 'storybook/test'

import { ActionsMenu } from '#components/ui/actions-menu'
import { DetailListRow } from '#components/ui/detail-list-row'
import { StoryRouter } from '#storybook-config/story-router'

const meta = {
  title: 'UI/DetailListRow',
  component: DetailListRow,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <StoryRouter
        component={() => (
          <div className="max-w-80">
            <Story />
          </div>
        )}
        paths={['/tasks/$taskId']}
      />
    ),
  ],
  args: {
    label: 'Sample row',
    icon: <Circle className="size-4" aria-hidden="true" />,
    title: 'Upgrade the sample library',
    link: { taskId: 'task-001' },
    meta: [<span key="number">#12</span>],
    menu: (
      <ActionsMenu
        aria-label="More actions"
        desktopTriggerLayout="detail-row"
        mobileTriggerLayout="detail-row"
        items={[{ label: 'remove blocker', onClick: fn() }]}
      />
    ),
  },
} satisfies Meta<typeof DetailListRow>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'shows an icon, a title, a second line and a menu',
}

export const Struck: Story = {
  name: 'strikes through a row that no longer blocks the task',
  args: { struck: true },
}

export const WithAction: Story = {
  name: 'offers a button under the second line of a strong row',
  args: {
    icon: <Hourglass className="size-4" aria-hidden="true" />,
    title:
      'Wait for the design review and ask for the wording on the sign-in page to be checked as well',
    link: undefined,
    strong: true,
    meta: [<span key="follow-up">follow up Nov 29</span>],
    action: { label: 'resolve', ariaLabel: 'Resolve wait', onClick: fn() },
  },
}

export const Failed: Story = {
  name: 'shows what failed under the row',
  args: { errors: ['Could not remove this blocker.'] },
}

export const MetaAsPhoneSide: Story = {
  name: 'keeps the second line at the right of the title on a phone',
  // At desktop width the row looks the same as `Default`.
  tags: ['mobile-only'],
  args: { metaAsPhoneSide: true },
}
