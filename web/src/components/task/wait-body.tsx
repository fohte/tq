import { MarkdownEditor } from '#components/ui/markdown-editor'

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
