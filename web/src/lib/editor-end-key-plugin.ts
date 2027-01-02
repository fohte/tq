import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state'
import { $prose } from '@milkdown/kit/utils'

import { isEndEditingKey, isImeKeyEvent } from '#lib/keybindings'

/**
 * Reports Escape and ⌘/Ctrl+Enter that nothing else in the editor took.
 * ProseMirror calls `preventDefault` on every Escape and Enter, so a listener
 * outside the editor cannot tell. Register it after every plugin that claims
 * these keys.
 */
export function createEndKeyPlugin(onEndKey: () => void) {
  return $prose(
    () =>
      new Plugin({
        key: new PluginKey('end-editing-key'),
        // The inline math input is an editor of its own beside this one, so its
        // keys do not reach `handleKeyDown`. Leaving it applies the typed formula.
        view(view) {
          const host = view.dom.parentElement
          const leaveMathInput = (event: KeyboardEvent) => {
            const input =
              event.target instanceof Element
                ? event.target.closest(
                    '.milkdown-latex-inline-edit .ProseMirror',
                  )
                : null
            if (
              input == null ||
              isImeKeyEvent(event) ||
              !isEndEditingKey(event, navigator.platform)
            )
              return
            // The formula stays selected while its input is open.
            const { from, to } = view.state.selection
            view.focus()
            const tr = view.state.tr.setNodeAttribute(
              from,
              'value',
              input.textContent,
            )
            view.dispatch(tr.setSelection(TextSelection.create(tr.doc, to)))
          }
          host?.addEventListener('keydown', leaveMathInput)
          return {
            destroy: () => host?.removeEventListener('keydown', leaveMathInput),
          }
        },
        props: {
          handleKeyDown(view, event) {
            if (
              !view.editable ||
              isImeKeyEvent(event) ||
              !isEndEditingKey(event, navigator.platform)
            )
              return false
            if (event.key === 'Enter') {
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
