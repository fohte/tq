import { Check, Equal, X } from 'lucide-react'

import type { Task } from '#hooks/use-tasks'
import { cn } from '#lib/utils'

const CLOSE_REASON_GLYPH = {
  completed: Check,
  not_planned: X,
  duplicate: Equal,
}

export function TaskStatusGlyph({
  status,
  statusReason,
}: {
  status: Task['status']
  statusReason: Task['statusReason']
}) {
  if (status !== 'completed') return null

  const reason = statusReason ?? 'completed'
  const Glyph = CLOSE_REASON_GLYPH[reason]

  return (
    <span
      role="img"
      aria-label={reason === 'not_planned' ? 'not planned' : reason}
      className={cn(
        'flex size-3 shrink-0 items-center justify-center',
        reason === 'completed'
          ? 'text-status-completed'
          : 'text-muted-foreground',
      )}
    >
      <Glyph className="size-3" aria-hidden="true" />
    </span>
  )
}

export function StatusIcon({
  status,
  statusReason,
  ignoreAncestorSvgSizing = false,
  large = false,
}: {
  status: Task['status']
  statusReason: Task['statusReason']
  ignoreAncestorSvgSizing?: boolean
  // A wider open circle, for the toggle beside a page title.
  large?: boolean
}) {
  const completedGlyphSizeClass = ignoreAncestorSvgSizing ? 'size-3' : 'h-3 w-3'
  const iconSizeClass = ignoreAncestorSvgSizing ? 'size-5' : 'h-5 w-5'

  if (status === 'completed') {
    const reason = statusReason ?? 'completed'
    const Glyph = CLOSE_REASON_GLYPH[reason]
    return (
      <span
        className={cn(
          'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-background',
          reason === 'completed'
            ? 'bg-status-completed'
            : 'bg-muted-foreground-faint',
        )}
      >
        <Glyph className={completedGlyphSizeClass} />
      </span>
    )
  }

  return (
    <svg
      viewBox={large ? '0 0 24 24' : '0 0 20 20'}
      className={cn(
        iconSizeClass,
        'shrink-0',
        large ? 'text-muted-foreground-strong' : 'text-muted-foreground',
      )}
      aria-hidden="true"
    >
      <circle
        cx={large ? '12' : '10'}
        cy={large ? '12' : '10'}
        r={large ? '10' : '7'}
        fill="none"
        stroke="currentColor"
        strokeWidth={large ? '2' : '1.5'}
      />
    </svg>
  )
}
