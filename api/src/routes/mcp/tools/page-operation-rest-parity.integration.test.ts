import type { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { app } from '#app'
import {
  callMcpTool,
  connectMcpClient,
  parseToolJson,
} from '#routes/mcp/testing'
import { createTask, withoutLinkSync } from '#routes/tasks/testing'
import { jsonBody, passthroughSchema, setupTestDb } from '#testing'

setupTestDb()

// These tests confirm that data written through an MCP write tool is visible,
// in the same shape, through the plain REST routes the web UI reads from —
// not the MCP read tools (read-tools.integration.test.ts) and not the write
// tool's own response (write-tools.integration.test.ts).

let client: Client

function pageListItem(page: Record<string, unknown>, preview: string | null) {
  const metadata = Object.fromEntries(
    Object.entries(page).filter(([key]) => !['content', 'text'].includes(key)),
  )
  return { ...metadata, preview, contentTruncated: false }
}

beforeEach(async () => {
  client = await connectMcpClient()
})
afterEach(async () => {
  await client.close()
})

describe('REST/MCP parity', () => {
  it('a page created via page_create is visible through GET /api/tasks/:taskId/pages', async () => {
    const task = await createTask('Has pages')

    const created = await callMcpTool(client, 'page_create', {
      taskId: task.id,
      title: 'Notes',
      content: 'Some content',
    })
    const data = withoutLinkSync(
      passthroughSchema<Record<string, unknown>>().parse(
        parseToolJson(created),
      ),
    )

    const res = await app.request(`/api/tasks/${task.id}/pages`)
    expect(res.status).toBe(200)

    expect(await jsonBody(res)).toEqual([pageListItem(data, 'Some content')])
  })

  it('a page updated via page_update with an explicit agent is attributed to that agent through GET /api/tasks/:taskId/pages', async () => {
    const task = await createTask('Has pages')
    const created = await callMcpTool(client, 'page_create', {
      taskId: task.id,
      title: 'Notes',
    })
    const page = passthroughSchema<{ id: string }>().parse(
      parseToolJson(created),
    )

    const updated = await callMcpTool(client, 'page_update', {
      taskId: task.id,
      pageId: page.id,
      content: 'Updated content',
      agent: 'claude-opus-5',
    })
    const data = withoutLinkSync(
      passthroughSchema<Record<string, unknown>>().parse(
        parseToolJson(updated),
      ),
    )

    const res = await app.request(`/api/tasks/${task.id}/pages`)
    expect(res.status).toBe(200)

    expect(await jsonBody(res)).toEqual([pageListItem(data, 'Updated content')])
  })
})
