# dimedropper-logo-frontend

Upload a school directory spreadsheet, watch it enrich, download it back with GoFan and website logo URLs added.

Next.js 16 (App Router) + React 19 + Tailwind v4. Deploys to Vercel. Talks to the `dd-logo-scraper` FastAPI service on Render.

## Setup

```bash
npm install
cp .env.example .env.local   # point NEXT_PUBLIC_API_URL at the API
npm run dev
```

`NEXT_PUBLIC_API_URL` **must end with a trailing slash** — `routes.api` paths carry no leading slash and are appended directly to it.

## Structure

```
app/page.tsx                       server component -> <LogoEnricher />
components/logo-enricher/
  index.tsx                        upload -> poll -> results table -> download
  schema.ts                        yup: file required, .xlsx/.csv, <=10 MB
  constants.ts                     poll interval, stage labels
components/common/{Button,Loader,FileUpload,GenericTable}/
utils/{api-call,routes,validation}/
config.ts                          the only reader of process.env
```

Conventions live in `.claude/skills/` (`web-structure`, `web-api-patterns`, `web-best-practices`) — component-per-folder, all paths through `utils/routes`, calls only via `apiCall`, Tailwind composed with `cn()`.

## Notes for future work

- **`apiCall` has a FormData branch.** It deliberately omits `Content-Type` for uploads so the browser sets the multipart boundary itself; setting it by hand corrupts the request.
- **Polling passes `skipCache: true`.** `apiCall` caches GETs in a module-level Map, so without it the job status would be read once and never update. There's also a `MAX_POLL_ATTEMPTS` cap (~20 min) so a wedged job doesn't poll forever.
- **Downloads are plain `<a href>`** to the API, not axios blobs — `Content-Disposition` from the backend drives the filename.
- **The `.xlsx` button only shows for `.xlsx` uploads.** A CSV upload has no workbook to enrich, so the API returns 404 for `format=xlsx`.
- **This app is light-only by design.** `globals.css` re-points Tailwind's `dark:` variant at a `.dark` class that is never set. Tailwind ties `dark:` to `prefers-color-scheme` by default, which turned `GenericTable`'s `dark:text-neutral-200` into near-white text on the white table for anyone with dark mode on. Don't re-add the `prefers-color-scheme` block without restyling the table.
- **Logos use a plain `<img>`, not `next/image`.** They come from arbitrary school CDNs; `next/image` would need every host allow-listed in advance, which breaks the moment someone uploads a different district.

## Deploy (Vercel)

Set `NEXT_PUBLIC_API_URL` to the Render URL (with trailing slash), and set `FRONTEND_ORIGIN` on the Render service to this app's domain.
