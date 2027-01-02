import { SidebarFailure } from '#components/task/sidebar-failure'
import { SidebarButton } from '#components/ui/sidebar-button'

/** The attributes without a value, each one a button that adds its row. */
export function SidebarAddLine<Key extends string>({
  items,
  failures,
  onAdd,
}: {
  items: Array<{ key: Key; label: string }>
  failures: string[]
  onAdd: (key: Key) => void
}) {
  if (items.length === 0 && failures.length === 0) return null

  return (
    <div className="flex flex-wrap gap-x-4 font-mono text-xs/4 text-muted-foreground">
      <span
        aria-hidden="true"
        className="flex min-h-11 items-center md:min-h-8"
      >
        +
      </span>
      {items.map((item) => (
        <SidebarButton
          key={item.key}
          look="add"
          aria-label={`Set ${item.label}`}
          // Closing a still empty row on mousedown would move this button away
          // before the click lands, so the open input is blurred on click.
          onMouseDown={(e) => {
            e.preventDefault()
          }}
          onClick={() => {
            if (document.activeElement instanceof HTMLElement) {
              document.activeElement.blur()
            }
            onAdd(item.key)
          }}
        >
          {item.label}
        </SidebarButton>
      ))}
      {failures.map((message) => (
        <div key={message} className="basis-full">
          <SidebarFailure message={message} />
        </div>
      ))}
    </div>
  )
}
