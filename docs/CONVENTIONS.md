# Conventions

How the code is laid out, named and tested. ESLint, Prettier, commitlint and the TypeScript
compiler enforce what a tool can enforce; the rest is looked at in review. Read it before writing
code.

## Layout

```
apps/
  api/           the API (NestJS), which also serves the built pages
  realtime/      carries a board between the people on it (Hocuspocus)
  worker/        converts uploaded videos
  web/           the pages (React, Vite)
packages/
  shared-types/  Zod schemas, and the types inferred from them
  board-doc/     the Yjs document of a board: its shape, and the code that reads and writes it
  ui/            components and design tokens
infra/           the compose files and the Dockerfile
docs/
```

An app never imports another app: what two of them share goes in a package. `shared-types`
depends on no other package, `board-doc` on `shared-types` alone, and `ui` on neither.

### `apps/api`

```
src/
  modules/<name>/           one folder per feature
    <name>.module.ts
    <name>.controller.ts    the routes: read the request, call the service
    <name>.service.ts       the rules, with nothing of HTTP in them
    <name>.repository.ts    the queries of the module
    *.spec.ts               unit tests, beside what they test
  common/                   guards, decorators, pipes, errors, rate limiting, outbound requests
  config/                   the schema of the environment
  database/
    schema/                 one file per group of tables
    migrations/             generated SQL, committed
  front-door/               the pages, the pass to the realtime service, the security headers
test/                       integration tests
```

Queries live in a module's repository. A service that builds SQL inline hides it from whoever
has to add a filter to every query on a table.

### `apps/web`

```
src/
  features/<name>/          one folder per feature: screens, hooks, pure modules, their tests
  features/board/canvas/    the canvas: the views of the elements, the tools, the geometry
  shell/                    the frame around every page, and the pieces the pages share
  lib/                      the API client, and helpers that know no feature
  i18n/locales/en.json      every word the interface shows
e2e/                        Playwright specs
```

What is on a board lives in its Yjs document, never in a store. A zustand store holds what
belongs to one person's session, such as the session itself or who is being followed, and is never
synchronised. What comes from the API is held by react-query.

## Naming

A name says what the thing holds or does, in whole words, so that no comment has to. A boolean
reads as a question (`isOpen`, `canEdit`, `hasSizeChanged`) or is the plain word for a state
(`selected`, `locked`, `editing`), a function is a verb, a collection is plural, and a number that
needs explaining becomes a named constant. The only abbreviations are the ones everybody reads
(`id`, `url`, `api`, `min`, `max`).

### Files and directories

kebab-case, always, React components included: `note-element.tsx` exports `NoteElement`. Windows
and macOS do not tell `NoteCard.tsx` from `notecard.tsx` and Linux does, so a file imported under
the wrong case works on the first two and fails in CI. One rule for every file removes the whole
class of failure.

| Name                                                             | Holds                                                                                   |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `*.module.ts` `*.controller.ts` `*.service.ts` `*.repository.ts` | NestJS, one class each                                                                  |
| `*.guard.ts` `*.pipe.ts` `*.filter.ts` `*.interceptor.ts`        | NestJS, across the modules                                                              |
| `*-screen.tsx`                                                   | A page of the web app                                                                   |
| `use-*.ts`                                                       | React hooks                                                                             |
| `*-store.ts`                                                     | A zustand store                                                                         |
| `*.spec.ts`                                                      | Unit tests of the API, the realtime service, the worker, `shared-types` and `board-doc` |
| `*.test.ts` `*.test.tsx`                                         | Unit tests of the web app and of `ui`                                                   |
| `*.int-spec.ts`                                                  | Integration tests, in `apps/api/test/`                                                  |
| `*.e2e.ts`                                                       | Playwright specs, in `apps/web/e2e/`                                                    |

### Symbols

