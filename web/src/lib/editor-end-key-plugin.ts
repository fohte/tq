import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import { $prose } from '@milkdown/kit/utils'

import { isEndEditingKey, isImeKeyEvent } from '#lib/keybindings'
import { leaveMathInputEvent, openMathInputSelector } from '#lib/math-input'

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
        view: listenToMathInput,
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

// The keys pressed in the inline math input do not reach `handleKeyDown`.
function listenToMathInput(view: EditorView) {
  const host = view.dom.parentElement
  const leave = () => {
    // Its button confirms on `pointerdown`, reading the input as Enter does.
    host
      ?.querySelector(`${openMathInputSelector} button`)
      ?.dispatchEvent(new PointerEvent('pointerdown'))
    // The input stays open while the formula is selected.
    const { to } = view.state.selection
    view.focus()
    view.dispatch(
      view.state.tr.setSelection(TextSelection.create(view.state.doc, to)),
    )
  }
  const handleKeyDown = (event: KeyboardEvent) => {
    if (
      !(event.target instanceof Element) ||
      event.target.closest(openMathInputSelector) == null ||
      isImeKeyEvent(event) ||
      !isEndEditingKey(event, navigator.platform)
    )
      return
    leave()
  }
  host?.addEventListener('keydown', handleKeyDown)
  host?.addEventListener(leaveMathInputEvent, leave)
  return {
    destroy: () => {
      host?.removeEventListener('keydown', handleKeyDown)
      host?.removeEventListener(leaveMathInputEvent, leave)
    },
  }
}
