export function omit<T extends object, K extends keyof T>(
  value: T,
  ...keys: K[]
): Omit<T, K>
export function omit(value: object, ...keys: PropertyKey[]): object {
  const omitted = new Set(keys)
  return Object.fromEntries(
    Object.entries(value).filter(([key]) => !omitted.has(key)),
  )
}