| Kind                        | Case                   | Example                       |
| --------------------------- | ---------------------- | ----------------------------- |
| Types, classes, components  | `PascalCase`           | `BoardCreate`, `NoteElement`  |
| Functions, variables, hooks | `camelCase`            | `parseBoardId`, `useBoardDoc` |
| Constants of a module       | `SCREAMING_SNAKE_CASE` | `ERROR_CODES`                 |
| Zod schemas                 | `camelCase` + `Schema` | `boardCreateSchema`           |
| Props that take an event    | `on` prefix            | `onOpenChange`                |

A schema and its type are declared together, so no hand-written type can drift from its
validator:

```ts
export const boardCreateSchema = z.object({ ... });
export type BoardCreate = z.infer<typeof boardCreateSchema>;
```

### Database

`snake_case`. Tables are plural (`board_elements`), foreign keys `<singular>_id`
(`workspace_id`), timestamps end in `_at`. Indexes are `<table>_<columns>_idx`, unique ones
`<table>_<columns>_unique`, constraints `<table>_<rule>_check`.

### HTTP API

Plural nouns, kebab-case, no verbs in a path, and nesting only where the parent is what the
permission is checked on:

```
GET    /api/boards?workspaceId=...
POST   /api/boards
GET    /api/boards/:boardId
PATCH  /api/boards/:boardId
DELETE /api/boards/:boardId
GET    /api/boards/:boardId/comments
```

What is not creating, reading, changing or deleting is a POST to a sub-resource, not a verb in
the path or an `?action=` parameter:

```
POST /api/boards/:boardId/comments/:commentId/resolve
POST /api/workspaces/:workspaceId/trash/boards/:boardId/restore
```

## TypeScript

One `tsconfig.base.json`, extended by every package. Beyond `strict`:

| Flag                                   | Why                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------- |
| `noUncheckedIndexedAccess`             | `points[i]` is `T \| undefined`: the canvas indexes arrays everywhere   |
| `noImplicitOverride`                   | A renamed base method leaves a compile error, not a method nobody calls |
| `noFallthroughCasesInSwitch`           | Switches over the type of an element are everywhere                     |
| `noImplicitReturns`                    |                                                                         |
| `noUnusedLocals`, `noUnusedParameters` | A parameter that must stay unused starts with `_`                       |

`verbatimModuleSyntax` is on in the packages and in the web app. The API, the realtime service
and the worker emit CommonJS, which rules it out.

- **No `any`.** `unknown` and a check that narrows it, or a real type.
- **No default exports**, except where a tool demands one (`vite.config.ts`, the Playwright
  config). A named export is found by a search and imported under one name.
- **No barrel files**, beyond a package's one entry point and the index of the database schema.
  Chains of re-exporting `index.ts` files make circular imports that only show at run time.
- **`type`, not `interface`.**
- **No enums.** An `as const` object or array, and the union derived from it.
- **Type-only imports are marked**, inline: `import { type Board, boardSchema } from ...`.

## Errors

A failure the API knows is a class that extends `AppError`, with a code that never changes and an
HTTP status. A handler throws it; one global filter turns it into the answer.

```ts
export class TokenExpiredError extends AppError {
  readonly code = 'TOKEN_EXPIRED';
  readonly status = 401;
}
```

Every failure has the same shape on the wire:

```json
{
  "error": {
    "code": "WORKSPACE_ROLE_INSUFFICIENT",
    "message": "This action requires the workspace role \"editor\" or higher",
    "details": { "required": "editor", "actual": "viewer" }
  }
}
```

- **The code is the contract.** The interface switches on it and translates it, under
  `error.<CODE>` in the locale file. The message is for a developer, and may be reworded at any
  time.
- Codes are `SCREAMING_SNAKE_CASE`, shaped `<SUBJECT>_<CONDITION>`, and declared in one list,
  `ERROR_CODES` in `packages/shared-types`.
- **What is not known never leaks.** It becomes `INTERNAL_ERROR` with a `correlationId`, and the
  error itself goes to the log under that id.
