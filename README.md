Environment and secrets
Root env strategy: Use per-service .env files under each directory and load them via compose; avoid a single global .env to limit blast radius.

Frontend envs:

frontend/.env.example with variables prefixed VITE_ (e.g., VITE_API_BASE_URL=http://localhost:8000).

Django envs:

    backend/.env.example including DJANGO_SETTINGS_MODULE=app.app.settings.dev, SECRET_KEY=<dev-only>, DEBUG=True, DATABASE_URL=postgres://....

n8n envs:

    workflows/env/.env.example including N8N_HOST, N8N_PORT, N8N_PROTOCOL, N8N_ENCRYPTION_KEY, N8N_BASIC_AUTH_*.

Secrets management:

    Local: .env files untracked.

    CI/CD: Store secrets in GitHub Actions Secrets; inject into jobs and compose with --env-file.

CI/CD pipeline layout
    Branching and commits
    Main branches:

    Label: main — stable releases.

    Label: develop — integration branch for ongoing work.

    Short-lived branches:

    Label: feature/*, fix/*, chore/*.

    Commit convention:

    Label: Conventional Commits (e.g., feat(frontend): add login page, fix(backend): handle empty payload).

Local dev expectations
    Label: n8n runs at http://localhost:5678; exports are mounted read-only to simplify diffing, but imports happen via scripts to persist into the n8n DB volume.

    Label: Keep credentials out of JSON; use n8n Credentials with environment-backed values.

n8n workflows versioning and deployment Versioning strategy
        Label: One JSON per workflow under workflows/export/ named with an ordered prefix and slug, e.g., 003_send_slack_alerts.json.

        Label: Changes via PRs; reviewers diff JSON to confirm node edits. Consider semantic commits feat(workflows): add daily report.

CD example (container registry + deploy)
    Label: Build images on main merges, push to registry, deploy via compose or k8s.

    Label: Use environment matrices for staging and prod with distinct secrets and --env-file.