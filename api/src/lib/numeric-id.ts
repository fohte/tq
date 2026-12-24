import { z } from 'zod'

import {
  isTaskIdentifier,
  numericIdPattern,
  PG_INTEGER_MAX,
} from '#lib/task-identifier'

// `tasks.number` is a Postgres `integer`; comparing/inserting a digit string
// past this range would make an `eq`/`inArray` query throw instead of simply
// matching nothing.
export type NumericOrId =
  { kind: 'number'; value: number } | { kind: 'id'; value: string }

// Classifies an id-like string — a `/tasks/<id-or-number>` URL segment or a
// route param — as either a Postgres-safe integer or an opaque id such as a
// UUID. Not used for `tq-123` / `#123` mentions: `MENTION_PATTERN` already
// limits their digits to the `integer` range.
export function classifyNumericOrId(value: string): NumericOrId {
  return numericIdPattern.test(value) && Number(value) <= PG_INTEGER_MAX
    ? { kind: 'number', value: Number(value) }
    : { kind: 'id', value }
}

// Accepts either the UUID primary key or the human-facing sequential number
// of a task, for any request field that identifies a task (path params,
// body fields like `blockedBy`, MCP tool args). A `tq-` prefixed number is
// parsed into the bare number.
export const taskIdOrNumber = z.union([
  z.uuid(),
  z
    .string()
    // A character class, because the `i` flag is lost in JSON Schema `pattern`.
    .regex(/^(?:[tT][qQ]-)?\d+$/)
    .overwrite((value) => value.replace(/^tq-/i, '')),
  z.number().int().min(1),
])

export const taskPreviewIdSchema = z
  .string()
  .refine(isTaskIdentifier, 'Expected a UUID or PostgreSQL integer task number')
