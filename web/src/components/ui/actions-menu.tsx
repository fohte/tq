import { Check, MoreHorizontal } from 'lucide-react'
import type { ReactNode } from 'react'

import {
  ActionSheet,
  ActionSheetContent,
  ActionSheetItem,
  ActionSheetTrigger,
} from '#components/ui/action-sheet'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu'
import { cn } from '#lib/utils'

export interface ActionsMenuItem {
  icon: ReactNode
  label: string
  onClick: () => void
  destructive?: boolean
  /** Renders a checkmark, for an item that's one of a set of mutually
   * exclusive choices (e.g. a layout picker) rather than a one-off action. */
  selected?: boolean
}

function stopRowNavigation(e: React.MouseEvent) {
  e.preventDefault()
  e.stopPropagation()
}

function stopEventPropagation(e: React.SyntheticEvent) {
  e.stopPropagation()
}

// The same items rendered twice: a dropdown on desktop and a bottom action
// sheet on touch, picked by the `hidden md:flex` / `flex md:hidden` split.
// `mobileItems` lets the two diverge (e.g. an item that's hidden on mobile
// under some condition that doesn't apply on desktop) — it defaults to
// `items` and, when empty, the mobile trigger itself doesn't render, so a
// user never opens a sheet with nothing in it.
export function ActionsMenu({
  items,
  mobileItems = items,
  desktopTriggerLayout = 'default',
  mobileTriggerLayout = 'default',
  hideDesktopTriggerUntilHover = false,
  'aria-label': ariaLabel = 'Actions',
  defaultOpen,
}: {
  items: ActionsMenuItem[]
  mobileItems?: ActionsMenuItem[]
  desktopTriggerLayout?: 'default' | 'compact' | 'large'
  mobileTriggerLayout?:
    'default' | 'compact-icon' | 'compact-row' | 'tree-row' | 'bar'
  hideDesktopTriggerUntilHover?: boolean
  'aria-label'?: string
  defaultOpen?: 'desktop' | 'mobile' | undefined
}) {
  return (
    // Portal events bubble through this React tree. Stop clicks and presses before
    // they reach a row handler.
    <div
      className="contents"
      onClick={stopEventPropagation}
      onMouseDown={stopEventPropagation}
      onPointerDown={stopEventPropagation}
      onTouchStart={stopEventPropagation}
    >
      <DropdownMenu defaultOpen={defaultOpen === 'desktop'}>
        <DropdownMenuTrigger
          aria-label={ariaLabel}
          onClick={stopRowNavigation}
          data-no-dnd=""
          render={
            <button
              type="button"
              className={cn(
                'hidden h-5 w-5 shrink-0 items-center justify-center text-muted-foreground outline-none hover:text-foreground md:flex',
                hideDesktopTriggerUntilHover &&
                  'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100',
                desktopTriggerLayout === 'compact' && 'h-3.5 w-3.5',
                desktopTriggerLayout === 'large' &&
                  'h-7 w-5.5 justify-end text-muted-foreground-strong data-popup-open:text-foreground',
              )}
            />
          }
        >
          <MoreHorizontal
            className={cn(
              'h-3.5 w-3.5',
              desktopTriggerLayout === 'large' && 'h-4 w-4',
            )}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {items.map((item) => (
            <DropdownMenuItem
              key={item.label}
              onClick={item.onClick}
              variant={item.destructive === true ? 'destructive' : 'default'}
            >
              {item.icon}
              {item.label}
              {item.selected === true && (
                <Check className="ml-auto h-3.5 w-3.5" />
              )}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      {mobileItems.length > 0 && (
        <ActionSheet defaultOpen={defaultOpen === 'mobile'}>
          <ActionSheetTrigger
            aria-label={ariaLabel}
            onClick={stopRowNavigation}
            data-no-dnd=""
            render={
              <button
                type="button"
                className={cn(
                  'flex h-11 w-11 shrink-0 items-center justify-center text-muted-foreground outline-none hover:text-foreground md:hidden',
                  mobileTriggerLayout === 'compact-icon' && 'h-4 w-4',
                  mobileTriggerLayout === 'compact-row' && 'mr-1 h-9 w-9',
                  mobileTriggerLayout === 'tree-row' && '-mr-2 size-9',
                  mobileTriggerLayout === 'bar' &&
                    'mr-0.5 h-11.75 text-muted-foreground-strong',
                )}
              />
            }
          >
            <MoreHorizontal
              className={cn(
                'h-4 w-4',
                mobileTriggerLayout === 'bar' && 'size-4.5',
              )}
            />
          </ActionSheetTrigger>
          <ActionSheetContent>
            {mobileItems.map((item) => (
              <ActionSheetItem
                key={item.label}
                icon={item.icon}
                onClick={item.onClick}
                variant={item.destructive === true ? 'destructive' : 'default'}
              >
                {item.label}
                {item.selected === true && (
                  <Check className="ml-auto h-4 w-4" />
                )}
              </ActionSheetItem>
            ))}
          </ActionSheetContent>
        </ActionSheet>
      )}
    </div>
  )
}
