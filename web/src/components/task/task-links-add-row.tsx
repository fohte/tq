import { useState } from 'react'

import { GithubIssueLinkModal } from '#components/task/github-issue-link-modal'
import { TaskSearchCandidateDialog } from '#components/task/task-search-candidate-dialog'
import { TaskWaitFormDialog } from '#components/task/task-wait-form-dialog'
import { DetailListAddRow } from '#components/ui/detail-list-add-row'
import { useCreateTaskWait } from '#hooks/use-task-waits'
import type { TaskDetail } from '#hooks/use-tasks'
import {
  useIsUpdatingTaskBlockedBy,
  useUpdateTaskBlockedBy,
} from '#hooks/use-tasks'
import { addLocalDays, formatLocalDate } from '#lib/date-range'

export function TaskLinksAddRow({ task }: { task: TaskDetail }) {
  const [linkModalOpen, setLinkModalOpen] = useState(false)
  const [blockerDialogOpen, setBlockerDialogOpen] = useState(false)
  const [waitDialogOpen, setWaitDialogOpen] = useState(false)
  const [body, setBody] = useState('')
  const [followUpDate, setFollowUpDate] = useState('')
  const updateBlockedBy = useUpdateTaskBlockedBy()
  const isUpdatingBlockedBy = useIsUpdatingTaskBlockedBy()
  const createWait = useCreateTaskWait()
  const githubBlockerUrls = task.githubBlockers.map(({ url }) => url)

  return (
    <>
      <DetailListAddRow
        error={
          updateBlockedBy.isError ? 'Could not add this blocker.' : undefined
        }
        items={[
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
        ]}
      />
      <GithubIssueLinkModal
        open={linkModalOpen}
        onOpenChange={setLinkModalOpen}
        taskId={task.id}
      />
      <TaskSearchCandidateDialog
        open={blockerDialogOpen}
        onOpenChange={setBlockerDialogOpen}
        title="Add blocker"
        excludedTaskIds={
          new Set([task.id, ...task.blockedBy.map(({ id }) => id)])
        }
        excludedGithubUrls={githubBlockerUrls}
        allowGithubUrls
        onSelectCandidate={(candidate) => {
          updateBlockedBy.mutate({
            id: task.id,
            blockedBy: [
              { ...candidate, description: candidate.description ?? null },
              ...task.blockedBy,
            ],
            githubBlockerUrls,
          })
          setBlockerDialogOpen(false)
        }}
        onSelectGithubCandidate={(candidate) => {
          updateBlockedBy.mutate({
            id: task.id,
            blockedBy: task.blockedBy,
            githubBlockerUrls: [...githubBlockerUrls, candidate.url],
          })
          setBlockerDialogOpen(false)
        }}
        onSelectWait={(body) => {
          createWait.reset()
          setBlockerDialogOpen(false)
          setBody(body)
          setFollowUpDate(addLocalDays(formatLocalDate(new Date()), 3))
          setWaitDialogOpen(true)
        }}
      />
      <TaskWaitFormDialog
        open={waitDialogOpen}
        onOpenChange={setWaitDialogOpen}
        body={body}
        followUpDate={followUpDate}
        onBodyChange={setBody}
        onFollowUpDateChange={setFollowUpDate}
        isPending={createWait.isPending}
        errorMessage={createWait.error?.message}
        onSubmit={() => {
          createWait.mutate(
            { taskId: task.id, body, followUpDate },
            {
              onSuccess: () => {
                setWaitDialogOpen(false)
              },
            },
          )
        }}
      />
    </>
  )
}
