import { Pencil } from 'lucide-react'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { type ReactNode, useState } from 'react'

import { TaskWaitFormDialog } from '#components/task/task-wait-form-dialog'
import type { ActionsMenuItem } from '#components/ui/actions-menu'
import { MarkdownEditor } from '#components/ui/markdown-editor'
import {
  useAcknowledgeTaskWait,
  useResolveTaskWait,
  useUpdateTaskWait,
} from '#hooks/use-task-waits'
import type { TaskWait } from '#hooks/use-tasks'
import { formatLocalDate } from '#lib/date-range'
import { formatShortDate, isTaskOverdue } from '#lib/task-due-date'
import { needsWaitAcknowledgement } from '#lib/task-waits'
import { cn } from '#lib/utils'

// Read-only, in the typography of the row line that holds it.
export function WaitBody({
  body,
  inline = false,
}: {
  body: string
  inline?: boolean
}) {
  const Wrapper = inline ? 'span' : 'div'

  return (
    <Wrapper data-markdown-flow={inline ? 'inline' : 'block'}>
      <MarkdownEditor
        key={body}
        defaultValue={body}
        editing={false}
        onEditingChange={() => {}}
        size="fit"
      />
    </Wrapper>
  )
}

function isSingleParagraph(markdown: string) {
  const { children } = fromMarkdown(markdown)
  return children.length === 1 && children[0]?.type === 'paragraph'
}

/**
 * The state of a wait, for a row's second line. `withBody` puts the body before
 * the follow-up date, for a row whose title is the GitHub item.
 */
export function waitMeta(wait: TaskWait, { withBody = false } = {}) {
  if (wait.resolvedAt != null) {
    const resolved = (
      <span key="resolved">
        resolved {formatShortDate(formatLocalDate(new Date(wait.resolvedAt)))}
      </span>
    )
    return needsWaitAcknowledgement(wait)
      ? [
          <span key="state" className="text-primary">
            wait resolved
          </span>,
          resolved,
        ]
      : [resolved]
  }

  const overdue = isTaskOverdue({
    status: 'todo',
    dueDate: wait.followUpDate,
  })
  const followUp = (
    <>
      follow up{' '}
      <span className={cn(overdue && 'text-primary')}>
        {formatShortDate(wait.followUpDate)}
      </span>
    </>
  )
  const body = withBody ? wait.body : null
  const inlineBody = body != null && isSingleParagraph(body)
  const meta: ReactNode[] = [
    <span key="follow-up" className="text-muted-foreground-strong">
      {inlineBody && (
        <>
          <WaitBody body={body} inline />、
        </>
      )}
      {followUp}
    </span>,
  ]
  if (body != null && !inlineBody) {
    meta.unshift(
      <div key="body" className="basis-full text-muted-foreground-strong">
        <WaitBody body={body} />
      </div>,
    )
  }
  return meta
}

/** The resolve / acknowledge button and the `edit` menu item of a wait row. */
export function useWaitRowActions(taskId: string, wait: TaskWait | undefined) {
  const resolveWait = useResolveTaskWait(taskId)
  const acknowledgeWait = useAcknowledgeTaskWait(taskId)
  const updateWait = useUpdateTaskWait(taskId)
  const [editing, setEditing] = useState(false)
  const [body, setBody] = useState('')
  const [followUpDate, setFollowUpDate] = useState('')

  if (wait == null)
    return { action: undefined, editItem: null, errors: [], editDialog: null }

  const disabled = resolveWait.isPending || acknowledgeWait.isPending
  const action =
    wait.resolvedAt == null
      ? {
          label: 'resolve',
          ariaLabel: `Resolve wait: ${wait.label}`,
          disabled,
          onClick: () => {
            resolveWait.mutate(wait.id)
          },
        }
      : needsWaitAcknowledgement(wait)
        ? {
            label: 'acknowledge',
            ariaLabel: `Acknowledge wait: ${wait.label}`,
            disabled,
            onClick: () => {
              acknowledgeWait.mutate(wait.id)
            },
          }
        : undefined

  const editItem: ActionsMenuItem = {
    icon: <Pencil />,
    label: 'edit',
    onClick: () => {
      updateWait.reset()
      setBody(wait.body ?? '')
      setFollowUpDate(wait.followUpDate)
      setEditing(true)
    },
  }

  const errors = [
    ...(resolveWait.isError ? ['Could not resolve this wait.'] : []),
    ...(acknowledgeWait.isError ? ['Could not acknowledge this wait.'] : []),
  ]

  const editDialog = (
    <TaskWaitFormDialog
      open={editing}
      onOpenChange={setEditing}
      title="Edit wait"
      submitLabel="Save"
      body={body}
      followUpDate={followUpDate}
      // A wait on a GitHub item may have no body, but one that has a body
      // can't drop it.
      bodyRequired={wait.body != null}
      onBodyChange={setBody}
      onFollowUpDateChange={setFollowUpDate}
      isPending={updateWait.isPending}
      errorMessage={updateWait.error?.message}
      onSubmit={() => {
        updateWait.mutate(
          {
            waitId: wait.id,
            followUpDate,
            ...(body.trim() === '' ? {} : { body }),
          },
          {
            onSuccess: () => {
              setEditing(false)
            },
          },
        )
      }}
    />
  )

  return { action, editItem, errors, editDialog }
}
