import { useMemo, useState } from 'react'

import { type LabelFilter, useLabelsForContext } from '#hooks/use-labels'
import { isImeKeyEvent } from '#lib/keybindings'
import { buildLabelTree, flattenLabelTree } from '#lib/tag-tree'

/** The tag name being typed, its suggestions, and the keys that pick one. */
export function useTagInput({
  labels,
  onLabelsChange,
  context,
  onClose,
  defaultInput = '',
}: {
  labels: string[]
  onLabelsChange: (next: string[]) => void
  context: LabelFilter['context'] | '' | undefined
  onClose: () => void
  defaultInput?: string | undefined
}) {
  const { data: labelsData } = useLabelsForContext(context)
  const [input, setInput] = useState(defaultInput)
  const [selectedIndex, setSelectedIndex] = useState(0)

  const existingLabels = useMemo(() => new Set(labels), [labels])

  const suggestionTree = useMemo(() => {
    const candidates = (labelsData ?? [])
      .map((l) => l.name)
      .filter((name) => !existingLabels.has(name))
    const filtered = input
      ? candidates.filter((name) =>
          name.toLowerCase().includes(input.toLowerCase()),
        )
      : candidates
    return buildLabelTree(filtered)
  }, [labelsData, existingLabels, input])

  // buildLabelTree may synthesize an ancestor (e.g. "dev") that's already
  // attached even though it was excluded from `candidates` above, so filter
  // it out again here rather than in the tree itself.
  const suggestions = useMemo(
    () =>
      flattenLabelTree(suggestionTree).filter(
        (name) => !existingLabels.has(name),
      ),
    [suggestionTree, existingLabels],
  )
  const suggestionIndexByName = useMemo(
    () => new Map(suggestions.map((name, index) => [name, index])),
    [suggestions],
  )

  const changeInput = (next: string) => {
    setInput(next)
    setSelectedIndex(0)
  }

  const addTag = (name: string) => {
    const trimmed = name.trim()
    if (trimmed && !labels.includes(trimmed)) {
      onLabelsChange([...labels, trimmed])
    }
    changeInput('')
  }

  const removeTag = (name: string) => {
    onLabelsChange(labels.filter((l) => l !== name))
  }

  const close = () => {
    changeInput('')
    onClose()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isImeKeyEvent(e.nativeEvent)) return

    switch (e.key) {
      case 'ArrowDown':
        if (suggestions.length === 0) return
        e.preventDefault()
        setSelectedIndex((prev) => (prev + 1) % suggestions.length)
        break
      case 'ArrowUp':
        if (suggestions.length === 0) return
        e.preventDefault()
        setSelectedIndex(
          (prev) => (prev - 1 + suggestions.length) % suggestions.length,
        )
        break
      case 'Enter':
        e.preventDefault()
        addTag(suggestions[selectedIndex] ?? input)
        break
      case 'Tab':
        if (suggestions.length === 0 && !input.trim()) return
        e.preventDefault()
        addTag(suggestions[selectedIndex] ?? input)
        break
      case 'Escape':
        e.preventDefault()
        e.stopPropagation()
        close()
        break
    }
  }

  return {
    input,
    changeInput,
    suggestionTree,
    suggestionIndexByName,
    selectedIndex,
    addTag,
    removeTag,
    close,
    handleKeyDown,
  }
}
