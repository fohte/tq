import { useId } from 'react'

import { SidebarFailure } from '#components/task/sidebar-failure'

export function SidebarField({
  label,
  failure,
  children,
}: {
  label: string
  failure?: string | undefined
  children: React.ReactNode
}) {
  const labelId = useId()

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="grid grid-task-field items-start font-mono text-sm leading-5 text-foreground md:text-xs md:leading-5"
    >
      <span
        id={labelId}
        className="flex min-h-11 items-center text-xs/4 wrap-anywhere text-muted-foreground md:min-h-8"
      >
        {label}
      </span>
      <div className="min-w-0">
        <div className="flex min-h-11 flex-col justify-center md:min-h-8">
          {children}
        </div>
        {failure != null && <SidebarFailure message={failure} />}
      </div>
    </div>
  )
}
