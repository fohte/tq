/** What the task detail gives each editable attribute row. */
export interface SidebarRowProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Reports the failure of a save under this row. */
  save: (saving: Promise<unknown>) => void
  failure?: string | undefined
}
