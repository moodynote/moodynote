# Development

Running Moodynote from its source, and its tests. [`CONVENTIONS.md`](CONVENTIONS.md) says how the
code is laid out and named, and [`CONTRIBUTING.md`](../CONTRIBUTING.md) how a change comes in.

## What it is made of

| Part                    | What it is                                                                 |
| ----------------------- | -------------------------------------------------------------------------- |
| `apps/api`              | The API (NestJS). It also serves the built pages and passes `/realtime` on |
| `apps/realtime`         | Carries a board between the people on it (Hocuspocus, Yjs)                 |
| `apps/worker`           | Converts uploaded videos                                                   |
| `apps/web`              | The pages (React, Vite), built into static files                           |
| `packages/shared-types` | The Zod schemas and the types the apps share                               |
| `packages/board-doc`    | The shape of a board's Yjs document, and the code that reads and writes it |
| `packages/ui`           | The components and the tokens of the interface                             |

Postgres holds the accounts and the boards, Redis the sessions and the queues, and an S3 object
store the files.

## Prerequisites

| Tool   | Version      | Notes                                                                 |
| ------ | ------------ | --------------------------------------------------------------------- |
| Node   | 24           |                                                                       |
| pnpm   | 10           | Through corepack, so that its version is the one `package.json` names |
| Docker | with Compose | Only for the three stores: the checks below need Node alone           |

```bash
corepack enable
pnpm install
```

Installing also sets three git hooks, from `lefthook.yml`: staged files are formatted on commit,
the commit message is checked, and the types and the unit tests run before a push.

## Checks that need only Node

```bash
pnpm format:check   # Prettier
pnpm lint           # ESLint
pnpm typecheck      # tsc --noEmit in every package
pnpm test           # the unit tests
pnpm build          # the production build
pnpm db:generate    # writes a migration when the database schema has changed
```

Turbo runs each of them package by package, and builds a package before the apps that use it.

`pnpm db:generate` compares the TypeScript schema in `apps/api/src/database/schema/` with the
migrations beside it, and connects to no database. A change to the schema is committed with the
migration it writes: CI runs the command and fails when anything comes out of it.

## The stack from source

With Docker, the whole of Moodynote runs on one machine from the code in the repository. Docker
runs the three stores and nothing else; the services run with Node, from the build. CI starts its
stack with these same files and commands, so every push tries them.

```bash
# Postgres, Redis and the object store, each answering on this machine only.
docker compose -f infra/docker-compose.dev.yml up -d --wait

pnpm build

# Each in a terminal of its own.
node --env-file=infra/dev.env apps/api/dist/main.js        # port 3000
node --env-file=infra/dev.env apps/realtime/dist/main.js   # port 3001
node --env-file=infra/dev.env apps/worker/dist/main.js     # port 3002

# The pages, with /api and /realtime passed on to the first two.
VITE_API_URL=http://localhost:3000 VITE_REALTIME_URL=http://localhost:3001 \
  pnpm --filter @moodynote/web exec vite preview --port 4173
```

The API brings the database up to date before it listens. Moodynote is then at
<http://localhost:4173>, and on a new database it opens on the first-run setup. `infra/dev.env` is
the environment of the three services, written for the stores of that compose file. After a
change, build again and start again what changed. Where one of the ports is taken, change it in the
compose file, in `infra/dev.env` and in `infra/test.env`. The passwords are written in those files:
they are not for an instance people use. `PUBLIC_URL` there is plain http because the pages are: with
an https address the browser drops the session's cookie, and signing in does nothing.

For work on the pages, the dev server takes the same two variables and serves them at
<http://localhost:5173> as they are edited:

```bash
VITE_API_URL=http://localhost:3000 VITE_REALTIME_URL=http://localhost:3001 \
  pnpm --filter @moodynote/web dev
```

`VITE_API_URL` can also name an instance that runs somewhere else, and then nothing but the pages
runs on this machine. The dev server passes `/api` and `/realtime` on to that host, so the browser
stays on one origin. Over https this works in Chromium and Firefox: WebKit does not send a `Secure`
cookie to `http://localhost`, and the session does not survive a reload.

Two tools the images carry are worth having beside Node: `pdftoppm`, from poppler, without which a
PDF is stored without its first page, and `ffmpeg`, which the worker converts an uploaded video
with.

```bash
docker compose -f infra/docker-compose.dev.yml down      # stops the stores and keeps what they hold
docker compose -f infra/docker-compose.dev.yml down -v   # stops them and empties them
```

