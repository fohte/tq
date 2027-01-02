import { Link } from '@tanstack/react-router'

import { cn } from '#lib/utils'

export function TaskDetailBreadcrumb({
  number,
  title,
  titleClassName,
}: {
  number: number
  // Given once the title in the body has scrolled out of sight.
  title: string | undefined
  titleClassName?: string
}) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex min-w-0 flex-1 items-baseline gap-2.5"
    >
      <div className="flex shrink-0 items-baseline gap-1.75">
        <Link to="/tasks" className="hover:text-foreground max-md:hidden">
          tasks
        </Link>
        <span className="max-md:hidden">/</span>
        <span className="md:text-muted-foreground-strong">#{number}</span>
      </div>
      {title != null && (
        <span
          className={cn(
            'truncate font-sans text-sm font-bold text-foreground',
            titleClassName,
          )}
        >
          {title}
        </span>
      )}
    </nav>
  )
}
