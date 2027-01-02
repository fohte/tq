import { Button } from '@fohte/ui/button'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'

import { ChecklistItemGithubLinkDialog } from '#components/task/checklist-item-github-link-dialog'
import { GithubKindIcon } from '#components/task/github-kind-icon'
import { SubtaskStateIcon } from '#components/task/subtask-state-icon'
import { createChecklistItemActions } from '#components/task/task-checklist-item-actions'
import { ChecklistItemComposer } from '#components/task/task-checklist-item-composer'
import { ChecklistItemNote } from '#components/task/task-checklist-item-note'
import { TaskStepRow } from '#components/task/task-step-row'
import { ActionsMenu } from '#components/ui/actions-menu'
import { Checkbox } from '#components/ui/checkbox'
import { DeleteConfirmDialog } from '#components/ui/delete-confirm-dialog'
import { InlineNameInput } from '#components/ui/inline-name-input'
import type { GithubLink } from '#hooks/use-github-link'
import {
  type MoveTaskChecklistItemInput,
  type TaskChecklistItem,
  useDeleteTaskChecklistItem,
  useLinkTaskChecklistItemToGithub,
  useMoveTaskChecklistItem,
  usePromoteTaskChecklistItem,
  useSetTaskChecklistItemChecked,
  useUpdateTaskChecklistItem,
} from '#hooks/use-task-checklists'
import type { Task } from '#hooks/use-tasks'
import { renderChecklistItemMarkdown } from '#lib/checklist-item-markdown'
import { GITHUB_STATE_COLORS } from '#lib/github-state-colors'
import { isSaved } from '#lib/is-saved'
import { countChecklistLeaves } from '#lib/task-checklist-tree'
import { cn } from '#lib/utils'

/** The item field that is open; `request` counts the asks to open it. */
export interface AddingChecklistItem {
  checklistId: string
  parentItemId: string | null
  request: number
  generation: number
}

/** What the rows of one list share. */
export interface ChecklistItemList {
  taskId: string
  githubLinks: GithubLink[]
  subtasks: Task[]
  adding: AddingChecklistItem[]
  onStartAdding: (checklistId: string, parentItemId: string | null) => void
  onCloseAdding: (adding: AddingChecklistItem) => void
  initial?:
    | {
        editingItemId?: string
        collapsedItemIds?: string[]
        expandedNoteItemIds?: string[]
        editingNoteItemId?: string
      }
    | undefined
}

// The rows of the items under one parent, followed by the field for a new one.
export function ChecklistItemRows({
  list,
  checklistId,
  items,
  parentItem,
  depth = 0,
}: {
  list: ChecklistItemList
  checklistId: string
  items: TaskChecklistItem[]
  parentItem?: TaskChecklistItem | undefined
  depth?: number
}) {
  const parentItemId = parentItem?.id ?? null
  const adding = list.adding.find(
    (open) =>
      open.checklistId === checklistId && open.parentItemId === parentItemId,
  )

  return (
    <>
      {items.map((item, index) => (
        <ChecklistItemRow
          key={item.id}
          list={list}
          checklistId={checklistId}
          item={item}
          siblings={items}
          index={index}
          parentItem={parentItem}
          depth={depth}
        />
      ))}
      {adding != null && (
        <ChecklistItemComposer
          key={adding.generation}
          taskId={list.taskId}
          checklistId={checklistId}
          parentItemId={parentItemId}
          depth={depth}
          request={adding.request}
          onClose={() => {
            list.onCloseAdding(adding)
          }}
        />
      )}
    </>
  )
}

