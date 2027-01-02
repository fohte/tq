import { SidebarButton } from '#components/ui/sidebar-button'

export function SidebarProjectFieldsError({
  onRetry,
}: {
  onRetry: () => void
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-3 font-mono text-xs/4 text-muted-foreground-strong"
    >
      Could not load project fields.
      <SidebarButton look="retry" onClick={onRetry}>
        retry
      </SidebarButton>
    </div>
  )
}
