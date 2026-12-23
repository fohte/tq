import { and, asc, eq, isNull, ne, type SQL, sql } from 'drizzle-orm'
import type { PgColumn } from 'drizzle-orm/pg-core'

import type { DbTransaction } from '#db/connection'
import { taskComments, taskLinkParses, taskPages, tasks } from '#db/schema'
import type { NumericOrId } from '#lib/numeric-id'
import {
  EXTRACTION_HASH_SEED,
  extractMentionedTaskRefs,
} from '#services/task-link-references'

export type RefSource =
  | { kind: 'description' }
  | { kind: 'page'; id: string; title: string }
  | { kind: 'comment'; id: string }

function contentHash(content: PgColumn): SQL<string> {
  return sql<string>`md5(${EXTRACTION_HASH_SEED}::text || coalesce(${content}, ''))`
}

const descriptionParse = and(
  eq(taskLinkParses.taskId, tasks.id),
  isNull(taskLinkParses.pageId),
  isNull(taskLinkParses.commentId),
)
const pageParse = and(
  eq(taskLinkParses.taskId, taskPages.taskId),
  eq(taskLinkParses.pageId, taskPages.id),
)
const commentParse = and(
  eq(taskLinkParses.taskId, taskComments.taskId),
  eq(taskLinkParses.commentId, taskComments.id),
)

// HTML pages are excluded: their markup can contain numeric character
// references (e.g. `&#47;`) that MENTION_PATTERN would misread as a task
// mention.
function markdownPagesOf(taskId: string) {
  return and(eq(taskPages.taskId, taskId), ne(taskPages.format, 'html'))
}

// Unchanged bodies are hashed in the database but never loaded or re-parsed.
// `for key share` keeps a concurrent delete from breaking the insert's FKs.
async function parseStaleBodies(
  tx: DbTransaction,
  taskId: string,
): Promise<void> {
  const descriptions = await tx
    .select({
      content: sql<string>`coalesce(${tasks.description}, '')`,
      contentHash: contentHash(tasks.description),
    })
    .from(tasks)
    .leftJoin(taskLinkParses, descriptionParse)
    .where(
      and(
        eq(tasks.id, taskId),
        sql`${taskLinkParses.contentHash} is distinct from ${contentHash(tasks.description)}`,
      ),
    )
    .for('key share', { of: tasks })
  const pages = await tx
    .select({
      pageId: taskPages.id,
      content: taskPages.content,
      contentHash: contentHash(taskPages.content),
    })
    .from(taskPages)
    .leftJoin(taskLinkParses, pageParse)
    .where(
      and(
        markdownPagesOf(taskId),
        sql`${taskLinkParses.contentHash} is distinct from ${contentHash(taskPages.content)}`,
      ),
    )
    .for('key share', { of: taskPages })
  const comments = await tx
    .select({
      commentId: taskComments.id,
      content: taskComments.content,
      contentHash: contentHash(taskComments.content),
    })
    .from(taskComments)
    .leftJoin(taskLinkParses, commentParse)
    .where(
      and(
        eq(taskComments.taskId, taskId),
        sql`${taskLinkParses.contentHash} is distinct from ${contentHash(taskComments.content)}`,
      ),
    )
    .for('key share', { of: taskComments })

  const stale: {
    pageId?: string
    commentId?: string
    content: string
    contentHash: string
  }[] = [...descriptions, ...pages, ...comments]
  if (stale.length === 0) return

  // Parse bodies one by one: joined, an unterminated backtick in one could pair
  // with one in the next and hide a real mention as code.
  const rows = await Promise.all(
    stale.map(async ({ content, ...body }) => ({
      ...body,
      taskId,
      refs: await extractMentionedTaskRefs(content),
    })),
  )
  await tx
    .insert(taskLinkParses)
    .values(rows)
    .onConflictDoUpdate({
      target: [
        taskLinkParses.taskId,
        taskLinkParses.pageId,
        taskLinkParses.commentId,
      ],
      set: {
        contentHash: sql`excluded.content_hash`,
        refs: sql`excluded.refs`,
        updatedAt: sql`now()`,
      },
    })
}

// Returns the refs of the description, Markdown pages, and comments, in that
// order. Writes: first stores fresh parse results for new or changed bodies.
export async function loadBodyRefs(
  tx: DbTransaction,
  taskId: string,
): Promise<{ source: RefSource; refs: NumericOrId[] }[]> {
  await parseStaleBodies(tx, taskId)

  const descriptions = await tx
    .select({ refs: taskLinkParses.refs })
    .from(tasks)
    .innerJoin(taskLinkParses, descriptionParse)
    .where(eq(tasks.id, taskId))
  const pages = await tx
    .select({
      id: taskPages.id,
      title: taskPages.title,
      refs: taskLinkParses.refs,
    })
    .from(taskPages)
    .innerJoin(taskLinkParses, pageParse)
    .where(markdownPagesOf(taskId))
    .orderBy(asc(taskPages.createdAt))
  const comments = await tx
    .select({ id: taskComments.id, refs: taskLinkParses.refs })
    .from(taskComments)
    .innerJoin(taskLinkParses, commentParse)
    .where(eq(taskComments.taskId, taskId))
    .orderBy(asc(taskComments.createdAt))

  return [
    ...descriptions.map(({ refs }) => ({
      source: { kind: 'description' as const },
      refs,
    })),
    ...pages.map(({ id, title, refs }) => ({
      source: { kind: 'page' as const, id, title },
      refs,
    })),
    ...comments.map(({ id, refs }) => ({
      source: { kind: 'comment' as const, id },
      refs,
    })),
  ]
}
