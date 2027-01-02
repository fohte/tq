import { Input } from '@fohte/ui/input'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { useRef } from 'react'

import { TagSuggestionList } from '#components/task/tag-suggestion-list'
import { buildLabelTree, flattenLabelTree } from '#lib/tag-tree'

function AnchoredSuggestions({ names }: { names: string[] }) {
  const anchorRef = useRef<HTMLInputElement>(null)
  const tree = buildLabelTree(names)

  return (
    <div className="dark h-64 w-64 bg-background p-4">
      <Input ref={anchorRef} aria-label="Tag name" variant="ghost" />
      <TagSuggestionList
        anchor={anchorRef}
        tree={tree}
        indexByName={
          new Map(flattenLabelTree(tree).map((name, index) => [name, index]))
        }
        selectedIndex={0}
        onSelect={() => {}}
      />
    </div>
  )
}

const meta = {
  title: 'Task/TagSuggestionList',
  component: AnchoredSuggestions,
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof AnchoredSuggestions>

export default meta
type Story = StoryObj<typeof meta>

export const Hierarchy: Story = {
  name: 'suggestions are indented under their parent tag',
  args: {
    names: ['chore', 'dev/api', 'dev/web'],
  },
}
