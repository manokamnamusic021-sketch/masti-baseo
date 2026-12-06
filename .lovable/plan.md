# Masti Basen setup

## What will change
- Bring the provided Masti Basen app into the current project without redesigning its screens or removing its features.
- Connect its persistent app data and media storage to Lovable Cloud with the same server-only access boundaries.
- Replace the source login provider with Lovable Cloud sign-in while preserving the existing email/Google sign-in experience where supported; keep existing account and record import pending until safe exports are available.
- Keep source credentials out of the project and document any provider setup or data export still needed.
- Verify the app, its key API/media paths, tests, and preview before publication.
- Hold publication until the user selects the public URL; check whether the requested name is available before claiming it.

## Technical details
- Keep the target project's pinned TanStack Start/React versions; merge only the dependencies needed by the supplied source.
- Preserve the existing route and API contracts under TanStack Start, moving state persistence to the source `app_state` model in Lovable Cloud with server-only permissions and the legacy API-key verification function.
- Keep uploaded media and FFmpeg assets on compatible existing URLs where available; do not copy source `.env` values or import unfiltered records.
- Record the resulting architecture in `AGENTS.md` and keep `roadmap.md` current through verification and URL cutover.
