export function formatServiceAuthor(agent: string | null): string {
  return `service: ${agent ?? 'unknown'}`
}
