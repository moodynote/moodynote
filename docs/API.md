# The API

Moodynote's API is the one its own pages use, under `/api`. A person reaches it with an API key made
on the API keys page of their settings.

## Keys

A key is sent as a bearer token:

```bash
curl -H "Authorization: Bearer mnk_..." https://moodynote.example.com/api/workspaces
```

It acts as the person who made it, with their roles in each workspace, and is one of two kinds:

| Scope   | May                                     |
| ------- | --------------------------------------- |
| `read`  | `GET` requests only                     |
| `write` | everything the person may do in the API |

No key reaches the password, the account's deletion, the download of its data, or the keys: those
take a signed-in session. A key is shown once when it is made; only its first characters are kept to
tell it apart. Each key may make 600 requests a minute, after which it answers `429` with
`retryAfterSeconds`.

## What to call

The full map is the OpenAPI explorer at `/api/docs`, on an instance that sets `API_DOCS_ENABLED=true`.
The usual starting points:

| Request                              | Answers                                                 |
| ------------------------------------ | ------------------------------------------------------- |
| `GET /api/workspaces`                | the workspaces the person reaches, with their role      |
| `GET /api/boards?workspaceId=…`      | a workspace's boards                                    |
| `GET /api/boards/:id/cards`          | a board's cards as JSON, back to front                  |
| `GET /api/boards/:id/comments`       | a board's comments                                      |
| `GET /api/workspaces/:id/search?q=…` | cards and boards matching words or tags                 |
| `GET /api/assets/:id`                | a file's bytes; `?w=320` or `?w=1024` for a smaller one |
| `GET /api/workspaces/:id/templates`  | a workspace's templates                                 |

Cards are read only. Their list follows the board a few seconds behind, since it is written once the
board's document is saved.

A board is made with `POST /api/boards` and `{ "parentBoardId": "…", "title": "…" }`; adding
`"template"` starts it with a template's cards: a workspace template's id, or one of the instance's
own, `character`, `level`, `competitors` or `kanban`. The API places no portal for it: the parent
board lists it under "Not on the canvas".

Errors answer `{ "error": { "code": "...", "message": "..." } }`; the code is the contract, the message
may change.

## Webhooks

A workspace's owners add webhooks in its settings, under Webhooks. Each sends some of three
events:

| Event             | When                                                              |
| ----------------- | ----------------------------------------------------------------- |
| `board.updated`   | a board rests after being worked on; says how many cards changed  |
| `comment.created` | a comment is written, with its author and its words               |
| `mention.created` | someone is mentioned in a comment or a note, once for each person |

A Discord or Slack webhook gets a message ready for the channel. A JSON one gets the event itself,
with the names it needs and a link to the place:

```json
{
  "id": "5d1c…",
  "event": "comment.created",
  "occurredAt": "2026-12-03T10:00:00.000Z",
  "url": "https://moodynote.example.com/w/…/b/…?focus=…&comments=1",
  "workspace": { "id": "…", "name": "Studio" },
  "board": { "id": "…", "title": "Spring launch" },
  "cardId": "…",
  "comment": { "id": "…", "author": { "id": "…", "name": "Ada" }, "text": "Too dark?" }
}
```

It carries `X-Moodynote-Event`, `X-Moodynote-Delivery` (the same `id` on every try) and
`X-Moodynote-Signature: sha256=<hex>`, the HMAC-SHA256 of the raw body under the secret shown when
the webhook was made. Check it before trusting the body:

```js
const expected = 'sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex');
const genuine =
  expected.length === signatureHeader.length &&
  timingSafeEqual(Buffer.from(expected), Buffer.from(signatureHeader));
```

Any `2xx` answer within ten seconds counts as delivered; anything else, a redirect included, is tried
again five times over about forty minutes. After five events in a row that never arrived, the webhook
pauses itself until an owner resumes it.
