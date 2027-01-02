import { GithubKindIcon } from '#components/task/github-kind-icon'
import {
  useNotifyEventsMenu,
  useUnlinkMenuItem,
} from '#components/task/github-link-menu'
import { ActionsMenu } from '#components/ui/actions-menu'
import { DetailListGroup } from '#components/ui/detail-list-group'
import { DetailListRow } from '#components/ui/detail-list-row'
import type { GithubLink } from '#hooks/use-github-link'
import type { TaskDetail } from '#hooks/use-tasks'
import { getUnwaitedGithubLinks } from '#lib/task-detail-tabs'

export function TaskGithubList({ task }: { task: TaskDetail }) {
  const links = getUnwaitedGithubLinks(task)
  if (links.length === 0) return null

  return (
    <DetailListGroup name="github">
      {links.map((link) => (
        <TaskGithubRow key={link.id} taskId={task.id} link={link} />
      ))}
    </DetailListGroup>
  )
}

function TaskGithubRow({ taskId, link }: { taskId: string; link: GithubLink }) {
  const notify = useNotifyEventsMenu(taskId, link)
  const unlink = useUnlinkMenuItem(taskId, link)
  const ref = `${link.repo}#${String(link.number)}`

  return (
    <DetailListRow
      label={`GitHub link ${link.owner}/${ref}`}
      icon={<GithubKindIcon kind={link.kind} state={link.state} />}
      iconTone={link.state}
      title={link.title}
      link={{ href: link.url }}
      meta={[<span key="ref">{ref}</span>]}
      metaAsPhoneSide
      errors={[...notify.errors, ...unlink.errors]}
      menu={
        <ActionsMenu
          aria-label="More actions"
          desktopTriggerLayout="detail-row"
          mobileTriggerLayout="detail-row"
          items={[
            ...notify.items,
            { type: 'separator' },
            ...(unlink.item == null ? [] : [unlink.item]),
          ]}
        />
      }
    />
  )
}
