import { and, eq } from 'drizzle-orm'

import type { DbTransaction } from '#db/connection'
import { agentSessions, taskAgentSessions } from '#db/schema'
import type { AgentProvider } from '#schemas/agent-session'
import { agentProviderSchema } from '#schemas/agent-session'

// Claude Code's own `cleanupPeriodDays` setting (default 30 days) already
// deletes the transcript a session would resume from, so a row idle past
// this age can never be resumed regardless of what tq does with it:
// https://code.claude.com/docs/en/settings-reference#cleanupperioddays
export const STALE_SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

export function parseAgentProvider(value: string): AgentProvider | undefined {
  const parsed = agentProviderSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

export function findAgentSessionBySessionId(
  tx: DbTransaction,
  provider: AgentProvider,
  sessionId: string,
) {
  return tx.query.agentSessions.findFirst({
    where: and(
      eq(agentSessions.provider, provider),
      eq(agentSessions.sessionId, sessionId),
    ),
  })
}

export async function listTaskIdsForSession(
  tx: DbTransaction,
  agentSessionId: string,
): Promise<string[]> {
  const links = await tx
    .select({ taskId: taskAgentSessions.taskId })
    .from(taskAgentSessions)
    .where(eq(taskAgentSessions.agentSessionId, agentSessionId))

  return links.map(({ taskId }) => taskId).sort()
}

export function agentSessionToResponse(
  session: typeof agentSessions.$inferSelect,
) {
  return {
    ...agentSessionSummaryToResponse(session),
    lastMessage: session.lastMessage,
  }
}

export const agentSessionSummaryColumns = {
  id: agentSessions.id,
  provider: agentSessions.provider,
  sessionId: agentSessions.sessionId,
  parentSessionId: agentSessions.parentSessionId,
  context: agentSessions.context,
  cwd: agentSessions.cwd,
  label: agentSessions.label,
  customLabel: agentSessions.customLabel,
  startedAt: agentSessions.startedAt,
  lastActiveAt: agentSessions.lastActiveAt,
  endedAt: agentSessions.endedAt,
  archivedAt: agentSessions.archivedAt,
}

type AgentSessionSummary = Pick<
  typeof agentSessions.$inferSelect,
  keyof typeof agentSessionSummaryColumns
>

export function agentSessionSummaryToResponse(session: AgentSessionSummary) {
  return {
    id: session.id,
    provider: session.provider,
    sessionId: session.sessionId,
    parentSessionId: session.parentSessionId,
    context: session.context,
    cwd: session.cwd,
    label: session.label,
    customLabel: session.customLabel,
    startedAt: session.startedAt.toISOString(),
    lastActiveAt: session.lastActiveAt.toISOString(),
    endedAt: session.endedAt?.toISOString() ?? null,
    archivedAt: session.archivedAt?.toISOString() ?? null,
  }
}
