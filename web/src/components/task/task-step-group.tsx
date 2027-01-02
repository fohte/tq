import type { ReactNode } from 'react'

import { cn } from '#lib/utils'

/**
 * A checklist or the subtasks. The name, the count and the menu are in a left
 * column, or above the rows on a phone.
 */
export function TaskStepGroup({
  label,
  name,
  nameEditor,
  count,
  progressBar = false,
  menu,
  errors = [],
  children,
}: {
  /** Accessible name of the group. */
  label: string
  name?: string | null
  /** Takes the place of the name while it is typed. */
  nameEditor?: ReactNode
  count: { completed: number; total: number }
  progressBar?: boolean
  menu?: ReactNode
  /** Messages for the actions on the checklist that failed. */
  errors?: string[]
  children: ReactNode
}) {
  const named = nameEditor != null || (name != null && name !== '')
  const counted = count.total > 0

  return (
    <section
      aria-label={label}
      className="border-t border-surface-strong py-1 first:border-t-0 md:flex md:items-start"
    >
      {(named || counted || menu != null) && (
        <div className="md:w-30 md:shrink-0 md:pt-1.25 md:pr-3">
          <div className="flex min-h-10 items-center gap-2.5 md:min-h-0 md:flex-wrap md:gap-x-2 md:gap-y-0.5">
            {nameEditor != null ? (
              <div className="min-w-0 py-2 max-md:flex-1 md:basis-full md:py-0">
                {nameEditor}
              </div>
            ) : (
              named && (
                <h3 className="min-w-0 text-sm font-bold wrap-anywhere text-foreground md:basis-full md:font-mono md:text-xs md:leading-5 md:font-medium md:text-muted-foreground-strong">
                  {name}
                </h3>
              )
            )}
            {counted && (
              <span className="font-mono text-xs leading-4 text-muted-foreground">
                {count.completed}/{count.total}
              </span>
            )}
            {progressBar && counted && (
              <svg
                aria-hidden="true"
                className="h-0.5 w-16 shrink-0 bg-border fill-muted-foreground-strong max-md:ml-auto md:w-10"
              >
                <rect
                  width={`${String((count.completed / count.total) * 100)}%`}
                  height="100%"
                />
              </svg>
            )}
            {menu != null && (
              <div
                className={cn(
                  'flex shrink-0',
                  named ? '-ml-1' : 'max-md:ml-auto md:-my-1',
                  !named && !counted && 'md:ml-auto',
                )}
              >
                {menu}
              </div>
            )}
          </div>
          {errors.map((message) => (
            <p
              key={message}
              role="alert"
              className="py-0.5 font-mono text-xs leading-4.5 text-destructive"
            >
              {message}
            </p>
          ))}
        </div>
      )}
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  )
}
