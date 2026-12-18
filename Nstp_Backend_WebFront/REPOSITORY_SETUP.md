# nstp_website

This repository starts with a clean snapshot of the current website working files. Existing environment values, student database dumps, runtime uploads, logs and fixed-password account helpers are excluded. Old Git history is backed up locally, rather than copied into this repository.

Copy `.env.example` to `.env` and configure it for your environment. Keep production `.env`, uploads and database backups private. The mobile model asset and website production build assets are retained.

Create an initial administrator with `php artisan nstp:create-superadmin YOUR_EMAIL --name="Your Name"`. The command prompts for the password. No default accounts are seeded.

Hostinger currently uses the previous repository history. Back up its code, environment and uploads and plan a controlled switch before changing that server remote; do not force-push or merge unrelated histories.
