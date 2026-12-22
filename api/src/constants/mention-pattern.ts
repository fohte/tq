// Pure constants module (no db side-effect imports) so the web package can
// import it without pulling in server-only dependencies.

// Matches `tq-123` (in any letter case) and `#123`; group 1 is the number.
//
// - `tq-123` is rejected inside URLs, paths, and longer names such as branch
//   names, which reach this pattern as plain text. The URL lookbehind sits
//   after `tq-` so that it only scans backwards from actual candidates.
// - `#123` is rejected after a word character or another `#`.
// - Nine digits at most, so that every match fits `tasks.number` (a Postgres
//   `integer`).
export const MENTION_PATTERN =
  /(?:(?<![\w#])#|(?<![\w/-])tq-(?<!:\/\/[!-~]*)(?=\d+(?![\w-])))(\d{1,9})(?!\w)/gi
