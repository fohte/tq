// Temporary command: `node dist/db/rewrite-task-mentions.js [--apply]`.
// Without `--apply` it writes nothing and only prints the counts.
import { parseArgs } from 'node:util'

import { closeDb } from '#db/connection'
import { rewriteStoredTaskMentions } from '#services/task-mention-rewrite'

// Strict by default: an unknown argument fails before anything runs.
const { values } = parseArgs({ options: { apply: { type: 'boolean' } } })

await rewriteStoredTaskMentions({
  apply: values.apply === true,
  print: (result) => {
    console.log(JSON.stringify(result, null, 2))
  },
})
await closeDb()
