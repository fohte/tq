import { and, eq } from 'drizzle-orm'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { app } from '#app'
import { db } from '#db/connection'
import { taskAgentSessions } from '#db/schema'
import { type ChangeEvent, subscribeToChangeEvents } from '#lib/change-events'
import { assertDefined, jsonBody, setupTestDb } from '#testing'

setupTestDb()

let stopWatchingChanges: (() => void) | undefined

afterEach(() => {
  stopWatchingChanges?.()
  stopWatchingChanges = undefined
  vi.useRealTimers()
})

const TEST_UUID = '550e8400-e29b-41d4-a716-446655440000'

interface AgentSessionResponse {
  id: string
  provider: string
  sessionId: string
  parentSessionId: string | null
  context: 'work' | 'personal'
  cwd: string
  label: string | null
  lastMessage: string | null
  customLabel: string | null
  startedAt: string
  lastActiveAt: string
  endedAt: string | null
  archivedAt: string | null
}

interface TaskAgentSessionResponse extends Omit<
  AgentSessionResponse,
  'lastMessage'
> {
  taskId: string
  taskNumber: number
  taskTitle: string
  taskParentId: string | null
  taskStatus: 'todo' | 'completed'
  linkedAt: string
}

function normalizeSession(session: AgentSessionResponse) {
  return {
    ...session,
    startedAt: 'DATE',
    lastActiveAt: 'DATE',
    endedAt: session.endedAt === null ? null : 'DATE',
    archivedAt: session.archivedAt === null ? null : 'DATE',
  }
}

function normalizeTaskSession(
  session: AgentSessionResponse,
): Omit<AgentSessionResponse, 'lastMessage'> {
  const taskSession: Omit<AgentSessionResponse, 'lastMessage'> = { ...session }
  Reflect.deleteProperty(taskSession, 'lastMessage')
  return taskSession
}

function responseWithBody<T>(status: number, body: T) {
  return { status, body }
}

function responseWithInheritedLink<T>(
  tasks: T,
  link: typeof taskAgentSessions.$inferSelect,
) {
  return {
    tasks,
    inheritedLink: {
      taskId: link.taskId,
      agentSessionId: link.agentSessionId,
      linkedAt: link.linkedAt.toISOString(),
    },
  }
}

function watchChangeEvents(): ChangeEvent[] {
  const events: ChangeEvent[] = []
  stopWatchingChanges = subscribeToChangeEvents((event) => events.push(event))
  return events
}

