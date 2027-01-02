export interface Keybinding {
  id: string
  keys: string
  description: string
}

export interface SearchKeybinding extends Keybinding {
  modifier: 'meta' | 'ctrl'
}

type NavRoutePath =
  '/today' | '/' | '/inbox' | '/tasks' | '/projects' | '/settings'

export interface NavKeybinding extends Keybinding {
  to: NavRoutePath
}

// Whether the platform's primary modifier is ⌘ rather than Ctrl.
function usesMetaKey(platform: string): boolean {
  return /^(mac|iphone|ipad|ipod)/i.test(platform)
}

export function getSearchKeybinding(platform: string): SearchKeybinding {
  const meta = usesMetaKey(platform)

  return {
    id: 'search',
    keys: meta ? '⌘K' : 'Ctrl+K',
    description: 'search tasks',
    modifier: meta ? 'meta' : 'ctrl',
  }
}

export const newTaskKeybinding: Keybinding = {
  id: 'new-task',
  keys: 'n',
  description: 'new task',
}

export const memoKeybinding: Keybinding = {
  id: 'open-memo',
  keys: 'm',
  description: 'open memo',
}

export const navKeybindings = {
  goToToday: {
    id: 'go-to-today',
    keys: 'g d',
    to: '/today',
    description: 'go to today',
  },
  goToCalendar: {
    id: 'go-to-calendar',
    keys: 'g c',
    to: '/',
    description: 'go to calendar',
  },
  goToInbox: {
    id: 'go-to-inbox',
    keys: 'g i',
    to: '/inbox',
    description: 'go to inbox',
  },
  goToTasks: {
    id: 'go-to-tasks',
    keys: 'g t',
    to: '/tasks',
    description: 'go to tasks',
  },
  goToProjects: {
    id: 'go-to-projects',
    keys: 'g p',
    to: '/projects',
    description: 'go to projects',
  },
  goToSettings: {
    id: 'go-to-settings',
    keys: 'g s',
    to: '/settings',
    description: 'go to settings',
  },
} as const satisfies Record<string, NavKeybinding>

// Display order for the settings keybindings list; mirrors the sidebar's nav order
// (navKeybindings' key insertion order matches it, so Object.values needs no sort).
export function getAllKeybindings(
  searchKeybinding: SearchKeybinding,
): Keybinding[] {
  return [
    searchKeybinding,
    newTaskKeybinding,
    memoKeybinding,
    ...Object.values(navKeybindings),
  ]
}

// Only active on the calendar screen; see use-calendar-keybindings.ts.
export const calendarKeybindings: Keybinding[] = [
  { id: 'calendar-today', keys: 't', description: 'jump to today' },
  { id: 'calendar-prev', keys: '←', description: 'previous period' },
  { id: 'calendar-next', keys: '→', description: 'next period' },
  { id: 'calendar-day-view', keys: 'd', description: 'day view' },
  { id: 'calendar-week-view', keys: 'w', description: 'week view' },
  { id: 'calendar-month-view', keys: 'Shift+M', description: 'month view' },
]

// Only active on screens with task filters; see TaskFilterChipRow.
export const filterKeybindings: Keybinding[] = [
  { id: 'focus-filter', keys: '/', description: 'focus filter' },
]

// Whether the key ends an editing session: Escape, or ⌘/Ctrl+Enter.
export function isEndEditingKey(e: KeyboardEvent, platform: string): boolean {
  if (e.key === 'Escape') return true
  const modifier = usesMetaKey(platform) ? e.metaKey : e.ctrlKey
  return e.key === 'Enter' && modifier
}

// Whether the key belongs to an IME composition.
export function isImeKeyEvent(e: KeyboardEvent): boolean {
  // Safari reports the Enter that ends an IME composition as 229.
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- no replacement covers that Safari case
  return e.isComposing || e.keyCode === 229
}
