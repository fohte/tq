import { useState } from 'react'

import { GithubIssueLinkModal } from '#components/task/github-issue-link-modal'
import { TaskSearchCandidateDialog } from '#components/task/task-search-candidate-dialog'
import { TaskWaitFormDialog } from '#components/task/task-wait-form-dialog'
import { DetailListAddRow } from '#components/ui/detail-list-add-row'
import { useCreateTaskPage } from '#hooks/use-task-pages'
import { useCreateTaskWait } from '#hooks/use-task-waits'
import type { TaskDetail } from '#hooks/use-tasks'
import {
  useIsUpdatingTaskBlockedBy,
  useUpdateTaskBlockedBy,
} from '#hooks/use-tasks'
import { addLocalDays, formatLocalDate } from '#lib/date-range'

/** Held above the `+` rows, so that an addition outlives a move between them. */
export function useTaskLinksAdd(task: TaskDetail) {
  const [linkModalOpen, setLinkModalOpen] = useState(false)
  const [blockerDialogOpen, setBlockerDialogOpen] = useState(false)
  // A new `id` for each request starts the dialog over.
  const [wait, setWait] = useState<{
    id: number
    body: string
    open: boolean
  } | null>(null)
  const updateBlockedBy = useUpdateTaskBlockedBy()
  const isUpdatingBlockedBy = useIsUpdatingTaskBlockedBy()
  const createPage = useCreateTaskPage(task.id)
  const blockedByIds = task.blockedBy.map(({ id }) => id)
  const githubBlockerUrls = task.githubBlockers.map(({ url }) => url)

  return {
    items: [
      {
        label: 'page',
        ariaLabel: 'Add page',
        disabled: createPage.isPending,
        onClick: () => {
          createPage.mutate({ title: 'Untitled' })
        },
      },
      {
        label: 'issue or PR',
        ariaLabel: 'Add issue or PR',
        onClick: () => {
          setLinkModalOpen(true)
        },
      },
      {
        label: 'blocker',
        ariaLabel: 'Add blocker',
        disabled: isUpdatingBlockedBy,
        onClick: () => {
          setBlockerDialogOpen(true)
        },
      },
    ],
    errors: [
      ...(createPage.isError ? ['Could not add a page.'] : []),
      ...(updateBlockedBy.isError ? ['Could not add this blocker.'] : []),
    ],
    dialogs: (
      <>
        <GithubIssueLinkModal
          open={linkModalOpen}
          onOpenChange={setLinkModalOpen}
          taskId={task.id}
        />
        <TaskSearchCandidateDialog
          open={blockerDialogOpen}
          onOpenChange={setBlockerDialogOpen}
          title="Add blocker"
          excludedTaskIds={new Set([task.id, ...blockedByIds])}
          excludedGithubUrls={githubBlockerUrls}
          allowGithubUrls
          onSelectCandidate={(candidate) => {
            updateBlockedBy.mutate({
              id: task.id,
              blockedByIds: [candidate.id, ...blockedByIds],
              githubBlockerUrls,
            })
            setBlockerDialogOpen(false)
          }}
          onSelectGithubCandidate={(candidate) => {
            updateBlockedBy.mutate({
              id: task.id,
              blockedByIds,
              githubBlockerUrls: [...githubBlockerUrls, candidate.url],
            })
            setBlockerDialogOpen(false)
          }}
          onSelectWait={(body) => {
            setBlockerDialogOpen(false)
            setWait({ id: (wait?.id ?? 0) + 1, body, open: true })
          }}
        />
        {wait != null && (
          <NewWaitDialog
            key={wait.id}
            taskId={task.id}
            initialBody={wait.body}
            open={wait.open}
            onOpenChange={(open) => {
              setWait({ ...wait, open })
            }}
          />
        )}
      </>
    ),
  }
}

/** Holds what is typed, so that typing redraws only the dialog. */
function NewWaitDialog({
  taskId,
  initialBody,
  open,
  onOpenChange,
}: {
  taskId: string
  initialBody: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [body, setBody] = useState(initialBody)
  const [followUpDate, setFollowUpDate] = useState(() =>
    addLocalDays(formatLocalDate(new Date()), 3),
  )
  const createWait = useCreateTaskWait()

  return (
    <TaskWaitFormDialog
      open={open}
      onOpenChange={onOpenChange}
      body={body}
      followUpDate={followUpDate}
      onBodyChange={setBody}
      onFollowUpDateChange={setFollowUpDate}
      isPending={createWait.isPending}
      errorMessage={createWait.error?.message}
      onSubmit={() => {
        createWait.mutate(
          { taskId, body, followUpDate },
          {
            onSuccess: () => {
              onOpenChange(false)
            },
          },
        )
      }}
    />
  )
}

export function TaskLinksAddRow({
  links,
}: {
  links: ReturnType<typeof useTaskLinksAdd>
}) {
  return (
    <>
      <DetailListAddRow items={links.items} errors={links.errors} />
      {links.dialogs}
    </>
  )
}
