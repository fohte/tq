# AGENTS.md

## Code organization rules

### Split files before they grow past ~500 lines of production code

When a change would push a file's non-test code past ~500 lines, split it along responsibility seams before adding more. Keep external import paths unchanged by keeping the entrypoint file in place and re-exporting the pieces you split out into new files (e.g. `index.ts` re-exports from the new files). Tests move together with the code they verify.

Prefer creating a new focused file over appending to the largest existing one.

### テストや story のためだけに export しない

テストや story は、production のコードと同じ公開 API を通して対象を使う。内部の関数・定数・型をテストのためだけに export しない。単体でテストしたいロジックは別モジュールに切り出して production もそこから import し、story で描画する View は container とは別のファイルに置く。

`knip --production` がこの違反を検出する。指摘を `@internal` / `@public` タグや knip の `ignore` 系の設定で隠さない。

## Testing

### Running tests

```sh
pnpm run test              # all workspaces
pnpm --filter api run test # API only (runs tsc --noEmit + vitest in parallel)
pnpm --filter web run test # web only
```

### API integration tests — database setup

API integration tests require PostgreSQL running via Docker. `mise run db:up` starts PostgreSQL and creates `tq_api_dev` and `tq_api_test`.

The Compose project name is `tq-infra`, so worktrees share one PostgreSQL container. The database URL scripts resolve the published port on each mise invocation; `DATABASE_URL` and `TEST_DATABASE_URL` select the API dev and test databases. API tests prefer `TEST_DATABASE_URL` when `DATABASE_URL` is the mise-provided dev URL.

Migrations are applied automatically by `api/src/global-setup.ts`.

### Migrating an existing local database

The previous setup used PostgreSQL 17 with `tq_dev` and `tq_test`; the current setup uses PostgreSQL 18 with `tq_api_dev` and `tq_api_test`. To keep local data, dump it from the old container before the first `mise run db:up`, then restore it after the new databases are created. Keep the old `tq-infra_db_data` volume until the restored data is verified, and do not delete it as part of this migration.

```sh
docker exec tq-infra-db-1 pg_dump --username=tq --dbname=tq_dev --no-owner > /tmp/tq_dev.sql
mise run db:up
docker compose exec -T db psql --username=tq --dbname=tq_api_dev --set ON_ERROR_STOP=1 < /tmp/tq_dev.sql
```

If `tq_test` contains local data to preserve, dump it before `mise run db:up` and restore it into `tq_api_test` using the same commands with those database names. Update other worktrees to the current Compose config before using their database tasks; older configs share the `tq-infra` project and can recreate its PostgreSQL 17 container.

### DB documentation

Run `mise run db:doc` to regenerate and lint `api/docs/db` from API migrations. It creates a temporary database and drops it when the command exits. Keep table and column descriptions in `api/.tbls.yml` under `comments:`; `tbls lint` requires descriptions except for `id`, `created_at`, and `updated_at`.

## Error handling rules

### Return a `Result` instead of throwing

