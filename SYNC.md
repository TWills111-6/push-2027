# Cross-device sync

The installed app saves locally first. When sync is configured, a sign-in screen comes before the app until this browser has an account. Someone already signed in still gets in offline. Use the same account on each device. While the app is open it syncs on reconnect, after edits and periodically. Theme and backup-download history are per device.

Use a dedicated Supabase project. Apply the SQL under supabase/migrations. Configure the actual HTTPS app URL as the Auth Site URL and an allowed redirect. Use the project URL and publishable key in .env.local for local development, or PUSH_SUPABASE_URL and PUSH_SUPABASE_KEY GitHub Actions variables for Pages. A privileged key belongs only on a server. The app remains local-only when these values are absent.

If the original PC data lives at localhost, export a JSON backup there. At the published URL, restore that backup before signing in and attaching the PC browser to the account. Then sign in on each additional device. Separate first-sync histories merge by workout ID. Changes to training settings, schedules and overrides travel as one unit. Reps added by the optimizer travel with the schedule. Conflicting edits require an explicit choice. Export a JSON copy before resolving a conflict or restoring a backup into an already synced account.
