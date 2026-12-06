# Migration roadmap

- [x] Inspect the archive and exclude its `.env` and unfiltered records.
- [x] Copy the existing MastiBase interface, API/server code, and video-encoder assets without changing the product design.
- [x] Create the app-state store and private upload bucket in Lovable Cloud.
- [ ] Move account sign-in and role checks to Cloud Auth; profile schema awaits the user's choice.
- [ ] Verify key flows and request existing records/media exports if the user wants them migrated.
- [ ] Confirm the public URL and publish; URL selection awaits the user's answer.