`errorHandling` in `eslint.config.js` bans `throw`/`try-catch` in production code and requires every returned `Result` to be consumed (`no-restricted-syntax`, `neverthrow/must-use-result` in `@fohte/eslint-config`). Both rules are enforced repo-wide, including `web/`. Return a `Result`/`ResultAsync` from [neverthrow](https://github.com/supermacro/neverthrow) instead (add it as a dependency first if this package doesn't have it yet):

```ts
// bad: throws
function parseConfig(raw: string): Config {
  if (!isValid(raw)) throw new Error('invalid config')
  return JSON.parse(raw)
}

// good: returns a Result
function parseConfig(raw: string): Result<Config, ConfigError> {
  if (!isValid(raw)) return err(new ConfigError('invalid config'))
  return ok(JSON.parse(raw))
}
```

Use `ResultAsync.fromPromise()` or `Result.fromThrowable()` to interop with a throwing API without a local try/catch. If the throw-based contract genuinely can't be wrapped that way, define a package-local base error and subclass it for the boundary:

```ts
abstract class BoundaryError extends Error {
  constructor(message: string, cause: unknown) {
    super(message, { cause })
    this.name = new.target.name
  }
}

class DataSourceBoundaryError extends BoundaryError {}
```

When `error_tracking` or `is_web_app` is enabled, call `captureWithFingerprint` from `@fohte/service-kit/observability` immediately before rethrowing to give the error a stable Sentry fingerprint.

Catch the exception, wrap it in the boundary-specific subclass, and rethrow it — `no-restricted-syntax` bans `try`/`throw` as separate selectors, so both the `try` and the `throw` need their own `eslint-disable-next-line no-restricted-syntax` comment explaining why.

<<<<<<< before updating
## Server-side data processing rules
||||||| last update
=======
## Sentry request error reporting
>>>>>>> after updating

<<<<<<< before updating
### Aggregate, filter, and sort data in the API
||||||| last update
=======
### Node.js
>>>>>>> after updating

<<<<<<< before updating
Perform aggregation (counts, sums, and grouping), filtering, and sorting in server-side APIs. Clients must not fetch all records to calculate these values, because that makes memory use and work grow with the data set on every client.

### Return only fields needed by each list API consumer

Return only fields required by each list API consumer to reduce response size. When consumers need different fields, use consumer-specific projections so one consumer's smaller response does not drop fields required by another.

### Run recurring work on the server

Run recurring work such as syncing with external services on the server so its load does not grow with the number of clients.
||||||| last update
=======
Register the framework's shared error handler (for Hono, `app.onError`) and call `captureWithFingerprint(error, ['api.unhandled-error', '{{ default }}'], ...)` there for unexpected request errors that become 5xx responses. Do not send expected 4xx errors.
>>>>>>> after updating

## Designer-led UI changes

If `~/ghq/github.com/fohte/designs` is not cloned, treat this repository as having no designer; otherwise, fetch its latest refs and check whether its directory exists in `origin/HEAD`:
`git -C ~/ghq/github.com/fohte/designs fetch --quiet origin || true`
`git -C ~/ghq/github.com/fohte/designs ls-tree -d --name-only origin/HEAD "tq/"`

If the fetch fails, continue with the existing `origin/HEAD`; if `ls-tree` fails, treat designer status as unknown, stop UI implementation, and report the error.

In repositories with a designer, do not implement a change that affects anything visible on screen (copy, keyboard guidance, input or button shapes, layout, colors, or status indicators) until the corresponding artboard is merged in `fohte/designs`. Match the implementation to the artboard in `tq/<app>/screens/project/`. If the post-change screen is not shown in a merged artboard, stop implementation and have the design prepared first.

## Storybook

### Write a story for every presentational component

Every presentational component under `web/src/components/` should have a co-located `.stories.tsx` file matching the component's filename (e.g. `web/src/components/task/task-row-appearance.stories.tsx` for `task-row-appearance.tsx`). If a source file exports multiple components, give each one its own `<component-name>.stories.tsx` file instead of matching the source filename (e.g. `project-detail-sidebar.tsx` exports `ProjectSidebar` and `ProjectSidebarMobile`, backed by `project-sidebar.stories.tsx` and `project-sidebar-mobile.stories.tsx` respectively). Follow the pattern of existing stories: one story per meaningful state/variant of the component. If a component depends on routing or React Query, wrap it in a local provider helper in the story file (see `task-row-appearance.stories.tsx` for a reference implementation).

Stories aren't just documentation — they run as the `storybook` project in `web/vitest.config.ts` (`@storybook/addon-vitest` + `@vitest/browser-playwright`), rendering each story in a real headless Chromium:

```sh
pnpm --filter web run test:storybook # vitest run --project=storybook --project=storybook-mobile
```

This is separate from `pnpm --filter web run test`, so writing the story is not enforced by the default test run — write it anyway when adding or changing a presentational component.

### Build a shared factory for fixtures duplicated across files

A type needs a shared factory once its fixture is hand-written as a full object literal in 2 or more `.stories.tsx`/`.test.tsx`/`.test.ts` files: every field the type gains (e.g. on an API response change) then needs a manual edit in each of those files. A single file that defines one local object and spreads it internally doesn't qualify — that edit already stays in one place.

Existing factories, one file per type-family, each exporting a `make<Type>(overrides: Partial<T> = {}): T` function:

- `web/src/components/task/task-row-test-fixtures.ts`: `makeTask`/`makeTaskDetail`/`makeNode`, covering `Task`/`TaskDetail`/`TreeNode` and their structurally-identical aliases (`SearchResult`, `LinkedTaskSummary`, `ProjectTask`, ...)
- `web/src/components/task/task-checklist-test-fixtures.ts`: `makeTaskChecklist`/`makeTaskChecklistItem`, covering `TaskChecklist`/`TaskChecklistItem`
- `web/src/components/task/github-link-test-fixtures.ts`: `makeGithubLink`
- `web/src/components/task/task-page-test-fixtures.ts`: `makeTaskPage`
- `web/src/components/project/project-test-fixtures.ts`: `makeProject`/`makeProjectDetail`, covering `Project`/`ProjectDetail`
- `web/src/components/schedule/schedule-test-fixtures.ts`: `makeSchedule`
- `web/src/components/label/label-test-fixtures.ts`: `makeLabel`, covering `Label`
- `web/src/components/layout/sidebar-test-fixtures.ts`: `makeSavedView`, plus re-exports of `makeTask`/`makeProject`/`makeLabel` for sidebar stories/tests that need them alongside the sidebar-only fixtures
- `web/src/components/recurring/recurring-template-test-fixtures.ts`: `makeRecurringTemplate`, covering `RecurringTemplate`
- `web/src/components/settings/gcal-calendar-test-fixtures.ts`: `makeGcalCalendar`, covering `GcalCalendar`

Before writing a fixture object literal, check whether a factory for that type already exists. Call it and pass only the fields that matter for that story/test (id, title, status, dates, ...) as overrides — never write the full object literal by hand. Add a thin local wrapper (e.g. a `makeProjectTask` that layers a fixed `projectId` on top of `makeTask`) when a group of stories/tests in one file shares a non-default override.

When a type crosses the 2-file threshold for the first time, add its factory to the closest existing file if the type belongs to that domain, otherwise create a new `<domain>-test-fixtures.ts` colocated with the component directory most associated with the type.

### Give each story a descriptive `name`

Write a short, natural-language sentence describing the rendered state, including the detail that distinguishes it from sibling stories. Splitting the story's export name into words (e.g. `open editor shows next preview`) does not describe the state as a sentence; write something like `the editor shows the next preview` instead. The `name` is displayed in Storybook.

### Extract route-inline UI that has its own appearance or state

Stories are the only thing the VRT job (`vrt / shard (storybook, N)` / `vrt / shard (storybook-mobile, N)`) renders and screenshots. Route files under `web/src/routes/` are never rendered by a story, so UI written inline in a route — a `<select>`, a checkbox, a column header, an empty state, a full-screen loading/not-found view — has no visual-regression coverage even when the rule above (every presentational component under `web/src/components/` has a story) is fully satisfied.

Keep in the route file: data fetching (React Query hooks), URL search param validation/updates, and composing already-extracted, already-storied components into the screen layout. Extract into `web/src/components/` (with a story) anything that has its own visual appearance or state, even a few lines of JSX, since a story is the only way it gets checked for a visual regression.

Boundary in practice: `web/src/routes/index.tsx` renders nothing itself and composes `DayViewPresentation` and the already-storied `CalendarChangeFeedbackPopup` — the target shape for a route file. `web/src/routes/settings.tsx`'s `SettingsIntegrationRow` stays inline because it only calls a hook and forwards the result to the already-storied `IntegrationCard`; it introduces no new appearance to verify.

### A story is a prop-driven visual state, not a behavior test

A story's args fully determine what renders; the story never clicks, types, or otherwise interacts to reach that state. `fohte/no-play-in-stories` (`@fohte/eslint-config`) rejects a `play` function on a story or its `meta`, and rejects `parameters.screenshot.skip`, because the `vrt` check screenshots every story as rendered — an interaction-driven story produces whatever the `play` function happens to leave on screen at screenshot time, not a stable state.

For a state that would otherwise take interaction to reach — an open menu/popover/dialog, a field mid-edit — expose it through props (e.g. `open`/`defaultOpen`) instead of driving it with a `play` function, adding the prop or extracting a presentational subcomponent into a separate file if the component doesn't already support it. Test the interaction itself (click, type, assert) in a co-located `.test.tsx` file, not in a story.

### Prefer Storybook over manual browser checks

When you need to check how a component looks or behaves in a given state, write or update its story and verify it with `pnpm --filter web run test:storybook --changed origin/main` instead of starting a dev server and driving a browser manually — dropping `origin/main` limits `--changed` to staged/unstaged files only, so it silently runs nothing once you've committed. `pnpm --filter web run storybook` is for a human watching the browser — you could screenshot it yourself instead, but that's far more wasteful than the check above.

## Visual Regression Testing (VRT)

### Understand why the `vrt` check fails

The `vrt` CI check renders Storybook stories to screenshots and compares them against the `main` baseline with reg-suit. A failure ("Visual differences detected") means the pixel diff exceeded reg-suit's `matchingThreshold`, not that something is broken — open the custom VRT report linked from the PR and compare the actual/expected/diff images to judge whether the change is intentional.

The `vrt` check captures each story at desktop (1280x800) and mobile (375x667) widths. Add the `mobile-only` tag to a story that should not be captured at desktop width, or `desktop-only` to one that should not be captured at mobile width.

### Never add the `vrt-approved` label yourself

The `vrt-approval` workflow treats the `vrt-approved` label as confirmation that a human reviewed the diff images and approved them. Only a human can make that visual judgment, so after inspecting the diff, ask the user to review it and add the label themselves — do not add it yourself even if the diff looks correct.

## Test code rules

### Assert on the whole output with a single equality check

Treat each test as a spec: build the expected output as one literal value (object, struct, JSON, array, etc.) and compare it to the actual output with a single equality assertion. Do not split the assertion into per-field checks, and do not use partial matchers (substring contains, `toContain`, `toMatchObject`, prefix/suffix checks, regex-on-substring, etc.). Partial matches silently ignore unexpected fields and extra elements, so the test stops working as a spec the moment the shape of the output changes.

```ts
// bad: picks fields one by one — silent on any new/changed field
const ev = run()
expect(ev.path).toBe('/a')
expect(ev.event).toBe('ok')
expect(ev.message).toContain('done')

// good: one literal, one equality — any drift in shape fails the test
expect(run()).toEqual({
  path: '/a',
  event: 'ok',
  message: 'done',
})
```

For dynamic fields (timestamps, UUIDs, random IDs), normalize them in a helper before the comparison (e.g. replace with a fixed placeholder) so the full output can still be asserted in one equality check. Do not weaken the assertion to dodge the dynamic value.
