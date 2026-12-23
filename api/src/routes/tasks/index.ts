import { Hono } from 'hono'

import { tasksActionsApp } from '#routes/tasks/actions'
import { tasksActivityApp } from '#routes/tasks/activity'
import { tasksCountApp } from '#routes/tasks/count'
import { tasksCrudApp } from '#routes/tasks/crud'
import { tasksDetailApp } from '#routes/tasks/detail'
import { tasksGithubApp } from '#routes/tasks/github'
import { tasksLinksApp } from '#routes/tasks/links'
import { tasksSearchApp } from '#routes/tasks/search'

// Search and github routes must be registered before CRUD to prevent
// /:id from matching /search and /from-github as path parameters.
export const tasksApp = new Hono()
  .route('/', tasksSearchApp)
  .route('/', tasksGithubApp)
  .route('/', tasksCountApp)
  .route('/', tasksCrudApp)
  .route('/', tasksDetailApp)
  .route('/', tasksLinksApp)
  .route('/', tasksActionsApp)
  .route('/', tasksActivityApp)
