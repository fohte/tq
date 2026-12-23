import { Hono } from 'hono'

import { setChangeEventTaskIds } from '#lib/change-events'
import { findTaskByIdOrNumber, requireTask } from '#routes/tasks/shared'
import { unlinkTasks } from '#services/task-links'

export const tasksLinksApp = new Hono().delete(
  '/:id/links/:linkedTaskId',
  requireTask,
  async (c) => {
    const { id } = c.get('task')
    const linkedTask = await findTaskByIdOrNumber(c.req.param('linkedTaskId'))
    if (!linkedTask) {
      return c.json({ error: 'Task not found' }, 404)
    }
    if (!(await unlinkTasks(id, linkedTask.id))) {
      return c.json({ error: 'Link not found' }, 404)
    }

    setChangeEventTaskIds(c, [id, linkedTask.id])
    return c.body(null, 204)
  },
)
