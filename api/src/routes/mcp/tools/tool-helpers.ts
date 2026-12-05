import type { CallToolResult } from '@modelcontextprotocol/server'
import { z } from 'zod'

import { AUTHOR_HEADER } from '#lib/author'

// Model identity is supplied by the caller because tool calls carry no model name.
export const agentArgSchema = z
  .string()
  .min(1)
  .regex(/^[^\x00-\x1f\x7f]+$/, 'must not contain control characters')
  .optional()
  .describe(
    'Your own model name (e.g. "example-model"), so this write is ' +
      'attributed to you specifically in the edit history. Always pass ' +
      'this when you know it.',
  )

function authorHeaderValue(agent: string | undefined): string {
  return `llm:${agent ?? 'mcp'}`
}

export function authorHeader(
  agent: string | undefined,
): Record<string, string> {
  return { [AUTHOR_HEADER]: authorHeaderValue(agent) }
}

function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object'
}

function renameContentKeys(value: unknown): unknown {
  if (isUnknownArray(value)) {
    let renamedItems: unknown[] | undefined
    for (let index = 0; index < value.length; index += 1) {
      const item = value[index]
      const renamedItem = renameContentKeys(item)
      if (renamedItem !== item && renamedItems == null) {
        renamedItems = value.slice(0, index)
      }
      if (renamedItems != null) renamedItems.push(renamedItem)
    }
    return renamedItems ?? value
  }
  if (!isRecord(value)) return value

  const keys = Object.keys(value)
  let preservedTextKey: string | undefined
  if (keys.includes('content') && keys.includes('text')) {
    preservedTextKey = 'textValue'
    let suffix = 1
    while (keys.includes(preservedTextKey)) {
      preservedTextKey = `textValue${String(suffix)}`
      suffix += 1
    }
  }
  let renamedEntries: [string, unknown][] | undefined
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index]
    if (key == null) continue
    const nestedValue = value[key]
    const renamedValue = renameContentKeys(nestedValue)
    const renamedKey =
      key === 'content'
        ? 'text'
        : key === 'text'
          ? (preservedTextKey ?? key)
          : key
    if (
      renamedEntries == null &&
      (renamedKey !== key || renamedValue !== nestedValue)
    ) {
      renamedEntries = keys
        .slice(0, index)
        .map((previousKey) => [previousKey, value[previousKey]])
    }
    if (renamedEntries != null) renamedEntries.push([renamedKey, renamedValue])
  }
  return renamedEntries == null ? value : Object.fromEntries(renamedEntries)
}

export function toolResult(data: unknown): CallToolResult {
  return {
    content: [
      { type: 'text', text: JSON.stringify(renameContentKeys(data ?? null)) },
    ],
  }
}
