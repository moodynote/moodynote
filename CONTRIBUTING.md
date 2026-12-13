# Contributing to Moodynote

Moodynote is free software under the [AGPL-3.0](LICENSE), and it takes contributions of every
size: a bug report, a fix, a feature, a page of documentation. Whoever takes part follows the
[code of conduct](CODE_OF_CONDUCT.md).

## Where things go

- **A bug** goes in an issue: what you did, what you expected, what happened instead, and the
  browser you were using.
- **An idea or a question** starts as a discussion.
- **A vulnerability** goes in neither: [`SECURITY.md`](SECURITY.md) says how to report it in
  private.
- **Someone's behavior** goes in private too: [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md#enforcement)
  says where.
- **A change of some size** is worth a word first, in an issue or a discussion, before you write
  it.

## Setting up

Node 24 and pnpm 10, the second through corepack, so that its version is the one the repository
names:

```bash
corepack enable
pnpm install
```

Installing also sets three git hooks: staged files are formatted on commit, the commit message is
checked, and the types and the unit tests run before a push.

[`docs/CONVENTIONS.md`](docs/CONVENTIONS.md) says how the code is laid out and named. Read it
before writing code.

## Checking a change

These need only Node, and a pull request is expected to pass them:

```bash
pnpm format:check   # formatting
pnpm lint
pnpm typecheck
pnpm test           # unit tests
pnpm build          # the production build
```

A change to the database schema comes with its migration: `pnpm db:generate` writes it from the
TypeScript schema, with no database to connect to.

The integration tests need Postgres, Redis and an S3 store, and the end-to-end tests the whole
stack and a browser. CI runs both on every pull request, the end-to-end suite in Chromium, so a
pull request can lean on it. With Docker you can run them yourself, and Moodynote with your change
in it: [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md#the-stack-from-source) has the commands, which
are the ones CI starts from.

A change comes with its tests. Pure logic gets a unit test beside it; what touches permissions,
sign-in or the database gets an integration test; what happens on the canvas gets an end-to-end
test, because the canvas runs on pointer capture and only a real browser shows it
([`docs/CONVENTIONS.md`](docs/CONVENTIONS.md#testing)).

## Commits and pull requests

- Branch from `develop` and open the pull request against `develop`. `main` takes a merge at each
  release.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org/), with the part of
  the repository as the scope: `web`, `api`, `realtime`, `worker`, `shared-types`, `board-doc`,
  `ui`, `infra`, `docs` or `deps`. One commit for one change, and its body, when it has one, says
  why:

  ```
  fix(api): filter soft-deleted rows from workspace board listing
  ```

- The pull request says what changes and why, and how you tried it. A change to the interface
  comes with a screenshot or a short recording.
- Everything in the repository is in English: code, comments, documentation. The words the
  interface shows go through `react-i18next`, from `apps/web/src/i18n/locales/en.json`.
- A new dependency is a decision: say in the pull request what it is for and what else you looked
  at.

## License

A contribution is licensed under the AGPL-3.0, like the rest of the code, and there is nothing to
sign. Send only what you have the right to license this way.
