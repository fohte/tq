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
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu'
import { cn } from '#lib/utils'

export interface ActionsMenuItem {
  icon?: ReactNode
  label: string
  onClick: () => void
  destructive?: boolean
  disabled?: boolean
  /** Renders a checkmark, for an item that's one of a set of mutually
   * exclusive choices (e.g. a layout picker) rather than a one-off action. */
  selected?: boolean
  /** Makes the item a checkbox that keeps the menu open when toggled. */
  checked?: boolean
}

export type ActionsMenuEntry =
  ActionsMenuItem | { type: 'heading'; label: string } | { type: 'separator' }

const HEADING_CLASS_NAME = 'font-mono text-xs text-muted-foreground-faint'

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
  items: ActionsMenuEntry[]
  mobileItems?: ActionsMenuEntry[]
  desktopTriggerLayout?: 'default' | 'compact' | 'large' | 'detail-row'
  mobileTriggerLayout?:
    | 'default'
    | 'compact-icon'
    | 'compact-row'
    | 'tree-row'
    | 'bar'
    | 'detail-row'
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
                desktopTriggerLayout === 'detail-row' &&
                  '-ml-2.5 h-7.5 w-9 justify-end text-muted-foreground-faint data-popup-open:text-foreground',
              )}
            />
          }
        >
          <MoreHorizontal
            className={cn(
              'h-3.5 w-3.5',
              (desktopTriggerLayout === 'large' ||
                desktopTriggerLayout === 'detail-row') &&
                'h-4 w-4',
            )}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className={cn(desktopTriggerLayout === 'detail-row' && 'min-w-44')}
        >
          {items.map((item, index) => {
            if ('type' in item) {
              return item.type === 'heading' ? (
                <div
                  key={item.label}
                  className={cn('px-1.5 py-1', HEADING_CLASS_NAME)}
                >
                  {item.label}
                </div>
              ) : (
                <div
                  key={`separator-${String(index)}`}
                  role="separator"
                  className="mt-1 border-t border-border"
                />
              )
            }
            if (item.checked !== undefined) {
              return (
                <DropdownMenuCheckboxItem
                  key={item.label}
                  checked={item.checked}
                  disabled={item.disabled}
                  onCheckedChange={item.onClick}
                >
                  {item.label}
                </DropdownMenuCheckboxItem>
              )
            }
            return (
              <DropdownMenuItem
                key={item.label}
                onClick={item.onClick}
                disabled={item.disabled}
                variant={item.destructive === true ? 'destructive' : 'default'}
              >
                {item.icon}
                {item.label}
                {item.selected === true && (
                  <Check className="ml-auto h-3.5 w-3.5" />
                )}
              </DropdownMenuItem>
            )
          })}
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
                  mobileTriggerLayout === 'detail-row' &&
                    '-ml-2.5 h-10 w-9 justify-end text-muted-foreground-faint data-popup-open:text-foreground',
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
            {mobileItems.map((item) => {
              if ('type' in item) {
                // Every sheet entry already has a rule above it, so a
                // separator adds nothing here.
                return item.type === 'heading' ? (
                  <div
                    key={item.label}
                    className={cn(
                      'border-t border-border px-3.5 py-3',
                      HEADING_CLASS_NAME,
                    )}
                  >
                    {item.label}
                  </div>
                ) : null
              }
              if (item.checked !== undefined) {
                return (
                  // Not an ActionSheetItem, which closes the sheet.
                  <button
                    key={item.label}
                    type="button"
                    role="checkbox"
                    aria-checked={item.checked}
                    disabled={item.disabled}
                    onClick={item.onClick}
                    className="flex min-h-11 w-full items-center gap-2.5 border-t border-border px-3.5 text-left text-sm text-popover-foreground disabled:opacity-50"
                  >
                    <span className="flex-1">{item.label}</span>
                    {item.checked && <Check className="h-3.5 w-3.5" />}
                  </button>
                )
              }
              return (
                <ActionSheetItem
                  key={item.label}
                  icon={item.icon}
                  onClick={item.onClick}
                  disabled={item.disabled}
                  variant={
                    item.destructive === true ? 'destructive' : 'default'
                  }
                >
                  {item.label}
                  {item.selected === true && (
                    <Check className="ml-auto h-4 w-4" />
                  )}
                </ActionSheetItem>
              )
            })}
          </ActionSheetContent>
        </ActionSheet>
      )}
    </div>
  )
}
