# Self-hosting

Running an instance of your own: installing it, keeping a copy of it, and bringing it to a new
version. The stack is a handful of containers started with Docker Compose: the API, which also
serves the pages; the realtime service, which carries a board between the people on it; the worker,
which converts videos; and Postgres, Redis and SiLo, the object storage.

## What it needs

- A host with Docker Engine and its Compose plugin.
- A hostname whose DNS record points at the host.
- A reverse proxy in front, with TLS. The stack brings none: [the reverse proxy](#the-reverse-proxy)
  has the lines for Caddy, nginx and Traefik.
- Disk for what people put on their boards: pictures, files up to 50 MB, videos up to 1 GB.

## Which compose file

| File                                  | For                                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `infra/docker-compose.standalone.yml` | Everything in the box: Postgres, Redis and SiLo, the object storage                                           |
| `infra/docker-compose.minimal.yml`    | The same, made to give way: delete the Postgres, Redis or storage service and point its variables at your own |

The rest of this guide uses the standalone file. With the minimal one:

- `PUBLIC_URL`, the whole address with `https://`, takes the place of `APP_DOMAIN`.
- `DATABASE_URL`, `REDIS_URL`, and `S3_ENDPOINT`, `S3_REGION` and `S3_BUCKET` name what you bring.
  `MINIO_ROOT_USER` and `MINIO_ROOT_PASSWORD` are then the keys of your store.
- A database or a Redis you delete from the file leaves its `x-depends-on-data` block too.

## Installing

1. **Copy the compose file and `.env.example`** to a directory of their own on the host, and
   `.env.example` to `.env` beside them.

2. **Fill in `.env`.** Every variable is checked when the services start, and one that is missing
   stops them with its name. The ones to set:

   | Variable                                 | What                                                                                                      |
   | ---------------------------------------- | --------------------------------------------------------------------------------------------------------- |
   | `APP_DOMAIN`                             | The hostname, without `https://`                                                                          |
   | `POSTGRES_PASSWORD`                      | The database's password, in letters and digits alone, since it goes in an address: `openssl rand -hex 24` |
   | `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD` | The storage's credentials: `openssl rand -hex 24` for the password                                        |
   | `JWT_SECRET`                             | Signs the sessions: `openssl rand -base64 48`                                                             |
   | `MOODYNOTE_SECRET_KEY`                   | Seals the secrets the administration stores: `openssl rand -base64 32`                                    |
   | `TRUST_PROXY_HOPS`, `CLIENT_IP_HEADER`   | How the visitor's address reaches the API: one proxy in front is the default                              |

   The database and storage credentials are written into their data the first time the stack
   starts, and `MOODYNOTE_SECRET_KEY` seals the OIDC client secret and the mail server's password:
   keep `.env` with your backups, since changing any of them afterwards locks the stack out of its
   own data.

3. **Choose the version.** `MOODYNOTE_VERSION` in `.env` is the tag of the images, which come
   from `ghcr.io/moodynote` for `amd64` and `arm64`. `latest` is the newest version; a number,
   such as `0.5.0`, stays where it is until you change it.

4. **Start it**, and point your proxy at `127.0.0.1:8080`. `APP_PORT` changes the port, and
   `APP_BIND=0.0.0.0` opens it to a proxy on another machine. Nothing else is published: every file
   travels through the API.

   ```sh
   docker compose -f docker-compose.standalone.yml up -d
   docker compose -f docker-compose.standalone.yml ps
   ```

   Every service has a health check; the API is ready when `https://<your hostname>/api/health`
   answers `{"status":"ok",...}`.

5. **Open the hostname.** An instance with no accounts asks for its name, then for the first
   account, which administers it, then for a first workspace. From then on the first-run screen is
   gone for good.

### With a database, a Redis or a storage of your own

Set its address in `.env` before the first start, and the stack uses it in place of its own:

| Variable                                | What                                                                                                                                                |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                          | `postgres://user:password@host:5432/moodynote`. The stack brings Postgres 17                                                                        |
| `REDIS_URL`                             | `redis://host:6379`. The stack brings Redis 7                                                                                                       |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET` | An S3-compatible storage, with its keys in `MINIO_ROOT_USER` and `MINIO_ROOT_PASSWORD`. A bucket that is not there is created, if the keys allow it |

The address is the one the containers reach: `localhost` is the container itself. The service it
replaces keeps running, empty. To leave it out, delete it from the compose file, with the lines that
wait for it under `x-depends-on-data` or, for the storage, under the API's `depends_on`. With
Postgres and Redis both gone that block is empty, and Compose refuses it: delete it too, with the
lines that name it and any `depends_on` left with nothing in it.

## The reverse proxy

Forward one hostname to the API, which serves the whole app, and compress there too.

```caddyfile
moodynote.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:8080
}
```

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 0;
    gzip on;
    gzip_types application/json;
}
```

