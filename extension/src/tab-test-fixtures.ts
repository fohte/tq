export function makeTab(
  overrides: Partial<Omit<chrome.tabs.Tab, 'selected'>> = {},
): Omit<chrome.tabs.Tab, 'selected'> {
  return {
    id: 1,
    windowId: 10,
    index: 0,
    lastAccessed: 0,
    pinned: false,
    highlighted: false,
    active: false,
    frozen: false,
    incognito: false,
    discarded: false,
    autoDiscardable: true,
    groupId: -1,
    ...overrides,
  }
}
