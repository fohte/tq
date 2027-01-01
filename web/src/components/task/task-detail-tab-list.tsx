import { Tabs } from '@base-ui/react/tabs'

import {
  TASK_DETAIL_TABS,
  type TaskDetailTab,
  type TaskDetailTabCounts,
} from '#lib/task-detail-tabs'
import { cn } from '#lib/utils'

// Not @fohte/ui/tabs: it fixes the label style and takes no className.
export function TaskDetailTabList({
  tab,
  counts,
  onTabChange,
  className,
  getTabProps,
}: {
  tab: TaskDetailTab
  counts: TaskDetailTabCounts
  onTabChange: (tab: TaskDetailTab) => void
  className?: string
  getTabProps?: (tab: TaskDetailTab) => { id: string; 'aria-controls': string }
}) {
  return (
    <Tabs.Root value={tab} className={cn('bg-background', className)}>
      <Tabs.List
        aria-label="Task"
        className="flex gap-6 border-b border-border max-md:justify-between max-md:gap-0 max-md:px-2"
      >
        {TASK_DETAIL_TABS.map((name) => (
          <Tabs.Tab
            key={name}
            value={name}
            {...getTabProps?.(name)}
            onClick={() => {
              onTabChange(name)
            }}
            className="-mb-px h-10 border-b-2 border-transparent font-mono text-xs whitespace-nowrap text-muted-foreground-strong outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-active:border-foreground data-active:text-foreground max-md:h-11 max-md:px-2"
          >
            {name}
            {counts[name] != null && (
              <span className="pl-1.5 text-muted-foreground">
                {counts[name]}
              </span>
            )}
          </Tabs.Tab>
        ))}
      </Tabs.List>
    </Tabs.Root>
  )
}
