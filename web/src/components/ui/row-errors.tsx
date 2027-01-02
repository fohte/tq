// The failures of a list row, one line each.
export function RowErrors({ messages }: { messages: string[] }) {
  return messages.map((message) => (
    <p
      key={message}
      role="alert"
      className="py-0.5 font-mono text-xs leading-4.5 text-destructive"
    >
      {message}
    </p>
  ))
}
