# Contributing to cmdline

Thank you for contributing. This repository follows a structured branching and verification workflow so `main` always stays deployable.

## Branching Model

- `main`: Production-ready, deployable code. Never commit directly to `main`.
- `develop`: Latest stable integration branch. All feature branches start from `develop`.
- `feat/<name>`, `fix/<name>`, `docs/<name>`: Short-lived working branches created from `develop`.

## Workflow

1. Sync with `develop` before starting work:
   ```bash
   git checkout develop
   git pull origin develop
   git checkout -b feat/your-feature
   ```
2. Keep commits small, focused, and descriptive (for example, `feat(api): add rate limit headers` or `fix(web): handle stream disconnect`).
3. Verify builds and tests pass before merging back to `develop`:
   ```bash
   npm run build
   npm test
   ```
4. Merge into `develop` (resolving any conflicts there), verify again, and only then promote `develop` into `main`.