The lines that set a variable before a command are for a POSIX shell; on Windows that is Git Bash.

## The tests

| Kind        | Command                 | Needs                                |
| ----------- | ----------------------- | ------------------------------------ |
| Unit        | `pnpm test`             | Node                                 |
| Integration | `pnpm test:integration` | Postgres, Redis and the object store |
| End-to-end  | `pnpm test:e2e`         | The whole stack and a browser        |

### Integration

```bash
# The parentheses keep the tests' environment out of the terminal.
(set -a; . infra/test.env; set +a; pnpm test:integration)
```

The integration tests empty every table between one test and the next. `infra/test.env` gives
them a database, a Redis database and a bucket of their own in the stores of
`infra/docker-compose.dev.yml`, so what the services hold is left alone. Never point them at a
database that is kept.

### End-to-end

```bash
# Once.
pnpm --filter @moodynote/web exec playwright install chromium

VITE_API_URL=http://localhost:3000 VITE_REALTIME_URL=http://localhost:3001 pnpm test:e2e
```

Playwright serves the built pages itself, with `vite preview` on port 4173, and the three services
must already be running.

- **The account.** On a database with no accounts the suite goes through the first-run setup and
  owns the account it makes, which is what happens in CI. On one that has accounts, name an
  administrator's in `E2E_EMAIL` and `E2E_PASSWORD`. A second account, a Viewer, is made when it
  is missing; `E2E_VIEWER_EMAIL` and `E2E_VIEWER_PASSWORD` name one that is already there.
- **Where it writes.** In a workspace of its own, named Smoke, which it creates, and whose board
  it empties at the start of a run.
- **The browsers.** Chromium, unless `E2E_BROWSERS` names more, comma-separated, from `chromium`,
  `firefox` and `webkit`. Only the ones named need installing.
- **The load test** is skipped unless `E2E_LOAD` is set. It fills a board with several hundred
  notes and times its frames, in Chromium, with the variables of the run above:
  `E2E_LOAD=1 pnpm --filter @moodynote/web exec playwright test load`.

The suite can borrow an instance that already runs, as the dev server can: name it in
`VITE_API_URL`, with an administrator's account, and use one made for tests. Over https WebKit
stops at the sign-in, for the reason given above.

In CI this job stays on `ubuntu-24.04`: Playwright 1.57 cannot install its browsers on 26.04.

What happens on the canvas is tested here and not in a unit test: the canvas is built on pointer
capture, which jsdom does not implement.

## The compose files

| File                                  | For                                                      | Images                 |
| ------------------------------------- | -------------------------------------------------------- | ---------------------- |
| `infra/docker-compose.dev.yml`        | Work from source, and CI                                 | The three stores alone |
| `infra/docker-compose.standalone.yml` | An instance, everything included                         | Published ones         |
| `infra/docker-compose.minimal.yml`    | An instance beside a database or a storage already there | Published ones         |

The two files for an instance never carry a `build:` context: a host that runs Moodynote pulls
images, it does not compile the repository. [`SELF-HOSTING.md`](SELF-HOSTING.md) describes them.

## The images

```bash
docker build -f infra/docker/node.Dockerfile --build-arg APP=api -t moodynote-api .
```

One Dockerfile builds the three services, chosen with `APP` (`api`, `realtime` or `worker`), from
the repository root. `turbo prune` cuts the build down to the app and the packages it uses, so a
change elsewhere reuses the installed dependencies. The API's image also carries the built pages,
which it serves from `WEB_ROOT`, and the Liberation fonts beside poppler: a PDF can name Helvetica,
Times or Courier without carrying them, and with no font its first page is drawn without text.

The `Images` workflow publishes them to `ghcr.io/moodynote/<service>`, for `amd64` and `arm64`:

| When                             | Tags                                                   |
| -------------------------------- | ------------------------------------------------------ |
| A push to `develop`              | `edge`                                                 |
| A tag `v<major>.<minor>.<patch>` | `<major>.<minor>.<patch>`, `<major>.<minor>`, `latest` |

A version's tag has to sit on `main` and match the version in the root `package.json`, or nothing
is published.

## Migrations

The API applies the pending migrations when it starts, unless `AUTO_MIGRATE_ENABLED` is false. It
holds a Postgres advisory lock while it does, so a second API starting beside it waits and then
finds nothing to do. To apply them without starting the API:

```bash
node --env-file=infra/dev.env apps/api/dist/database/migrate-cli.js
```

