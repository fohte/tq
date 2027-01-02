import { type ReactNode, useState } from 'react'

import type { SidebarRowProps } from '#components/task/sidebar-row-props'

/** Holds the open state that the task detail gives a row. */
export function SidebarRowHarness({
  children,
}: {
  children: (row: SidebarRowProps) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  return <>{children({ open, onOpenChange: setOpen, save: () => {} })}</>
}
