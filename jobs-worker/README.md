# feedme-jobs

Cloudflare Worker replacement for the Go `jobs-server`. It is a stateless orchestrator:

- **Cron Trigger** (`*/15 * * * *`): lists feeds due for refresh from SvelteKit and POSTs each one.
- **`POST /refresh`** (Bearer `API_KEY`): runs the same wave on demand.
- **`GET /health`**: returns `OK`.

There is no queue or job database. A feed that fails is simply picked up again on the next
15-minute tick, because SvelteKit only sets `refreshedAt` after a successful refresh.

## Contract with the SvelteKit app (Railway)

- `GET {APP_URL}/api/feeds/refresh` → `{ "feedIds": string[] }`
- `POST {APP_URL}/api/feeds/refresh/{feedId}` → any 2xx is success

Requests run with a concurrency of 5 (the old backlite `NumWorkers` value). The Worker makes
`1 + N` requests per wave, so the Cloudflare **Workers Paid** plan (1,000 subrequests per
invocation) is needed once you have more than ~49 feeds due at once.

## Local development

```sh
cd jobs-worker
cp .dev.vars.example .dev.vars   # APP_URL=http://localhost:5173, API_KEY=dev-secret
pnpm install
pnpm test
pnpm typecheck
pnpm dev -- --test-scheduled
```

Start the SvelteKit dev server (`pnpm dev` in the repo root) first, then either:

```sh
curl http://localhost:8787/health
curl -X POST -H "Authorization: Bearer dev-secret" http://localhost:8787/refresh
curl "http://localhost:8787/__scheduled?cron=*/15+*+*+*+*"
```

## Deploy

1. Set the real `APP_URL` in `wrangler.jsonc` (the public Railway HTTPS URL).
2. Store the API key as a secret (never commit it):

   ```sh
   pnpm wrangler secret put API_KEY
   ```

3. Deploy:

   ```sh
   pnpm deploy
   ```

4. Trigger a wave manually to verify:

   ```sh
   curl -X POST -H "Authorization: Bearer $API_KEY" https://feedme-jobs.<your-subdomain>.workers.dev/refresh
   ```

Logs: `pnpm wrangler tail`, or the Workers Logs dashboard.

## Notes

- Auth on the SvelteKit refresh endpoints is intentionally out of scope for now. When you add it,
  add the shared header to the two `fetch` calls in `src/index.ts`.
- Cron triggers run in UTC and have a 1-minute minimum granularity. The `scheduled` handler awaits
  the whole wave (up to 15 minutes of wall time); if a wave ever takes longer than 15 minutes, the
  next tick can overlap it.
- `jobs-server/` (Go) is untouched and can be deleted once this Worker is verified in production.
