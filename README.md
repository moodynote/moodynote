<!-- Logo: replace the two files in .github/assets/, not this markup. logo-light.svg is the one shown on a light page. -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
  <img alt="Moodynote" src=".github/assets/logo-light.svg" height="64">
</picture>

# Moodynote

Moodynote is a self-hosted infinite canvas for collaborative moodboards and brainstorming, built
for collecting references in game development. It is an open-source alternative to Milanote.

Moodynote is in development, and its first public version will be 0.5.0. Until then you build the
container images from a clone: the [self-hosting guide](docs/SELF-HOSTING.md#installing) has the
commands.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-dark.jpg">
  <img alt="A Moodynote board with three landscape pictures, a palette taken from one of them, two notes joined by connectors to a picture and to an inner board, and a second person's cursor." src=".github/assets/hero-light.jpg">
</picture>

## What it does

- A board is an infinite canvas of cards: notes, images, videos, links, files, colour swatches,
  stickers, frames and other boards.
- You draw on it with a pen, a marker and a highlighter, and add shapes and connectors.
- People on a board see each other's cursors, follow one another and point with a laser.
- Comments and mentions come with notifications.
- Search covers boards and cards, with tags to filter by.
- A board keeps its history, can start from a template, and exports to PNG and PDF.
- A shared link opens a board to people without an account, with a password and an expiry date
  when you set them.
- Workspaces give each person a role, and there is OIDC sign-in, an audit log, API keys and
  webhooks.

## Self-hosting

Moodynote runs as a handful of containers started with Docker Compose: the API, the realtime
service, the worker, Postgres, Redis and an object storage. You need a host with Docker Engine and
its Compose plugin, a hostname that points at the host, and your own reverse proxy with TLS in
front.

1. Copy [`infra/docker-compose.standalone.yml`](infra/docker-compose.standalone.yml) and
   [`.env.example`](.env.example) to a directory on the host, and `.env.example` to `.env` beside
   them.
2. Fill in `.env`: the hostname, the passwords and the two secrets.
3. Build the three images from a clone of the repository.
4. Start the stack, and point your proxy at `127.0.0.1:8080`:

   ```sh
   docker compose -f docker-compose.standalone.yml up -d
   ```

5. Open the hostname. The first-run screen asks for the instance's name, the first account and a
   first workspace.

The [self-hosting guide](docs/SELF-HOSTING.md) has each step in full, the lines for Caddy, nginx
and Traefik, backups and upgrading.

## Documentation

|                                                |                                              |
| ---------------------------------------------- | -------------------------------------------- |
| [`docs/SELF-HOSTING.md`](docs/SELF-HOSTING.md) | Installing an instance, backups, upgrading   |
| [`docs/API.md`](docs/API.md)                   | API keys, the routes to start from, webhooks |
| [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)   | Running the stack from source, the tests     |
| [`docs/CONVENTIONS.md`](docs/CONVENTIONS.md)   | How the code is laid out and named           |

## Contributing

A bug goes in an issue, an idea or a question in a discussion, and a change of some size is worth
a word first. The code is a TypeScript monorepo: React, NestJS, and Yjs with Hocuspocus.
[`CONTRIBUTING.md`](CONTRIBUTING.md) has the setup, the checks and how a change comes in, and
[`SECURITY.md`](SECURITY.md) says how to report a vulnerability in private.

## License

[AGPL-3.0-only](LICENSE). Free and self-hostable in full, permanently, with nothing held back.
