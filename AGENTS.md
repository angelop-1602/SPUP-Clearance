# Repository Guidelines

## Project Structure & Module Organization

This SPUP research clearance portal uses Next.js App Router, React, TypeScript, Tailwind CSS, and Supabase. Pages and API route handlers live in `src/app/`. UI components are grouped under `src/components/` by admin, forms, tracking, and reusable controls. Put client-facing submission and export operations in `src/services/`, shared integrations and server helpers in `src/lib/`, and shared types in `src/types/`. Static assets live in `public/`. Supabase schema and setup instructions live in `supabase/`.

## Build, Test, and Development Commands

Use Node.js 20 or later and npm.

- `npm ci` installs dependencies from the lockfile.
- `npm run dev` starts the local Turbopack server at `http://localhost:3000`.
- `npm run lint` runs the configured ESLint checks. Run it separately because the build skips linting.
- `npx --no-install tsc --noEmit --incremental false` checks TypeScript without writing build metadata.
- `npm run build` creates the production build. `npm start` serves that build locally.

## Coding Style & Naming Conventions

Use two-space indentation and follow the surrounding file’s quote style. Use PascalCase for React component files, camelCase for functions and variables, and `route.ts` for API handlers. Use the `@/` alias for imports across source directories. Keep TypeScript strict and narrow untrusted inputs before use.

## Testing Guidelines

There is no automated test runner, coverage threshold, or test naming convention configured. Run lint, type checking, and a production build before opening a PR. Use a separate Supabase project and synthetic records to check affected workflows. For submission changes, verify upload and tracking. For admin changes, verify authorized access, denial for unauthorized users, and any affected clearance or export actions.

## Security & Configuration

Follow `supabase/README.md` to initialize a development project. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`. Keep the service-role key server-side and out of Git. Reuse `requireAdmin()` for protected API handlers.

## Commit & Pull Request Guidelines

Recent commits generally use short, plain-language summaries. Describe the specific change, link related issues when available, list verification steps, and include screenshots for visible UI changes.
