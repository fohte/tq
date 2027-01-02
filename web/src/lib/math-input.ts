// The inline math input of the Markdown editor is an editor of its own beside
// it, and holds a typed formula that the text does not have until confirmed.
export const openMathInputSelector =
  '.milkdown-latex-inline-edit[data-show="true"]'

// Confirms the formula and closes its input; `editor-end-key-plugin` answers it.
export const leaveMathInputEvent = 'leave-math-input'