function ChecklistItemRow({
  list,
  checklistId,
  item,
  siblings,
  index,
  parentItem,
  depth,
}: {
  list: ChecklistItemList
  checklistId: string
  item: TaskChecklistItem
  siblings: TaskChecklistItem[]
  index: number
  parentItem: TaskChecklistItem | undefined
  depth: number
}) {
  const { taskId, initial } = list
  const [collapsed, setCollapsed] = useState(
    initial?.collapsedItemIds?.includes(item.id) ?? false,
  )
  const [editingContent, setEditingContent] = useState(
    initial?.editingItemId === item.id,
  )
  const [editingNote, setEditingNote] = useState(
    initial?.editingNoteItemId === item.id,
  )
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [linkDialogOpen, setLinkDialogOpen] = useState(false)

  const updateItem = useUpdateTaskChecklistItem(taskId)
  const setChecked = useSetTaskChecklistItemChecked(taskId)
  const moveItem = useMoveTaskChecklistItem(taskId)
  const deleteItem = useDeleteTaskChecklistItem(taskId)
  const promoteItem = usePromoteTaskChecklistItem()
  const linkGithub = useLinkTaskChecklistItemToGithub()

  const hasChildren = item.children.length > 0
  const checked = item.checkedAt != null
  const githubLink = list.githubLinks.find(
    (link) => link.id === item.githubLinkId,
  )
  const subtask = list.subtasks.find((task) => task.id === item.subtaskId)
  const isLocked =
    hasChildren || item.githubLinkId != null || item.subtaskId != null
  const strong = !checked && depth === 0
  const previousSibling = index > 0 ? siblings[index - 1] : undefined
  const indentMove =
    previousSibling == null ||
    previousSibling.githubLinkId != null ||
    previousSibling.subtaskId != null
      ? undefined
      : { parentItemId: previousSibling.id }
  const outdentMove =
    parentItem == null
      ? undefined
      : {
          parentItemId: parentItem.parentItemId,
          afterItemId: parentItem.id,
        }
  const move = (itemId: string, input: MoveTaskChecklistItemInput) => {
    moveItem.mutate({ itemId, input })
  }

  const itemActions = createChecklistItemActions({
    item,
    index,
    nextSibling: siblings[index + 1],
    previousBeforeItem: index > 1 ? siblings[index - 2] : undefined,
    indentMove,
    outdentMove,
    canLinkOrPromote: !isLocked,
    onEdit: () => {
      setEditingContent(true)
    },
    onAddSubitem: () => {
      setCollapsed(false)
      list.onStartAdding(checklistId, item.id)
    },
    onLinkGithub: () => {
      setLinkDialogOpen(true)
    },
    onPromote: () => {
      promoteItem.mutate(item.id)
    },
    onEditDetails: () => {
      setEditingNote(true)
    },
    onMoveItem: move,
    onDelete: () => {
      setDeleteDialogOpen(true)
    },
  })

  const saveContent = async (content: string) => {
    if (content === '' || content === item.content) return true
    return isSaved(
      updateItem.mutateAsync({ itemId: item.id, input: { content } }),
    )
  }

  const errors = [
    ...(setChecked.isError || moveItem.isError
      ? ['Could not save this item.']
      : []),
    // A locked item can no longer be promoted, so nothing would clear it.
    ...(promoteItem.isError && !isLocked
      ? ['Could not promote this item.']
      : []),
    ...(deleteItem.isError ? ['Could not delete this item.'] : []),
  ]
  const counts = countChecklistLeaves([item])

  return (
    <>
      <TaskStepRow
        label={item.content}
        depth={depth}
        iconClassName={
          githubLink != null ? GITHUB_STATE_COLORS[githubLink.state] : undefined
        }
        leading={
          githubLink != null ? (
            <GithubKindIcon kind={githubLink.kind} state={githubLink.state} />
          ) : subtask != null ? (
            <SubtaskStateIcon task={subtask} />
          ) : (
            <Checkbox
              aria-label={`${checked ? 'Uncheck' : 'Check'} ${item.content}`}
              checked={checked}
              disabled={isLocked}
              onCheckedChange={(next) => {
                setChecked.mutate({ itemId: item.id, checked: next })
              }}
              variant="quiet"
              className="after:-inset-x-1 after:-inset-y-3 md:after:-inset-y-1.75 [&_span>svg]:size-3"
            />
          )
        }
        errors={errors}
        side={
          githubLink == null && subtask == null && !hasChildren ? null : (
            <>
              {hasChildren && (
                <Button
                  type="button"
                  variant="plain"
                  aria-expanded={!collapsed}
                  aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${item.content} (${String(counts.completed)}/${String(counts.total)})`}
                  onClick={() => {
                    setCollapsed((value) => !value)
                  }}
                  className="self-stretch"
                >
                  {counts.completed}/{counts.total} {collapsed ? '▸' : '▾'}
                </Button>
              )}
              {githubLink != null && (
                <a
                  href={githubLink.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    'flex items-center self-stretch',
                    GITHUB_STATE_COLORS[githubLink.state],
                  )}
                >
                  {githubLink.repo}#{githubLink.number}
                </a>
              )}
              {subtask != null && (
                <Link
                  to="/tasks/$taskId"
                  params={{ taskId: subtask.id }}
                  aria-label={`#${String(subtask.number)} ${subtask.title}`}
                  className="flex items-center self-stretch text-muted-foreground-strong hover:text-foreground"
                >
                  #{subtask.number}
                </Link>
              )}
            </>
          )
        }
        trailing={
          <ActionsMenu
            aria-label={`Actions for ${item.content}`}
            items={itemActions}
            desktopTriggerLayout="detail-row"
            mobileTriggerLayout="detail-row"
          />
        }
      >
        {editingContent ? (
          <InlineNameInput
            label="Item title"
            defaultValue={item.content}
            variant={strong ? 'strong' : 'body'}
            className="-my-0.5"
            onSave={saveContent}
            onClose={() => {
              setEditingContent(false)
            }}
            onTab={(shift) => {
              const target = shift ? outdentMove : indentMove
              return target == null
                ? undefined
                : () => {
                    move(item.id, target)
                  }
            }}
          />
        ) : (
          renderChecklistItemMarkdown({
            content: item.content,
            checked,
            strong,
            onEdit: () => {
              setEditingContent(true)
            },
          })
        )}
        <ChecklistItemNote
          taskId={taskId}
          item={item}
          editing={editingNote}
          onDone={() => {
            setEditingNote(false)
          }}
          defaultExpanded={initial?.expandedNoteItemIds?.includes(item.id)}
        />
      </TaskStepRow>

      {/* Hidden, not unmounted, to keep what is typed in the rows. */}
      <div hidden={collapsed}>
        <ChecklistItemRows
          list={list}
          checklistId={checklistId}
          items={item.children}
          parentItem={item}
          depth={depth + 1}
        />
      </div>

      <DeleteConfirmDialog
        title="Delete checklist item"
        description={`Are you sure you want to delete "${item.content}" and its nested items? This action cannot be undone.`}
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        onConfirm={() => {
          deleteItem.mutate(item.id)
        }}
      />
      <ChecklistItemGithubLinkDialog
        open={linkDialogOpen}
        onOpenChange={setLinkDialogOpen}
        itemContent={item.content}
        errorMessage={linkGithub.isError ? linkGithub.error.message : undefined}
        isPending={linkGithub.isPending}
        onSubmit={(url, onSuccess) => {
          linkGithub.mutate({ itemId: item.id, url }, { onSuccess })
        }}
      />
    </>
  )
}
