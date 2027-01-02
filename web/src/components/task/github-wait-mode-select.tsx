import { InlineSelect } from '#components/ui/inline-select'
import type { GithubBlocker } from '#hooks/use-github-link'

const waitModeOptions = [
  { value: 'until-closed', label: 'until closed' },
  { value: 'until-reply', label: 'until reply' },
] as const
export type GithubWaitMode = (typeof waitModeOptions)[number]['value']

export function GithubWaitModeSelect({
  blocker,
  value,
  disabled,
  onChange,
}: {
  blocker: GithubBlocker
  value: GithubWaitMode
  disabled: boolean
  onChange: (mode: GithubWaitMode) => void
}) {
  return (
    <InlineSelect
      aria-label={`Wait mode for ${blocker.owner}/${blocker.repo}#${String(blocker.number)}`}
      options={waitModeOptions}
      value={value}
      disabled={disabled}
      onChange={onChange}
    />
  )
}
