import { Plugin, PluginKey } from '@milkdown/kit/prose/state'
import { $prose } from '@milkdown/kit/utils'

import { isImeKeyEvent, usesMetaKey } from '#lib/keybindings'

// Reports Escape and ⌘/Ctrl+Enter that nothing else in the editor took.
// ProseMirror calls `preventDefault` on every Escape and Enter, so a listener
// outside the editor cannot tell. Register it after every plugin that claims
// these keys.
export function createEndKeyPlugin(onEndKey: () => void) {
  return $prose(
    () =>
      new Plugin({
        key: new PluginKey('end-editing-key'),
        props: {
          handleKeyDown(view, event) {
            if (!view.editable || isImeKeyEvent(event)) return false
            if (event.key !== 'Escape') {
              const modifier = usesMetaKey(navigator.platform)
                ? event.metaKey
                : event.ctrlKey
              if (event.key !== 'Enter' || !modifier) return false
              // The table's keymap runs after the plugins.
              const { $from } = view.state.selection
              for (let depth = $from.depth; depth > 0; depth--) {
                if ($from.node(depth).type.name === 'table') return false
              }
            }
            onEndKey()
            return true
          },
        },
      }),
  )
}