describe('agent sessions API', () => {
  describe('POST /api/agent-sessions', () => {
    it('creates a new session on first report', async () => {
      const res = await upsertSession({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: 'Working on tq',
        lastMessage: 'Implemented the feature',
      })

      expect(res.status).toBe(200)
      const body = await jsonBody<AgentSessionResponse>(res)
      assertDefined(body.id)
      expect(normalizeSession(body)).toEqual({
        id: body.id,
        provider: 'claude_code',
        sessionId: 'session-1',
        parentSessionId: null,
        context: 'work',
        cwd: '/home/fohte/project',
        label: 'Working on tq',
        lastMessage: 'Implemented the feature',
        customLabel: null,
        startedAt: 'DATE',
        lastActiveAt: 'DATE',
        endedAt: null,
        archivedAt: null,
      })
    })

    it('defaults context to personal when omitted', async () => {
      const res = await upsertSession({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/home/fohte/project',
        label: null,
        lastMessage: null,
      })

      expect(res.status).toBe(200)
      const body = await jsonBody<AgentSessionResponse>(res)
      expect(normalizeSession(body)).toEqual({
        id: body.id,
        provider: 'claude_code',
        sessionId: 'session-1',
        parentSessionId: null,
        context: 'personal',
        cwd: '/home/fohte/project',
        label: null,
        lastMessage: null,
        customLabel: null,
        startedAt: 'DATE',
        lastActiveAt: 'DATE',
        endedAt: null,
        archivedAt: null,
      })
    })

    it('updates label, last message, and last active time on a later report, preserving startedAt', async () => {
      const created = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'session-1',
          cwd: '/home/fohte/project',
          context: 'work',
          label: 'First label',
          lastMessage: 'First message',
        },
        '2030-01-01T00:00:00.000Z',
      )

      const body = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'session-1',
          cwd: '/home/fohte/project',
          context: 'work',
          label: 'Second label',
          lastMessage: 'Second message',
        },
        '2030-01-02T00:00:00.000Z',
      )

      // `startedAt` defaults from Postgres's `now()`, frozen at this test's
      // transaction start (see setupTestDb), so faking JS time above only
      // moves `lastActiveAt` — letting this check pin the exact value instead
      // of normalizing it away.
      expect(body).toEqual({
        id: created.id,
        provider: 'claude_code',
        sessionId: 'session-1',
        parentSessionId: null,
        context: 'work',
        cwd: '/home/fohte/project',
        label: 'Second label',
        lastMessage: 'Second message',
        customLabel: null,
        startedAt: created.startedAt,
        lastActiveAt: '2030-01-02T00:00:00.000Z',
        endedAt: null,
        archivedAt: null,
      })
    })

    it('clears endedAt when the session reports activity again after ending', async () => {
      const ended = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: 'A label',
        lastMessage: 'A message',
        ended: true,
      })
      assertDefined(ended.endedAt)

      const res = await upsertSession({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: 'A label',
        lastMessage: 'A message',
      })

      expect(res.status).toBe(200)
      const body = await jsonBody<AgentSessionResponse>(res)
      expect(normalizeSession(body)).toEqual({
        id: ended.id,
        provider: 'claude_code',
        sessionId: 'session-1',
        parentSessionId: null,
        context: 'work',
        cwd: '/home/fohte/project',
        label: 'A label',
        lastMessage: 'A message',
        customLabel: null,
        startedAt: 'DATE',
        lastActiveAt: 'DATE',
        endedAt: null,
        archivedAt: null,
      })
    })

    it('keeps a human-assigned custom label across later reports', async () => {
      const created = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: 'First label',
        lastMessage: 'First message',
      })

      await patchCustomLabel(created.id, 'My custom name')

      const res = await upsertSession({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: 'Second label',
        lastMessage: 'Second message',
      })

      expect(res.status).toBe(200)
      const body = await jsonBody<AgentSessionResponse>(res)
      expect(normalizeSession(body)).toEqual({
        id: created.id,
        provider: 'claude_code',
        sessionId: 'session-1',
        parentSessionId: null,
        context: 'work',
        cwd: '/home/fohte/project',
        label: 'Second label',
        lastMessage: 'Second message',
        customLabel: 'My custom name',
        startedAt: 'DATE',
        lastActiveAt: 'DATE',
        endedAt: null,
        archivedAt: null,
      })
    })

    it('sets endedAt when reporting the session as ended', async () => {
      const created = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: 'A label',
        lastMessage: 'A message',
      })

      const res = await upsertSession({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: 'A label',
        lastMessage: 'A message',
        ended: true,
      })

      expect(res.status).toBe(200)
      const body = await jsonBody<AgentSessionResponse>(res)
      expect(normalizeSession(body)).toEqual({
        id: created.id,
        provider: 'claude_code',
        sessionId: 'session-1',
        parentSessionId: null,
        context: 'work',
        cwd: '/home/fohte/project',
        label: 'A label',
        lastMessage: 'A message',
        customLabel: null,
        startedAt: 'DATE',
        lastActiveAt: 'DATE',
        endedAt: 'DATE',
        archivedAt: null,
      })
    })

    it('keeps archivedAt when an ended report arrives after archiving', async () => {
      const created = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'archive-session-1',
        cwd: '/tmp/archive-test',
        context: 'work',
        label: 'Archive test session',
        lastMessage: 'Archive test message',
      })
      await archiveSession('claude_code', 'archive-session-1')

      const res = await upsertSession({
        provider: 'claude_code',
        sessionId: 'archive-session-1',
        cwd: '/tmp/archive-test',
        context: 'work',
        label: 'Archive test session',
        lastMessage: 'Archive test message',
        ended: true,
      })

      expect(
        responseWithBody(
          res.status,
          normalizeSession(await jsonBody<AgentSessionResponse>(res)),
        ),
      ).toEqual({
        status: 200,
        body: {
          id: created.id,
          provider: 'claude_code',
          sessionId: 'archive-session-1',
          parentSessionId: null,
          context: 'work',
          cwd: '/tmp/archive-test',
          label: 'Archive test session',
          lastMessage: 'Archive test message',
          customLabel: null,
          startedAt: 'DATE',
          lastActiveAt: 'DATE',
          endedAt: 'DATE',
          archivedAt: 'DATE',
        },
      })
    })

    it('clears archivedAt when the session reports activity again', async () => {
      await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'archive-session-2',
        cwd: '/tmp/archive-test',
        context: 'work',
        label: 'Archive test session',
        lastMessage: 'Archive test message',
        ended: true,
      })
      await archiveSession('claude_code', 'archive-session-2')

      const res = await upsertSession({
        provider: 'claude_code',
        sessionId: 'archive-session-2',
        cwd: '/tmp/archive-test',
        context: 'work',
        label: 'Archive test session',
        lastMessage: 'Archive test message',
      })

      const body = await jsonBody<AgentSessionResponse>(res)
      expect(responseWithBody(res.status, normalizeSession(body))).toEqual({
        status: 200,
        body: {
          id: body.id,
          provider: 'claude_code',
          sessionId: 'archive-session-2',
          parentSessionId: null,
          context: 'work',
          cwd: '/tmp/archive-test',
          label: 'Archive test session',
          lastMessage: 'Archive test message',
          customLabel: null,
          startedAt: 'DATE',
          lastActiveAt: 'DATE',
          endedAt: null,
          archivedAt: null,
        },
      })
    })

    it('records the parent session id on first report', async () => {
      const res = await upsertSession({
        provider: 'claude_code',
        sessionId: 'child-session',
        parentSessionId: 'parent-session',
        cwd: '/home/fohte/project',
        label: null,
        lastMessage: null,
      })

      expect(res.status).toBe(200)
      const body = await jsonBody<AgentSessionResponse>(res)
      expect(normalizeSession(body)).toEqual({
        id: body.id,
        provider: 'claude_code',
        sessionId: 'child-session',
        parentSessionId: 'parent-session',
        context: 'personal',
        cwd: '/home/fohte/project',
        label: null,
        lastMessage: null,
        customLabel: null,
        startedAt: 'DATE',
        lastActiveAt: 'DATE',
        endedAt: null,
        archivedAt: null,
      })
    })

    it('does not overwrite the recorded parent session id on a later report', async () => {
      const created = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'child-session',
          parentSessionId: 'parent-session',
          cwd: '/home/fohte/project',
          label: null,
          lastMessage: null,
        },
        '2030-01-01T00:00:00.000Z',
      )

      const body = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'child-session',
          parentSessionId: 'a-different-parent',
          cwd: '/home/fohte/project',
          label: null,
          lastMessage: null,
        },
        '2030-01-02T00:00:00.000Z',
      )

      expect(body).toEqual({
        ...created,
        parentSessionId: 'parent-session',
        lastActiveAt: '2030-01-02T00:00:00.000Z',
      })
    })

    it('links to every task the parent is linked to', async () => {
      const task = await createTask('My task')
      const parent = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'parent-session',
        cwd: '/home/fohte/project',
        label: null,
        lastMessage: null,
      })
      await postLink(task.id, parent.id)

      const child = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'child-session',
        parentSessionId: 'parent-session',
        cwd: '/home/fohte/project',
        label: null,
        lastMessage: null,
      })

      const tasksRes = await app.request(
        `/api/agent-sessions/${child.id}/tasks`,
      )
      const [inheritedLink] = await db
        .select()
        .from(taskAgentSessions)
        .where(
          and(
            eq(taskAgentSessions.taskId, task.id),
            eq(taskAgentSessions.agentSessionId, child.id),
          ),
        )
      assertDefined(inheritedLink)

      expect(
        responseWithInheritedLink(
          await jsonBody<{ id: string }[]>(tasksRes),
          inheritedLink,
        ),
      ).toEqual({
        tasks: [
          {
            id: task.id,
            number: task.number,
            title: 'My task',
            status: 'todo',
          },
        ],
        inheritedLink: {
          taskId: task.id,
          agentSessionId: child.id,
          linkedAt: child.startedAt,
        },
      })
    })

    it('does not link to any task when the parent session is unresolvable', async () => {
      const child = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'child-session',
        parentSessionId: 'nonexistent-parent',
        cwd: '/home/fohte/project',
        label: null,
        lastMessage: null,
      })

      const tasksRes = await app.request(
        `/api/agent-sessions/${child.id}/tasks`,
      )
      expect(await tasksRes.json()).toEqual([])
    })

    it('does not re-add a task link on a later report of an already-known session', async () => {
      const task = await createTask('My task')
      const parent = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'parent-session',
        cwd: '/home/fohte/project',
        label: null,
        lastMessage: null,
      })
      await postLink(task.id, parent.id)
      const child = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'child-session',
        parentSessionId: 'parent-session',
        cwd: '/home/fohte/project',
        label: null,
        lastMessage: null,
      })
      await app.request(`/api/tasks/${task.id}/agent-sessions/${child.id}`, {
        method: 'DELETE',
      })

      await upsertSession({
        provider: 'claude_code',
        sessionId: 'child-session',
        parentSessionId: 'parent-session',
        cwd: '/home/fohte/project',
        label: null,
        lastMessage: null,
      })

      const tasksRes = await app.request(
        `/api/agent-sessions/${child.id}/tasks`,
      )
      expect(await tasksRes.json()).toEqual([])
    })

    it('prunes sessions inactive for more than 30 days on any later report', async () => {
      const task = await createTask('Task with stale session')
      const stale = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'stale-session',
          cwd: '/home/fohte/project',
          label: null,
          lastMessage: null,
        },
        '2030-01-01T00:00:00.000Z',
      )
      const staleCodex = await upsertSessionAtTime(
        {
          provider: 'codex',
          sessionId: 'stale-session',
          cwd: '/home/fohte/project',
          label: null,
          lastMessage: null,
        },
        '2030-01-01T00:00:00.000Z',
      )
      await postLink(task.id, stale.id)
      await postLink(task.id, staleCodex.id)
      const events = watchChangeEvents()

      // 41 days later, comfortably past the 30-day threshold.
      await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'fresh-session',
          cwd: '/home/fohte/project',
          label: null,
          lastMessage: null,
        },
        '2030-02-11T00:00:00.000Z',
      )

      const staleRes = await app.request(`/api/agent-sessions/${stale.id}`)
      const staleCodexRes = await app.request(
        `/api/agent-sessions/${staleCodex.id}`,
      )
      expect(staleRes.status).toBe(404)

      const freshRes = await app.request(
        '/api/agent-sessions/by-session/claude_code/fresh-session',
      )
      const snapshot = () => ({
        staleStatus: staleRes.status,
        staleCodexStatus: staleCodexRes.status,
        freshStatus: freshRes.status,
        events,
      })

      expect(snapshot()).toEqual({
        staleStatus: 404,
        staleCodexStatus: 404,
        freshStatus: 200,
        events: [
          {
            resource: 'agent_session',
            id: null,
            origin: null,
            taskIds: [task.id],
            providerSessionIds: [
              { provider: 'claude_code', sessionId: 'fresh-session' },
              { provider: 'claude_code', sessionId: 'stale-session' },
              { provider: 'codex', sessionId: 'stale-session' },
            ],
          },
        ],
      })
    })
  })

  describe('GET /api/agent-sessions', () => {
    it('requires a valid limit even when sessionId is specified', async () => {
      const responses = await Promise.all([
        app.request('/api/agent-sessions'),
        app.request('/api/agent-sessions?sessionId=some-session'),
        app.request('/api/agent-sessions?limit=0'),
        app.request('/api/agent-sessions?limit=101'),
      ])

      expect(responses.map((response) => response.status)).toEqual([
        400, 400, 400, 400,
      ])
    })

    it('returns an empty list when no sessions exist', async () => {
      const res = await app.request('/api/agent-sessions?limit=unlimited')

      expect(responseWithBody(res.status, await res.json())).toEqual({
        status: 200,
        body: [],
      })
    })

    it('returns sessions ordered by most recently active first', async () => {
      // lastActiveAt is set from application-side `new Date()`, not
      // Postgres's frozen `now()`, so two real back-to-back calls aren't
      // guaranteed distinct — fake time to force a deterministic order.
      const older = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'older',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-01T00:00:00.000Z',
      )
      const newer = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'newer',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-02T00:00:00.000Z',
      )

      const res = await app.request('/api/agent-sessions?limit=unlimited')

      expect(
        responseWithBody(
          res.status,
          await jsonBody<AgentSessionResponse[]>(res),
        ),
      ).toEqual({
        status: 200,
        body: [newer, older],
      })
    })

    it('limits the session list to the requested number of rows', async () => {
      await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'older',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-01T00:00:00.000Z',
      )
      const newer = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'newer',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-02T00:00:00.000Z',
      )

      const res = await app.request('/api/agent-sessions?limit=1')

      expect(
        responseWithBody(
          res.status,
          await jsonBody<AgentSessionResponse[]>(res),
        ),
      ).toEqual({
        status: 200,
        body: [newer],
      })
    })

    it('filters to the given sessionId values when repeated in the query', async () => {
      const older = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'older',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-01T00:00:00.000Z',
      )
      const newer = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'newer',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-02T00:00:00.000Z',
      )
      await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'excluded',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-03T00:00:00.000Z',
      )

      const res = await app.request(
        '/api/agent-sessions?sessionId=older&sessionId=newer&limit=unlimited',
      )

      expect(
        responseWithBody(
          res.status,
          await jsonBody<AgentSessionResponse[]>(res),
        ),
      ).toEqual({
        status: 200,
        body: [newer, older],
      })
    })
  })

  describe('GET /api/agent-sessions/:id', () => {
    it('returns a single session', async () => {
      const created = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: 'A label',
        lastMessage: 'A message',
      })

      const res = await app.request(`/api/agent-sessions/${created.id}`)

      expect(res.status).toBe(200)
      expect(await jsonBody<AgentSessionResponse>(res)).toEqual(created)
    })

    it('returns 404 for a non-existent session', async () => {
      const res = await app.request(`/api/agent-sessions/${TEST_UUID}`)

      expect(res.status).toBe(404)
    })
  })

  describe('GET /api/agent-sessions/by-task', () => {
    it('requires taskIds, active, and limit even when sessionId is specified', async () => {
      const responses = await Promise.all([
        app.request('/api/agent-sessions/by-task'),
        app.request(
          '/api/agent-sessions/by-task?sessionId=session-1&active=all&limit=unlimited',
        ),
        app.request(
          '/api/agent-sessions/by-task?sessionId=session-1&taskIds=all&limit=unlimited',
        ),
        app.request(
          '/api/agent-sessions/by-task?sessionId=session-1&taskIds=all&active=all',
        ),
      ])

      expect(responses.map((response) => response.status)).toEqual([
        400, 400, 400, 400,
      ])
    })

    it('returns an empty list when no sessions are linked', async () => {
      const res = await app.request(
        '/api/agent-sessions/by-task?taskIds=all&active=all&limit=unlimited',
      )

      expect(responseWithBody(res.status, await res.json())).toEqual({
        status: 200,
        body: [],
      })
    })

    it('returns both sessions linked to a single task', async () => {
      const task = await createTask('My task')
      const older = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'session-1',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-01T00:00:00.000Z',
      )
      const newer = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'session-2',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-02T00:00:00.000Z',
      )
      await postLink(task.id, older.id)
      await postLink(task.id, newer.id)

      const res = await app.request(
        '/api/agent-sessions/by-task?taskIds=all&active=all&limit=unlimited',
      )

      expect(
        responseWithBody(
          res.status,
          await jsonBody<TaskAgentSessionResponse[]>(res),
        ),
      ).toEqual({
        status: 200,
        body: [
          {
            taskId: task.id,
            taskNumber: task.number,
            taskTitle: task.title,
            taskParentId: null,
            taskStatus: 'todo',
            linkedAt: newer.startedAt,
            ...normalizeTaskSession(newer),
          },
          {
            taskId: task.id,
            taskNumber: task.number,
            taskTitle: task.title,
            taskParentId: null,
            taskStatus: 'todo',
            linkedAt: older.startedAt,
            ...normalizeTaskSession(older),
          },
        ],
      })
    })

    it('returns each session with the taskId of the task it is linked to', async () => {
      const task1 = await createTask('Task 1')
      const task2 = await createTask('Task 2')
      const olderSession = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'session-1',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-01T00:00:00.000Z',
      )
      const newerSession = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'session-2',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-02T00:00:00.000Z',
      )
      await postLink(task1.id, olderSession.id)
      await postLink(task2.id, newerSession.id)

      const res = await app.request(
        '/api/agent-sessions/by-task?taskIds=all&active=all&limit=unlimited',
      )

      expect(
        responseWithBody(
          res.status,
          await jsonBody<TaskAgentSessionResponse[]>(res),
        ),
      ).toEqual({
        status: 200,
        body: [
          {
            taskId: task2.id,
            taskNumber: task2.number,
            taskTitle: task2.title,
            taskParentId: null,
            taskStatus: 'todo',
            linkedAt: newerSession.startedAt,
            ...normalizeTaskSession(newerSession),
          },
          {
            taskId: task1.id,
            taskNumber: task1.number,
            taskTitle: task1.title,
            taskParentId: null,
            taskStatus: 'todo',
            linkedAt: olderSession.startedAt,
            ...normalizeTaskSession(olderSession),
          },
        ],
      })
    })

    it('filters linked rows by taskIds', async () => {
      const includedTask = await createTask('Included task')
      const secondIncludedTask = await createTask('Second included task')
      const excludedTask = await createTask('Excluded task')
      const olderSession = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'older-session',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-01T00:00:00.000Z',
      )
      const newerSession = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'newer-session',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-02T00:00:00.000Z',
      )
      const excludedSession = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'excluded-session',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-03T00:00:00.000Z',
      )
      await postLink(includedTask.id, olderSession.id)
      await postLink(secondIncludedTask.id, newerSession.id)
      await postLink(excludedTask.id, excludedSession.id)

      const res = await app.request(
        `/api/agent-sessions/by-task?taskIds=${includedTask.id}&taskIds=${secondIncludedTask.id}&active=all&limit=unlimited`,
      )

      expect(
        responseWithBody(
          res.status,
          await jsonBody<TaskAgentSessionResponse[]>(res),
        ),
      ).toEqual({
        status: 200,
        body: [
          {
            taskId: secondIncludedTask.id,
            taskNumber: secondIncludedTask.number,
            taskTitle: secondIncludedTask.title,
            taskParentId: null,
            taskStatus: 'todo',
            linkedAt: newerSession.startedAt,
            ...normalizeTaskSession(newerSession),
          },
          {
            taskId: includedTask.id,
            taskNumber: includedTask.number,
            taskTitle: includedTask.title,
            taskParentId: null,
            taskStatus: 'todo',
            linkedAt: olderSession.startedAt,
            ...normalizeTaskSession(olderSession),
          },
        ],
      })
    })

    it('limits linked session rows to the requested number', async () => {
      const task = await createTask('Limited task')
      const older = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'older-session',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-01T00:00:00.000Z',
      )
      const newer = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'newer-session',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-02T00:00:00.000Z',
      )
      await postLink(task.id, older.id)
      await postLink(task.id, newer.id)

      const res = await app.request(
        `/api/agent-sessions/by-task?taskIds=${task.id}&active=all&limit=1`,
      )

      expect(
        responseWithBody(
          res.status,
          await jsonBody<TaskAgentSessionResponse[]>(res),
        ),
      ).toEqual({
        status: 200,
        body: [
          {
            taskId: task.id,
            taskNumber: task.number,
            taskTitle: task.title,
            taskParentId: null,
            taskStatus: 'todo',
            linkedAt: newer.startedAt,
            ...normalizeTaskSession(newer),
          },
        ],
      })
    })

    it('filters by the shared active session definition', async () => {
      const task = await createTask('Activity task')
      const now = Date.now()
      const active = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'active-session',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        new Date(now - 60_000).toISOString(),
      )
      const stale = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'stale-session',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        new Date(now - 31 * 60_000).toISOString(),
      )
      const ended = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'ended-session',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
          ended: true,
        },
        new Date(now - 60_000).toISOString(),
      )
      const archived = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'archived-session',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        new Date(now - 60_000).toISOString(),
      )
      await archiveSession('claude_code', archived.sessionId)
      await Promise.all(
        [active, stale, ended, archived].map((session) =>
          postLink(task.id, session.id),
        ),
      )

      const res = await app.request(
        `/api/agent-sessions/by-task?taskIds=${task.id}&active=true&limit=unlimited`,
      )

      expect(
        responseWithBody(
          res.status,
          await jsonBody<TaskAgentSessionResponse[]>(res),
        ),
      ).toEqual({
        status: 200,
        body: [
          {
            taskId: task.id,
            taskNumber: task.number,
            taskTitle: task.title,
            taskParentId: null,
            taskStatus: 'todo',
            linkedAt: active.startedAt,
            ...normalizeTaskSession(active),
          },
        ],
      })
    })

    it('returns the parent task id for a subtask', async () => {
      const parent = await createTask('Parent task')
      const child = await createTask('Child task', { parentId: parent.id })
      const session = await upsertSessionAtTime(
        {
          provider: 'claude_code',
          sessionId: 'session-1',
          cwd: '/home/fohte/project',
          context: 'work',
          label: null,
          lastMessage: null,
        },
        '2030-01-01T00:00:00.000Z',
      )
      await postLink(child.id, session.id)

      const res = await app.request(
        '/api/agent-sessions/by-task?taskIds=all&active=all&limit=unlimited',
      )

      expect(
        responseWithBody(
          res.status,
          await jsonBody<TaskAgentSessionResponse[]>(res),
        ),
      ).toEqual({
        status: 200,
        body: [
          {
            taskId: child.id,
            taskNumber: child.number,
            taskTitle: child.title,
            taskParentId: parent.id,
            taskStatus: 'todo',
            linkedAt: session.startedAt,
            ...normalizeTaskSession(session),
          },
        ],
      })
    })

    it('filters by multiple session ids', async () => {
      const task = await createTask('My task')
      const sessions: AgentSessionResponse[] = []
      for (const session of [
        {
          sessionId: 'session-1',
          lastActiveAt: '2030-01-01T00:00:00.000Z',
          lastMessage: 'First message',
        },
        {
          sessionId: 'session-2',
          lastActiveAt: '2030-01-02T00:00:00.000Z',
          lastMessage: 'Second message',
        },
        {
          sessionId: 'session-3',
          lastActiveAt: '2030-01-03T00:00:00.000Z',
          lastMessage: 'Third message',
        },
      ]) {
        sessions.push(
          await upsertSessionAtTime(
            {
              provider: 'claude_code',
              sessionId: session.sessionId,
              cwd: '/home/fohte/project',
              context: 'work',
              label: null,
              lastMessage: session.lastMessage,
            },
            session.lastActiveAt,
          ),
        )
      }
      for (const session of sessions) {
        await postLink(task.id, session.id)
      }
      const [firstSession, , thirdSession] = sessions
      assertDefined(firstSession)
      assertDefined(thirdSession)

      const res = await app.request(
        '/api/agent-sessions/by-task?sessionId=session-1&sessionId=session-3&taskIds=all&active=all&limit=unlimited',
      )

      expect(
        responseWithBody(
          res.status,
          await jsonBody<TaskAgentSessionResponse[]>(res),
        ),
      ).toEqual({
        status: 200,
        body: [
          {
            taskId: task.id,
            taskNumber: task.number,
            taskTitle: task.title,
            taskParentId: null,
            taskStatus: 'todo',
            linkedAt: thirdSession.startedAt,
            ...normalizeTaskSession(thirdSession),
          },
          {
            taskId: task.id,
            taskNumber: task.number,
            taskTitle: task.title,
            taskParentId: null,
            taskStatus: 'todo',
            linkedAt: firstSession.startedAt,
            ...normalizeTaskSession(firstSession),
          },
        ],
      })
    })

    it('omits lastMessage from linked session rows', async () => {
      const task = await createTask('My task')
      const session = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: null,
        lastMessage: 'A message that is not needed here',
      })
      await postLink(task.id, session.id)

      const res = await app.request(
        '/api/agent-sessions/by-task?taskIds=all&active=all&limit=unlimited',
      )

      expect(
        responseWithBody(
          res.status,
          await jsonBody<TaskAgentSessionResponse[]>(res),
        ),
      ).toEqual({
        status: 200,
        body: [
          {
            taskId: task.id,
            taskNumber: task.number,
            taskTitle: task.title,
            taskParentId: null,
            taskStatus: 'todo',
            linkedAt: session.startedAt,
            ...normalizeTaskSession(session),
          },
        ],
      })
    })
  })

  describe('PATCH /api/agent-sessions/:id', () => {
    it('sets the custom label', async () => {
      const created = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: 'A label',
        lastMessage: 'A message',
      })

      const res = await patchCustomLabel(created.id, 'my renamed session')

      expect(res.status).toBe(200)
      const body = await jsonBody<AgentSessionResponse>(res)
      expect(body).toEqual({ ...created, customLabel: 'my renamed session' })
    })

    it('clears the custom label when set to null', async () => {
      const created = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: 'A label',
        lastMessage: 'A message',
      })
      await patchCustomLabel(created.id, 'temporary name')

      const res = await patchCustomLabel(created.id, null)

      expect(res.status).toBe(200)
      const body = await jsonBody<AgentSessionResponse>(res)
      expect(body).toEqual({ ...created, customLabel: null })
    })

    it('returns 404 for a non-existent session', async () => {
      const res = await patchCustomLabel(TEST_UUID, 'name')

      expect(res.status).toBe(404)
    })

    it('returns 400 for an empty custom label', async () => {
      const res = await patchCustomLabel(TEST_UUID, '')

      expect(res.status).toBe(400)
    })
  })

  describe('GET /api/agent-sessions/by-session/:provider/:sessionId', () => {
    it('resolves a session by provider and session id', async () => {
      const created = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: 'A label',
        lastMessage: 'A message',
      })

      const res = await app.request(
        '/api/agent-sessions/by-session/claude_code/session-1',
      )

      expect(res.status).toBe(200)
      expect(await jsonBody<AgentSessionResponse>(res)).toEqual(created)
    })

    it('resolves a Codex session by provider and session id', async () => {
      const created = await upsertSessionAndGetBody({
        provider: 'codex',
        sessionId: 'codex-session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: 'A label',
        lastMessage: 'A message',
      })

      const res = await app.request(
        '/api/agent-sessions/by-session/codex/codex-session-1',
      )

      expect(res.status).toBe(200)
      expect(await jsonBody<AgentSessionResponse>(res)).toEqual(created)
    })

    it('returns 404 for a non-existent session id', async () => {
      const res = await app.request(
        '/api/agent-sessions/by-session/claude_code/nonexistent',
      )

      expect(res.status).toBe(404)
    })

    it('returns 404 for an unknown provider', async () => {
      const res = await app.request(
        '/api/agent-sessions/by-session/other_provider/session-1',
      )

      expect(res.status).toBe(404)
    })
  })

  describe('DELETE /api/agent-sessions/by-session/:provider/:sessionId', () => {
    it('deletes a session by provider and session id', async () => {
      const created = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: 'A label',
        lastMessage: 'A message',
      })

      const res = await app.request(
        '/api/agent-sessions/by-session/claude_code/session-1',
        { method: 'DELETE' },
      )

      expect(res.status).toBe(204)
      const getRes = await app.request(`/api/agent-sessions/${created.id}`)
      expect(getRes.status).toBe(404)
    })

    it('deletes a Codex session by provider and session id', async () => {
      const created = await upsertSessionAndGetBody({
        provider: 'codex',
        sessionId: 'codex-session-1',
        cwd: '/home/fohte/project',
        context: 'work',
        label: 'A label',
        lastMessage: 'A message',
      })

      const res = await app.request(
        '/api/agent-sessions/by-session/codex/codex-session-1',
        { method: 'DELETE' },
      )

      expect(res.status).toBe(204)
      const getRes = await app.request(`/api/agent-sessions/${created.id}`)
      expect(getRes.status).toBe(404)
    })

    it('returns 404 for a non-existent session id', async () => {
      const res = await app.request(
        '/api/agent-sessions/by-session/claude_code/nonexistent',
        { method: 'DELETE' },
      )

      expect(res.status).toBe(404)
    })

    it('returns 404 for an unknown provider', async () => {
      const res = await app.request(
        '/api/agent-sessions/by-session/other_provider/session-1',
        { method: 'DELETE' },
      )

      expect(res.status).toBe(404)
    })
  })

  describe('POST /api/agent-sessions/by-session/:provider/:sessionId/archive', () => {
    it('archives a session by provider and session id', async () => {
      const created = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'archive-session-3',
        cwd: '/tmp/archive-test',
        context: 'work',
        label: 'Archive test session',
        lastMessage: 'Archive test message',
      })

      const res = await archiveSession('claude_code', 'archive-session-3')
      const body = await jsonBody<AgentSessionResponse>(res)

      expect(responseWithBody(res.status, normalizeSession(body))).toEqual({
        status: 200,
        body: {
          id: created.id,
          provider: 'claude_code',
          sessionId: 'archive-session-3',
          parentSessionId: null,
          context: 'work',
          cwd: '/tmp/archive-test',
          label: 'Archive test session',
          lastMessage: 'Archive test message',
          customLabel: null,
          startedAt: 'DATE',
          lastActiveAt: 'DATE',
          endedAt: null,
          archivedAt: 'DATE',
        },
      })
    })

    it('archives after the session reports ended', async () => {
      const ended = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'archive-session-4',
        cwd: '/tmp/archive-test',
        context: 'work',
        label: 'Archive test session',
        lastMessage: 'Archive test message',
        ended: true,
      })

      const res = await archiveSession('claude_code', 'archive-session-4')
      const body = await jsonBody<AgentSessionResponse>(res)

      expect(responseWithBody(res.status, normalizeSession(body))).toEqual({
        status: 200,
        body: {
          ...normalizeSession(ended),
          endedAt: 'DATE',
          archivedAt: 'DATE',
        },
      })
    })

    it('returns 404 for a non-existent session id', async () => {
      const res = await archiveSession('claude_code', 'nonexistent')

      expect(
        responseWithBody(res.status, await jsonBody<{ error: string }>(res)),
      ).toEqual({
        status: 404,
        body: { error: 'Agent session not found' },
      })
    })

    it('returns 404 for an unknown provider', async () => {
      const res = await app.request(
        '/api/agent-sessions/by-session/other_provider/session-1/archive',
        { method: 'POST' },
      )

      expect(
        responseWithBody(res.status, await jsonBody<{ error: string }>(res)),
      ).toEqual({
        status: 404,
        body: { error: 'Agent session not found' },
      })
    })
  })

  describe('change event task IDs', () => {
    it('includes inherited task links when a child session is created', async () => {
      const task = await createTask('Linked task')
      const parent = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'parent-session',
        cwd: '/tmp/example',
        label: null,
        lastMessage: null,
      })
      await postLink(task.id, parent.id)
      const events = watchChangeEvents()

      await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'child-session',
        parentSessionId: 'parent-session',
        cwd: '/tmp/example',
        label: null,
        lastMessage: null,
      })

      expect(events).toEqual([
        {
          resource: 'agent_session',
          id: null,
          origin: null,
          taskIds: [task.id],
          providerSessionIds: [
            { provider: 'claude_code', sessionId: 'child-session' },
          ],
        },
      ])
    })

    it('uses an empty task ID list for an unlinked session', async () => {
      const events = watchChangeEvents()

      await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'unlinked-session',
        cwd: '/tmp/example',
        label: null,
        lastMessage: null,
      })

      expect(events).toEqual([
        {
          resource: 'agent_session',
          id: null,
          origin: null,
          taskIds: [],
          providerSessionIds: [
            { provider: 'claude_code', sessionId: 'unlinked-session' },
          ],
        },
      ])
    })

    it('includes every linked task when a session is updated', async () => {
      const firstTask = await createTask('First linked task')
      const secondTask = await createTask('Second linked task')
      const session = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/tmp/example',
        label: null,
        lastMessage: null,
      })
      await postLink(firstTask.id, session.id)
      await postLink(secondTask.id, session.id)
      const events = watchChangeEvents()

      await patchCustomLabel(session.id, 'renamed session')

      expect(events).toEqual([
        {
          resource: 'agent_session',
          id: session.id,
          origin: null,
          taskIds: [firstTask.id, secondTask.id].sort(),
          providerSessionIds: [
            { provider: 'claude_code', sessionId: 'session-1' },
          ],
        },
      ])
    })

    it('includes linked tasks before deleting the cascading session links', async () => {
      const task = await createTask('Linked task')
      const session = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/tmp/example',
        label: null,
        lastMessage: null,
      })
      await postLink(task.id, session.id)
      const events = watchChangeEvents()

      const response = await app.request(
        '/api/agent-sessions/by-session/claude_code/session-1',
        { method: 'DELETE' },
      )

      const snapshot = () => ({ status: response.status, events })

      expect(snapshot()).toEqual({
        status: 204,
        events: [
          {
            resource: 'agent_session',
            id: 'claude_code',
            origin: null,
            taskIds: [task.id],
            providerSessionIds: [
              { provider: 'claude_code', sessionId: 'session-1' },
            ],
          },
        ],
      })
    })

    it('includes linked tasks when a session is archived', async () => {
      const task = await createTask('Linked task')
      const session = await upsertSessionAndGetBody({
        provider: 'claude_code',
        sessionId: 'session-1',
        cwd: '/tmp/example',
        label: null,
        lastMessage: null,
      })
      await postLink(task.id, session.id)
      const events = watchChangeEvents()

      const response = await archiveSession('claude_code', 'session-1')

      const snapshot = () => ({ status: response.status, events })

      expect(snapshot()).toEqual({
        status: 200,
        events: [
          {
            resource: 'agent_session',
            id: 'claude_code',
            origin: null,
            taskIds: [task.id],
            providerSessionIds: [
              { provider: 'claude_code', sessionId: 'session-1' },
            ],
          },
        ],
      })
    })
  })
})

