# Project overview

Nx monorepo with pnpm. Three apps under `apps/`: summary, web, worker. Shared libs under `libs/`. Use `tsconfig.base.json` for shared TS config.

## Build & run

```bash
pnpm dev            # start api + ui
pnpm lint           # eslint .
pnpm test           # vitest for tracker-core, tracker-sync, shared-utils, garmin
```

## Code style

- TypeScript is required for all source files (`*.ts`, `*.tsx`)
- Follow existing patterns in the codebase
- Run `pnpm lint` before committing
- Add or update tests for changed code

## Module boundaries

Nx enforces dependency constraints via tags. Don't add imports between libs unless a matching boundary rule exists.