- A log line is an object of fields, then the message:
  `logger.warn({ err: error, userId }, 'An account due to go is still here')`.

## Validation

What crosses a boundary is checked against a Zod schema from `packages/shared-types`:

- **A request body**, by the `ZodBody` pipe:
  `@Body(new ZodBody(boardCreateSchema)) body: BoardCreate`. A body that fails becomes a
  `VALIDATION_FAILED` answer in the global filter, which lists what failed.
- **The environment**, when a service starts. A missing or malformed variable stops it with the
  variable's name.
- **What the pages receive**: an answer of the API, a message on the socket.

No request body is described twice, once for the API and once for the pages.

## Comments

A comment stays only where the code cannot say the thing itself:

- a fault or a quirk of a browser, a library or a protocol that the code works around;
- a security reason;
- a constraint that does not show: an order that must hold, a unit, what `null` means;
- a reason of performance that is not obvious.

One line, two at the very most. A comment that explains a name is a name to change. No comment
says what the code does, how it used to be or why a decision was taken: the commit message says
why. No banners, no commented-out code, no `TODO`.

```ts
// The update is merged onto the stored state. Replacing it would drop a concurrent client's save.
```

Everything in the repository is in English.

## Words of the interface

Every word the interface shows goes through `react-i18next`, from
`apps/web/src/i18n/locales/en.json`. A key is the area and then the name, in camelCase:
`board.emptyTitle`. Translated pieces are never joined: the sentence takes its values,
`t('trash.boards', { count })`.

## Testing

| Kind        | Runner                                           | Where                         |
| ----------- | ------------------------------------------------ | ----------------------------- |
| Unit        | Jest in the API, Vitest everywhere else          | Beside what it tests          |
| Integration | Jest, on a real Postgres, Redis and object store | `apps/api/test/*.int-spec.ts` |
| End-to-end  | Playwright                                       | `apps/web/e2e/*.e2e.ts`       |

A change comes with its tests. Pure logic gets a unit test: no database, no network, no mocked
ORM. What touches permissions, sign-in or the database gets an integration test. What happens on
the canvas gets an end-to-end test, because the canvas runs on pointer capture and only a real
browser shows it. [`DEVELOPMENT.md`](DEVELOPMENT.md#the-tests) says how to run each kind.

Three places are never left without one:

- **The role a person has on a workspace**, in `apps/api/test/permission.int-spec.ts`: direct
  membership, one group, several groups with different roles, and both at once. It is the one
  function where a fault shows someone what is not theirs.
- **The projection of a board's document into rows**, in `packages/board-doc`: search and
  everything else the database knows about a board comes from it.
- **Convergence**, in `packages/board-doc`: two sets of changes applied in both orders give the
  same document.

A test's name states the behaviour, not the method:
`it('takes the most permissive role across several groups')`.

## Commits and branches

[Conventional Commits](https://www.conventionalcommits.org/), and the scope, which commitlint
requires, is the part of the repository: `web`, `api`, `realtime`, `worker`, `shared-types`,
`board-doc`, `ui`, `infra`, `docs` or `deps`.

```
feat(web): add fractional z-ordering to element renderer
fix(api): filter soft-deleted rows from workspace board listing
chore(infra): prune turbo context in api dockerfile
```

One commit for one change. The body is optional and short: it says why, and what is different for
whoever uses the code. The diff shows how. Several points make a list, with a hyphen each and no
full stop at the end; a long list is a commit to split.

Branches are cut from `develop` and come back to it through a pull request. `main` takes a merge
at each release. Every package carries the same version, so an instance has one number.

## Across platforms

The code is written on Windows, macOS and Linux, and CI and the images are Linux:

1. **`.gitattributes` keeps line endings at LF.** A script committed with CRLF fails in an image
   with `exec format error`.
2. **No path is built with `+ '/'`.** `node:path`, or a `URL` for what a browser reads.
3. **kebab-case file names**, for the reason given [above](#files-and-directories).
