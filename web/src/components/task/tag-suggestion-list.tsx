import { List, ListItem } from '@fohte/ui/list'
import { Popover, PopoverContent } from '@fohte/ui/popover'

import type { LabelTreeNode } from '#lib/tag-tree'

export function TagSuggestionList({
  anchor,
  tree,
  indexByName,
  selectedIndex,
  onSelect,
}: {
  anchor: React.RefObject<Element | null>
  tree: LabelTreeNode[]
  indexByName: Map<string, number>
  selectedIndex: number
  onSelect: (name: string) => void
}) {
  return (
    <Popover open={indexByName.size > 0} anchor={anchor}>
      <PopoverContent initialFocus={false} padding="none" className="w-40">
        <List role="listbox">
          {tree.map((node) => (
            <LabelSuggestion
              key={node.name}
              node={node}
              depth={0}
              indexByName={indexByName}
              selectedIndex={selectedIndex}
              onSelect={onSelect}
            />
          ))}
        </List>
      </PopoverContent>
    </Popover>
  )
}

// Synthesized ancestor nodes (e.g. "dev" when only "dev/tq" exists) are
// selectable as tags.
function LabelSuggestion({
  node,
  depth,
  indexByName,
  selectedIndex,
  onSelect,
}: {
  node: LabelTreeNode
  depth: number
  indexByName: Map<string, number>
  selectedIndex: number
  onSelect: (name: string) => void
}) {
  const index = indexByName.get(node.name)
  const displayName = node.name.slice(node.name.lastIndexOf('/') + 1)

  return (
    <>
      {/* Already-attached labels are excluded from indexByName; selecting
          one would otherwise no-op against addTag's duplicate guard. */}
      {index != null && (
        <ListItem
          indent={depth}
          highlighted={index === selectedIndex}
          onSelect={() => {
            onSelect(node.name)
          }}
        >
          <span className="font-mono">#{displayName}</span>
        </ListItem>
      )}
      {node.children.map((child) => (
        <LabelSuggestion
          key={child.name}
          node={child}
          depth={index != null ? depth + 1 : depth}
          indexByName={indexByName}
          selectedIndex={selectedIndex}
          onSelect={onSelect}
        />
      ))}
    </>
  )
}
