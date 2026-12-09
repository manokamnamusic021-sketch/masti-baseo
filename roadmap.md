# Migration roadmap

- [ ] Resolve the selected security findings; reward verification and private-link policy await owner approval.
- [x] Verify Cloud persistence for uploaded video files and app data without changing features; URL-imported videos remain source links.
- [x] Inspect the archive and exclude its `.env` and unfiltered records.
- [x] Copy the existing MastiBase interface, API/server code, and video-encoder assets without changing the product design.
- [x] Create the app-state store and private upload bucket in Lovable Cloud.
- [x] Move account sign-in and role checks to Cloud Auth; preserve all profile fields from the archive (username, name, photo, bio, and social links).
- [x] Confirm the public address: https://masti-baseo.lovable.app.
- [ ] Replace every remaining masti-basen.lovable.app reference with the chosen public address.
- [ ] Verify signed-in account/profile and persistent data flows.
- [ ] Check the publish/security status and publish the updated app at the chosen address.
