// Pure constants module (no db side-effect imports) so the web package can
// import it without pulling in server-only dependencies.

// Group 1 is the task number. Nine digits at most fit `tasks.number` (a
// Postgres `integer`). Bare URLs reach this pattern as plain text; their
// lookbehind is ASCII-only so that Japanese text right after a URL still
// matches, and sits after `tq-` so that it scans back from candidates only.
export const MENTION_PATTERN =
  /(?:(?<![\w#])#|(?<![\w/-])tq-(?<!:\/\/[!-~]*)(?=\d+(?![\w-])))(\d{1,9})(?!\w)/gi
