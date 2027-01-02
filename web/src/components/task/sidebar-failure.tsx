export function SidebarFailure({ message }: { message: string }) {
  return (
    <span role="alert" className="block pb-2 text-xs/4 text-destructive">
      {message}
    </span>
  )
}