interface UpsertSessionInput {
  provider: 'claude_code' | 'codex'
  sessionId: string
  parentSessionId?: string
  cwd: string
  context?: 'work' | 'personal'
  label: string | null
  lastMessage: string | null
  ended?: boolean
}

function upsertSession(input: UpsertSessionInput) {
  return app.request('/api/agent-sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

function archiveSession(provider: string, sessionId: string) {
  return app.request(
    `/api/agent-sessions/by-session/${provider}/${sessionId}/archive`,
    { method: 'POST' },
  )
}

async function upsertSessionAndGetBody(input: UpsertSessionInput) {
  const res = await upsertSession(input)
  if (res.status !== 200) {
    throw new Error(
      `Failed to upsert agent session: ${String(res.status)} ${await res.text()}`,
    )
  }
  return jsonBody<AgentSessionResponse>(res)
}

async function upsertSessionAtTime(input: UpsertSessionInput, time: string) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(time))
  const body = await upsertSessionAndGetBody(input)
  vi.useRealTimers()
  return body
}

async function createTask(title: string, opts: { parentId?: string } = {}) {
  const res = await app.request('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, ...opts }),
  })
  if (res.status !== 201) {
    throw new Error(
      `Failed to create task: ${String(res.status)} ${await res.text()}`,
    )
  }
  return jsonBody<{ id: string; number: number; title: string }>(res)
}

async function postLink(taskId: string, agentSessionId: string) {
  const res = await app.request(`/api/tasks/${taskId}/agent-sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ agentSessionId }),
  })
  if (res.status !== 200 && res.status !== 201) {
    throw new Error(
      `Failed to link agent session: ${String(res.status)} ${await res.text()}`,
    )
  }
  return res
}

function patchCustomLabel(id: string, customLabel: string | null) {
  return app.request(`/api/agent-sessions/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customLabel }),
  })
}
