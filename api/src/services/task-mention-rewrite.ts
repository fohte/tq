// One-off rewrite of `#<number>` task references in stored bodies to
// `tq-<number>`, run through `src/db/rewrite-task-mentions.ts`.
import type { Node } from '@milkdown/kit/prose/model'
import { and, eq, getTableName, like, sql } from 'drizzle-orm'

import { db } from '#db/connection'
import {
  memos,
  projects,
  recurringTaskTemplates,
  taskChecklistItems,
  taskComments,
  taskPages,
  tasks,
} from '#db/schema'
import { parseMarkdown } from '#lib/markdown-parser'
import { collectTextBlockRuns } from '#lib/text-scan'
import { syncTaskLinks } from '#services/task-links'

// A copy of `MENTION_PATTERN` rather than an import: the rewrite has to keep
// finding `#<number>` after it stops being a reference in the app.
const REFERENCE =
  /(?:(?<![\w#])#|(?<![\w/-])tq-(?<!:\/\/[!-~]*)(?=\d+(?![\w-])))(\d{1,9})(?!\w)/gi

// Candidates in the raw source, excluding character references like `&#47;`.
const HASH_NUMBER = /(?!(?<=&)#\d{1,7};)#\d{1,9}(?!\d)/g

// The three patterns below are sticky lookbehinds: tested at an index, they
// read what precedes it without copying the body for every mention.
// An odd run of backslashes, whose last one escapes the `#`.
const ESCAPE = /(?<=(?<!\\)(?:\\\\)*\\)/y
// `tq ` in `tq #12`, but not in `acme/tq #12`.
const TQ_LABEL = /(?<=(?<![a-z\d/.-])(tq +))/iy
// `PR #12`, `Issue #12`, `acme/my-app #12`: numbered by another tracker.
const OTHER_TRACKER =
  /(?<=(?:\b(?:prs?|issues?|pull\s*requests?)|(?<![\w./-])[a-z\d-]+\/[\w.-]+)\s+)/iy

function matchAt(pattern: RegExp, text: string, index: number) {
  pattern.lastIndex = index
  return pattern.exec(text)
}

type SkipReason =
  | 'otherTracker'
  | 'noSuchTask'
  | 'taskNewerThanBody'
  | 'wouldStopReferring'
  | 'unverifiable'

interface Mention {
  /** Start of what a rewrite replaces: the `#`, or a `\` / `tq ` before it. */
  start: number
  digitsStart: number
  end: number
  /** `tq ` as written, or empty. */
  label: string
  digits: string
  /** A number absent from the text, standing in for this one mention. */
  probe: string
}

function findMentions(text: string): Mention[] {
  let probe = 900_000_000
  return [...text.matchAll(HASH_NUMBER)].map((match) => {
    let start = match.index
    if (matchAt(ESCAPE, text, start) != null) start -= 1
    const label = matchAt(TQ_LABEL, text, start)?.[1] ?? ''
    do probe += 1
    while (text.includes(String(probe)))
    return {
      start: start - label.length,
      digitsStart: match.index + 1,
      end: match.index + match[0].length,
      label,
      digits: match[0].slice(1),
      probe: String(probe),
    }
  })
}

// Replaces each mention's number with `numberOf(mention)`, spelling those in
// `asTq` as `tq-`.
function respell(
  text: string,
  mentions: Mention[],
  asTq: Set<Mention>,
  numberOf: (mention: Mention) => string,
): string {
  let result = ''
  let end = 0
  for (const mention of mentions) {
    const [from, prefix] = asTq.has(mention)
      ? [mention.start, 'tq-']
      : [mention.digitsStart, '']
    result += text.slice(end, from) + prefix + numberOf(mention)
    end = mention.end
  }
  return result + text.slice(end)
}

async function parseDoc(markdown: string): Promise<Node | undefined> {
  return (await parseMarkdown(markdown)).unwrapOr(undefined)
}

// Every referenced number, in order. Code and labeled link text are left out
// the same way the app leaves them out.
function referencedNumbers(doc: Node | undefined): string[] {
  if (doc == null) return []
  return collectTextBlockRuns(doc).flatMap((run) =>
    [...run.text.matchAll(REFERENCE)].map((match) => String(Number(match[1]))),
  )
}

async function planRewrite(
  text: string,
  skipReason: (number: number) => SkipReason | undefined,
): Promise<{ text: string; refs: number; skipped: SkipReason[] }> {
  const mentions = findMentions(text)
  const unchanged = (skipped: SkipReason[]) => ({ text, refs: 0, skipped })
  const unverifiable = () =>
    unchanged(mentions.map((): SkipReason => 'unverifiable'))
  if (mentions.length === 0) return unchanged([])

  const probeText = respell(text, mentions, new Set(), (m) => m.probe)
  const original = await parseDoc(text)
  const probeDoc = await parseDoc(probeText)
  // A body that doesn't parse has no references in production either.
  if (original == null || probeDoc == null) return unchanged([])
  // Probing must not alter the document (it would for a `[#12]` link
  // reference), or what it tells about each mention is wrong.
  const probeJson = JSON.stringify(probeDoc.toJSON())
  const digitsByProbe = new Map(mentions.map((m) => [m.probe, m.digits]))
  const restored = probeJson.replace(
    /\d{9}/g,
    (number) => digitsByProbe.get(number) ?? number,
  )
  if (restored !== JSON.stringify(original.toJSON())) return unverifiable()

  const referenced = new Set(referencedNumbers(probeDoc))
  const plain = probeDoc.textBetween(0, probeDoc.content.size, '￼', ' ')
  const skipped: SkipReason[] = []
  const candidates = mentions.filter((m) => {
    if (!referenced.has(m.probe)) return false
    const at = plain.indexOf(`#${m.probe}`)
    const reason =
      matchAt(OTHER_TRACKER, plain, at) != null
        ? 'otherTracker'
        : skipReason(Number(m.digits))
    if (reason != null) skipped.push(reason)
    return reason == null
  })

  // `/#12` or `#12-foo` stop being references once spelled `tq-`.
  const allAsTq = respell(text, mentions, new Set(candidates), (m) => m.probe)
  const stillReferenced = new Set(referencedNumbers(await parseDoc(allAsTq)))
  const kept = new Set<Mention>()
  for (const m of candidates) {
    if (stillReferenced.has(m.probe)) kept.add(m)
    else skipped.push('wouldStopReferring')
  }
  if (kept.size === 0) return unchanged(skipped)

  // The rewrite must change nothing but the spelling, and keep every reference.
  const tqDoc = await parseDoc(respell(text, mentions, kept, (m) => m.probe))
  const labelByProbe = new Map([...kept].map((m) => [m.probe, m.label]))
  const undone = JSON.stringify(tqDoc?.toJSON()).replace(
    /tq-(\d{9})/g,
    (spelled, probe: string) => {
      const label = labelByProbe.get(probe)
      return label == null ? spelled : `${label}#${probe}`
    },
  )
  const rewritten = respell(text, mentions, kept, (m) => m.digits)
  if (
    undone !== probeJson ||
    referencedNumbers(await parseDoc(rewritten)).join() !==
      referencedNumbers(original).join()
  ) {
    return unverifiable()
  }
  return { text: rewritten, refs: kept.size, skipped }
}

// The bodies to rewrite. `task_waits.body` and description templates are not
// among them.
const BODY_COLUMNS = [
  { table: tasks, key: tasks.id, body: tasks.description },
  { table: projects, key: projects.id, body: projects.description },
  {
    table: recurringTaskTemplates,
    key: recurringTaskTemplates.id,
    body: recurringTaskTemplates.description,
  },
  {
    table: taskPages,
    key: taskPages.id,
    body: taskPages.content,
    only: eq(taskPages.format, 'markdown'),
  },
  { table: taskComments, key: taskComments.id, body: taskComments.content },
  { table: memos, key: memos.context, body: memos.content },
  {
    table: taskChecklistItems,
    key: taskChecklistItems.id,
    body: taskChecklistItems.content,
  },
  {
    table: taskChecklistItems,
    key: taskChecklistItems.id,
    body: taskChecklistItems.note,
  },
]

// Without `apply`, only counts. Bodies are read one at a time to fit the small
// memory limit of the API container, and written without touching
// `updated_at`.
export async function rewriteStoredTaskMentions({
  apply,
  print,
}: {
  apply: boolean
  print: (result: object) => void
}): Promise<void> {
  const taskCreatedAt = new Map(
    (
      await db
        .select({ number: tasks.number, createdAt: tasks.createdAt })
        .from(tasks)
    ).map((task) => [task.number, task.createdAt]),
  )
  const columns: Record<string, object> = {}
  for (const { table, key, body, only } of BODY_COLUMNS) {
    const counts = {
      bodies: 0,
      refs: 0,
      conflicted: 0,
      skippedRefs: {
        otherTracker: 0,
        noSuchTask: 0,
        taskNewerThanBody: 0,
        wouldStopReferring: 0,
        unverifiable: 0,
      },
    }
    columns[`${getTableName(table)}.${body.name}`] = counts
    const ids = await db
      .select({ id: key })
      .from(table)
      .where(and(like(body, '%#%'), only))
    for (const { id } of ids) {
      const [row] = await db
        .select({ text: body, updatedAt: table.updatedAt })
        .from(table)
        .where(eq(key, id))
      if (row?.text == null) continue
      const plan = await planRewrite(row.text, (number) => {
        const createdAt = taskCreatedAt.get(number)
        if (createdAt == null) return 'noSuchTask'
        return createdAt > row.updatedAt ? 'taskNewerThanBody' : undefined
      })
      for (const reason of plan.skipped) counts.skippedRefs[reason] += 1
      if (plan.refs === 0) continue
      if (apply) {
        // Compare-and-swap, so an edit made since the read survives.
        const updated = await db.execute(
          sql`update ${table} set ${sql.identifier(body.name)} = ${plan.text}
              where ${key} = ${id} and ${body} = ${row.text} returning 1`,
        )
        if (updated.length === 0) {
          counts.conflicted += 1
          continue
        }
      }
      counts.bodies += 1
      counts.refs += plan.refs
    }
  }
  print({ mode: apply ? 'apply' : 'dry-run', columns })
  if (!apply) return

  const ids = await db.select({ id: tasks.id }).from(tasks)
  for (const { id } of ids) await syncTaskLinks(id)
  print({ resyncedTasks: ids.length })
}