nginx refuses a request over 1 MB on its own: `client_max_body_size 0` leaves the limit to Moodynote.

With Traefik, a router for the hostname to the `api` service on port 3000, and its `compress`
middleware. One proxy in front is `TRUST_PROXY_HOPS=1`, the default; behind Cloudflare, set
`CLIENT_IP_HEADER=CF-Connecting-IP` as well (see [`.env.example`](../.env.example)).

## After the first run

The administration's menu holds the rest:

- **General**: the instance's name, and how large a picture may be.
- **Sign-in**: whether anyone may make an account, and OIDC: the team's provider, whose redirect
  URL the page shows for you to give it.
- **Email**: the mail server that sends invites and notifications. Without one, an invite's link is
  copied by hand.
- **History**, **Trash**, **Audit log**: how long each keeps what it holds.

A proxy or an edge with a limit on the size of a request caps what can be uploaded: Cloudflare's
free plan, for one, refuses a request over 100 MB, and a video goes up in one request.

## Backups

What holds the instance:

| What                        | Where                  |
| --------------------------- | ---------------------- |
| Accounts, boards, settings  | volume `postgres-data` |
| Pictures, files, videos     | volume `storage-data`  |
| The secrets and credentials | `.env`                 |

Redis holds the sessions and what is on its way: videos waiting to be converted, webhooks to send
again. It is left out of the copy: lost, it signs everyone out, and a video still waiting for its
conversion is never converted.

The database and the storage refer to each other, so they are copied together, with the stack
stopped for the minute it takes. Docker names the volumes after the project, `moodynote`:

```sh
docker compose -f docker-compose.standalone.yml stop
for volume in postgres-data storage-data; do
  docker run --rm -v moodynote_$volume:/data:ro -v "$PWD":/backup alpine \
    tar czf /backup/$volume-$(date +%F).tar.gz -C /data .
done
docker compose -f docker-compose.standalone.yml start
```

Keep the two archives and `.env` somewhere other than the host.

The commands copy the database and the storage the stack brings. One of your own is not in the
archives: copy it with its own tools, while the stack is stopped.

### Restoring

Into a stack with the same `.env`, and the same major version of Postgres (17) as the copy:

```sh
docker compose -f docker-compose.standalone.yml down
# Only when replacing an instance that is there: this deletes it.
docker volume rm moodynote_postgres-data moodynote_storage-data
docker compose -f docker-compose.standalone.yml up --no-start
for volume in postgres-data storage-data; do
  docker run --rm -v moodynote_$volume:/data -v "$PWD":/backup alpine \
    tar xzf /backup/$volume-<date>.tar.gz -C /data
done
docker compose -f docker-compose.standalone.yml up -d
```

## Upgrading

Take a backup first: a new version can change the database, and the way back to the version before
is the backup.

```sh
# When .env names a version: MOODYNOTE_VERSION=<the new one>
docker compose -f docker-compose.standalone.yml pull
docker compose -f docker-compose.standalone.yml up -d
```

The API brings the database up to date as it starts, inside one transaction, and a lock makes a
second API wait while the first does it. A change that fails is undone, and the API stops and tries
again on its next start. This says why:

```sh
docker compose -f docker-compose.standalone.yml logs api
```

To run that step yourself instead, set `AUTO_MIGRATE_ENABLED=false` and, after the backup and the
pull, before starting the new version:

```sh
docker compose -f docker-compose.standalone.yml run --rm api node dist/database/migrate-cli.js
docker compose -f docker-compose.standalone.yml up -d
```
