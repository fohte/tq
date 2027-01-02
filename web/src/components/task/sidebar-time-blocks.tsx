import { SidebarFailure } from '#components/task/sidebar-failure'
import { SidebarField } from '#components/task/sidebar-field'
import { DeleteConfirmButton } from '#components/ui/delete-confirm-button'
import type { TaskDetail } from '#hooks/use-tasks'
import { useDeleteTimeBlock } from '#hooks/use-time-blocks'
import { formatLocalDate } from '#lib/date-range'
import { formatMinutes, formatTime24 } from '#lib/format'
import { formatShortDate } from '#lib/task-due-date'

type TimeBlockItem = TaskDetail['timeBlocks'][number]

export function SidebarTimeBlocks({
  taskId,
  timeBlocks,
}: {
  taskId: string
  timeBlocks: TaskDetail['timeBlocks']
}) {
  if (timeBlocks.length === 0) return null

  return (
    <SidebarField label="time" alignTop>
      {timeBlocks.map((block) => (
        <TimeBlockRow key={block.id} taskId={taskId} block={block} />
      ))}
    </SidebarField>
  )
}

function TimeBlockRow({
  taskId,
  block,
}: {
  taskId: string
  block: TimeBlockItem
}) {
  const { onDelete, isDeleting, isError } = useDeleteTimeBlock(taskId, block.id)
  const start = new Date(block.startTime)
  const end = new Date(block.endTime)
  const range = `${formatShortDate(formatLocalDate(start))} ${formatTime24(start)}–${formatTime24(end)}`
  const minutes = Math.round((end.getTime() - start.getTime()) / 60_000)

  return (
    <div>
      <div className="flex items-center text-xs/5">
        <span className="flex min-w-0 flex-1 flex-wrap gap-x-3 py-3 md:py-1.5">
          <span>{range}</span>
          <span className="text-muted-foreground">
            {formatMinutes(minutes)}
            {!block.isAutoScheduled && ' manual'}
          </span>
        </span>
        <DeleteConfirmButton
          title="Delete time block"
          description="Are you sure you want to delete this time block? This action cannot be undone."
          onDelete={onDelete}
          disabled={isDeleting}
          aria-label={`Delete time block ${range}`}
          row
        />
      </div>
      {isError && (
        <SidebarFailure message="Could not delete this time block." />
      )}
    </div>
  )
}
