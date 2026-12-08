# GitHub workflows (move these into `.github/workflows/`)

For safety, StudyFit's assistant can't write into `.github/workflows/` on your
computer, because workflow files run code on GitHub with access to your secrets.
Review these three files, then move them yourself:

1. Create the folder `.github/workflows/` in the project root (next to `package.json`).
2. Move `ci.yml`, `keep-alive.yml` and `backup.yml` into it.
3. Run `backup-to-github.bat`.

| File | What it does | Needs |
|---|---|---|
| `ci.yml` | Type check + unit tests on every push | Nothing |
| `keep-alive.yml` | Queries the database every 3 days so the free plan never pauses it | Repository **variables** `SUPABASE_URL`, `SUPABASE_ANON_KEY` |
| `backup.yml` | Weekly encrypted data backup, kept 30 days | Repository **secrets** `SUPABASE_DB_URL` (Session pooler string), `BACKUP_PASSPHRASE` |

Variables and secrets live under GitHub → your repo → Settings → Secrets and
variables → Actions. Until they're added, those two workflows skip with a warning
instead of failing.

GitHub turns off scheduled workflows in a repository with no commits for 60 days,
so push something at least every couple of months (or re-enable it in the Actions tab).
