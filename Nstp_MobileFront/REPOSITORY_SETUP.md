# nstp_mobile

This repository starts with a clean snapshot of the current mobile working files. Existing environment values, student database dumps, runtime uploads, logs and fixed-password account helpers are excluded. Old Git history is backed up locally, rather than copied into this repository.

Copy `.env.example` to `.env` and configure it for your environment. Keep production `.env`, uploads and database backups private. The mobile model asset and website production build assets are retained.

Install dependencies with `npm ci`. Preserve the existing Expo project ownership, project ID and signing credentials.
