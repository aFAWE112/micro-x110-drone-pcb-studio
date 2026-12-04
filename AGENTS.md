# MICRO-X110 Drone Studio — Agent Workflow Rules

## Git Branch Policy (`micro-x110-drone-pcb-studio`)

- **Always** make all commits and pushes on branch **`dev`** (`origin/dev`).
- Verify `git branch --show-current` is `dev` before staging, committing, or pushing (`git checkout dev` if needed).
- Do **not** commit or push directly to `main` unless the user explicitly instructs a release or merge to `main`.
- Keep commits clean: never commit temporary scratch files or timestamp-only regenerated `stl/` artifacts unless CAD geometry actually changed.

## Required Verification Gates (Before Commit)

1. `npm run generate:stl` — verify all Manifold CAD watertight/printability/collision CI gates pass (`0` failures).
2. `npx tsc --noEmit` — verify strict TypeScript type-checking passes (`0` errors).
3. `npm run build` — verify production Vite bundle builds cleanly (`0` errors).
