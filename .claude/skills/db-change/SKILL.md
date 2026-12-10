---
name: db-change
description: Safely make a Prisma 7 schema change for the BOI ST#N backend: edit schema, validate, regenerate the client, type-check, then apply only after Stanley approves.
disable-model-invocation: true
argument-hint: "<what to change, e.g. add a 'featured' flag to Letter>"
---

# /db-change $ARGUMENTS

The project uses **Prisma 7** with the pg adapter. Connection URLs live in `backend/prisma.config.ts`, not in `schema.prisma`. There is **no migration history**: changes are applied with `prisma db push`, and custom SQL lives in `backend/prisma/schema.sql` (applied by `npm run prisma:sql -w backend`). The database is Supabase Postgres, which holds **live data**.

## Steps
1. **Plan.** Read `backend/prisma/schema.prisma` and every route and seed file that uses the affected models (`grep -rn "<ModelName>" backend/src backend/prisma`). Describe the change, which code must change with it, and whether it is destructive (dropping or renaming a column or table, making a column required without a default, changing a type). Stop and wait for Stanley's OK.
2. **Edit** `schema.prisma`, and `schema.sql` if the change needs SQL functions, triggers or RLS. Keep the no-merch/no-membership scope: don't reintroduce removed models.
3. **Validate**: `cd backend && npx prisma validate`.
4. **Regenerate**: `npm run prisma:generate -w backend`.
5. **Update code** that uses the changed fields (routes, Zod schemas, `seed.ts`, `Frontend/script.js` if API shapes change).
6. **Type-check**: `npm run check -w backend` must pass.
7. **Preview the database impact** without applying it: `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` (or the equivalent for the installed Prisma 7 version; check with context7 if the flags differ). Show Stanley the SQL.
8. **Apply only with an explicit yes** in chat, naming the target database. Prefer the local Docker database first (`docker compose up -d`, local `DATABASE_URL`). For Supabase: suggest a backup or a Supabase branch first, then `npx prisma db push`. Never use `--accept-data-loss` or `--force-reset` unless Stanley explicitly asks.
9. **Report**: what changed, the commands run and their output, and the follow-ups (redeploy `boi-stn-backend` on Railway so the new client ships).