## Environment variables

[`.env.example`](../.env.example) lists them all. Each service checks its own when it starts, and
a missing or malformed one stops it with the variable's name.

| Variable                                                                  | Read by       | Notes                                                                                        |
| ------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------- |
| `NODE_ENV`, `LOG_LEVEL`, `APP_VERSION`                                    | all three     | `APP_VERSION` is what the health routes answer                                               |
| `DATABASE_URL`, `REDIS_URL`                                               | api, worker   |                                                                                              |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | api, worker   | As the services reach the store. No browser does: every byte travels through the API         |
| `PUBLIC_URL`                                                              | api           | The address people use: it goes in emails, invite and share links and OIDC redirects         |
| `JWT_SECRET`                                                              | api, realtime | Signs the sessions, and the token the two services show each other                           |
| `MOODYNOTE_SECRET_KEY`                                                    | api           | Seals the secrets the administration stores                                                  |
| `API_PORT`, `REALTIME_PORT`, `WORKER_PORT`                                | one each      | 3000, 3001 and 3002                                                                          |
| `API_INTERNAL_PORT`                                                       | api           | 3003. The only port the internal routes answer on                                            |
| `API_INTERNAL_URL`                                                        | realtime      | Where it reaches the API's internal port. The realtime service has no store of its own       |
| `REALTIME_INTERNAL_URL`                                                   | api           | Where it reaches the realtime service, to tell open boards that someone's access changed     |
| `AUTO_MIGRATE_ENABLED`                                                    | api           | Default `true`                                                                               |
| `TRUST_PROXY_HOPS`, `CLIENT_IP_HEADER`                                    | api           | How the visitor's address reaches the API: see below                                         |
| `WEB_ROOT`                                                                | api           | The built pages the API serves. The image sets it; unset when Vite serves them               |
| `API_DOCS_ENABLED`                                                        | api           | The OpenAPI explorer at `/api/docs`. Unset, it is on outside production and off inside it    |
| `DEV_CORS_ORIGIN`                                                         | api           | Outside production only: one origin allowed to call the API with credentials                 |
| `VITE_API_URL`, `VITE_REALTIME_URL`                                       | Vite          | Where the dev server and `vite preview` pass `/api` and `/realtime` on. The build reads none |

### Counting proxies for `TRUST_PROXY_HOPS`

The routes that take a password are limited per client address as well as per account, and behind
a proxy that address only exists in `X-Forwarded-For`. Express is told how much of that header to
believe by a count, never by `true`: trusting everything means taking the leftmost entry, which
the caller writes, so an attacker rotates a header field and the limit does nothing.

Count every proxy that appends to the header, nearest first. One proxy in front of the API is `1`,
the default. A proxy only appends when it trusts the one before it; otherwise it throws the
incoming header away and writes its own peer's address, which is what Caddy does by default. A CDN
in front of such a proxy is then lost.

When the edge writes the visitor's address into a header of its own, name it in `CLIENT_IP_HEADER`
and the API reads that instead: `CF-Connecting-IP` behind Cloudflare, `X-Real-IP` behind an nginx
set up to write it. Only when every request comes through that edge, because a client can send the
header itself.

To check a running instance, read the proxy's own access log, which records the headers it
received. Send one request with a query string to find it again.

Getting it wrong fails quietly in both directions: too low puts every caller in one bucket, so one
machine can use up the limit for everyone; too high lets a caller forge its address and pass the
limit. Guessing at one account is bounded either way, since that limit does not read the address.

### Anything run through turbo needs its variables declared

Turbo runs a task with only the variables `turbo.json` lists for it, whatever is exported around
it. Exporting `DATABASE_URL` and calling `turbo run` gives the task an empty `DATABASE_URL`, and
the failure names the variable as missing, which reads like a variable nobody set.

Add a variable to the task's `passThroughEnv` when it carries a connection string or a credential,
and to `env` when its value should change the cache key.

## CI

`.github/workflows/ci.yml` runs three jobs on a push to `develop` or `main` and on a pull request
to either:

- **Lint, typecheck, test, build**: the checks that need only Node, in the order above, and the
  migration check.
- **Integration tests**, on the stores of `infra/docker-compose.dev.yml`.
- **End-to-end tests**, on the stack started as [above](#the-stack-from-source). Chromium on every
  push; Chromium, Firefox and WebKit on `main`, on a pull request to `main`, and when "Run
  workflow" is pressed on the Actions tab.

A new push to a branch cancels the run still going for the one before.
