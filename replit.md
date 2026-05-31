# MC Console Dashboard

A web dashboard for Minecraft server admins — streams live console output, lets you send commands from the browser, and schedules commands with CST-based timing that survives server and website restarts.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/mc-console run dev` — run the web dashboard (port 24298)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5 + WebSocket (ws package)
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)
- Frontend: React + Vite + TanStack Query + shadcn/ui

## Where things live

- `lib/api-spec/openapi.yaml` — API contract source of truth
- `lib/db/src/schema/scheduledCommands.ts` — DB schema for scheduled commands
- `artifacts/api-server/src/lib/websocket.ts` — WebSocket server (plugin + web clients)
- `artifacts/api-server/src/lib/scheduler.ts` — CST-aware command scheduler (30s polling)
- `artifacts/api-server/src/routes/scheduledCommands.ts` — REST routes for scheduler CRUD
- `artifacts/mc-console/src/` — React dashboard frontend
- `minecraft-plugin/` — Java Spigot 1.12.2 plugin (Maven project)
- `minecraft-plugin/target/mc-console-plugin-1.0.0.jar` — built plugin JAR

## Architecture decisions

- Plugin connects to backend via `/plugin-ws` WebSocket; web browsers connect via `/console-ws`
- Backend relays console logs from plugin → all web clients, and commands from web → plugin
- Scheduled commands stored in PostgreSQL; backend scheduler runs every 30s using UTC timestamps — all CST conversion happens in the UI only
- Scheduler is fully independent of Minecraft server time (CST logic lives in the website backend)
- Plugin uses pure Java 8 WebSocket (no external library) for maximum compatibility with 1.12.2

## Product

- Live console stream from Minecraft server to browser
- Send commands from browser → executed on server console
- Schedule commands with date/time in CST, repeat (once/daily/weekly), persisted in DB
- Scheduled commands fire even when browser is closed; survive backend and server restarts

## Minecraft Plugin Setup

1. Download `minecraft-plugin/target/mc-console-plugin-1.0.0.jar`
2. Put it in your server's `plugins/` folder
3. Edit `plugins/MCConsole/config.yml`:
   - Set `backend-url` to your published Replit app WebSocket URL: `wss://your-app.replit.app/plugin-ws`
4. Restart (or `/reload`) your Minecraft server
5. Use `/mcconsole status` in-game to check connection

## User preferences

- Scheduling uses CST (America/Chicago) independent of server timezone
- No API keys or external auth — direct WebSocket connection

## Gotchas

- Plugin WebSocket path `/plugin-ws` and `/console-ws` are listed in the api-server `artifact.toml` paths so the proxy forwards them
- Scheduled commands only fire if the web backend is running (published app recommended)
- Maven build requires `export PATH="$HOME/.nix-profile/bin:$PATH"` before `mvn`
- After any OpenAPI spec change, run codegen before using updated types

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
