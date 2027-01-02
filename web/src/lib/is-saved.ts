import { ResultAsync } from 'neverthrow'

// Whether a save went through, for a field that stays open when it did not.
export function isSaved(save: Promise<unknown>): Promise<boolean> {
  return Promise.resolve(
    ResultAsync.fromPromise(save, (error) => error).match(
      () => true,
      () => false,
    ),
  )
}
