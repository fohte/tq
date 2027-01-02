import { Button } from '@fohte/ui/button'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'

import { cn } from '#lib/utils'

// Above content that is positioned itself, as a markdown body is. What stays
// pressable inside the row needs a higher z-index.
const ROW_LINK_CLASS_NAME = 'block after:absolute after:inset-0 after:z-1'

const ICON_TONES = {
  open: 'text-github-open',
  closed: 'text-github-closed',
  merged: 'text-github-merged',
  attention: 'text-primary',
  foreground: 'text-foreground',
  strong: 'text-muted-foreground-strong',
  muted: 'text-muted-foreground',
}

export function DetailListRow({
  label,
  icon,
  iconTone,
  title,
  link,
  strong = false,
  struck = false,
  meta = [],
  metaAsPhoneSide = false,
  action,
  menu,
  errors = [],
}: {
  /** Accessible name of the row. */
  label: string
  icon: ReactNode
  iconTone?: keyof typeof ICON_TONES | undefined
  title: ReactNode
  /** Makes the whole row open a task or an outside page. */
  link?: { taskId: string } | { href: string } | undefined
  strong?: boolean
  /** The row no longer blocks the task. */
  struck?: boolean
  meta?: ReactNode[]
  /** On a phone, puts the meta at the right of the title. */
  metaAsPhoneSide?: boolean
  action?:
    | {
        label: string
        ariaLabel: string
        onClick: () => void
        disabled?: boolean
      }
    | undefined
  menu?: ReactNode
  /** Messages for the actions on this row that failed. */
  errors?: string[]
}) {
  return (
    // `isolate` keeps the row's z-indexes from rising over a sticky bar of the page.
    <div
      role="group"
      aria-label={label}
      className="relative isolate flex items-start"
    >
      {/* An icon that comes in its own smaller box is sized with the box. */}
      <span
        className={cn(
          'flex h-10 w-6 shrink-0 items-center md:h-7.5 [&_[role=img]]:size-4 [&_svg]:size-4',
          iconTone != null && ICON_TONES[iconTone],
        )}
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-2.5 md:py-1.25">
        <div
          className={cn(
            'flex flex-col gap-0.5',
            metaAsPhoneSide && 'max-md:flex-row max-md:gap-3',
          )}
        >
          <div
            className={cn(
              'min-w-0 text-sm leading-5 wrap-anywhere',
              metaAsPhoneSide && 'max-md:flex-1',
              struck
                ? 'text-muted-foreground line-through'
                : strong
                  ? 'font-bold text-foreground'
                  : 'text-foreground/85',
            )}
          >
            {link == null ? (
              title
            ) : 'taskId' in link ? (
              <Link
                to="/tasks/$taskId"
                params={{ taskId: link.taskId }}
                className={ROW_LINK_CLASS_NAME}
              >
                {title}
              </Link>
            ) : (
              <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className={ROW_LINK_CLASS_NAME}
              >
                {title}
              </a>
            )}
          </div>
          {meta.length > 0 && (
            // Links inside the meta stay clickable above the row link.
            <div
              className={cn(
                'flex flex-wrap gap-x-3 font-mono text-xs leading-4.5 text-muted-foreground [&_a]:relative [&_a]:z-10',
                metaAsPhoneSide && 'max-md:shrink-0 max-md:self-start',
              )}
            >
              {meta}
            </div>
          )}
        </div>
        {action != null && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-label={action.ariaLabel}
            disabled={action.disabled}
            onClick={action.onClick}
            className="relative z-10 mt-1.5 mb-1 self-start border-muted-foreground-ghost text-foreground"
          >
            {action.label}
          </Button>
        )}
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
      {menu != null && <div className="relative z-10 flex">{menu}</div>}
    </div>
  )
}
