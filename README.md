# 9Crew Agent Control — Kiro Crew App

Companion Kiro Crew App (`nine-crew`) for **9Crew**, resurrecting Bell Labs Plan 9 (`9P2000.L` synthetic filesystem) and `acme` Paper/Ink control surfaces as a deterministic maker-checker safety plane for autonomous Kiro agents.

## Capabilities

- **Dashboard UI (`/apps/nine-crew`)**: Monochrome Paper/Ink control surface built against `@kirocrew/app-sdk` and `@kirocrew/app-sdk/ui`, streaming live state from the local `9crewd` daemon (`http://127.0.0.1:9090` / `ws://127.0.0.1:9090/ws`).
- **Maker-Checker Safety Gates**: Review `PENDING_HUMAN` proposals (destructive git pushes, secret reads, runaway token anomalies) and issue `Approve Action` or `Halt Agent` decisions.
- **Live `9P` Namespace Explorer**: Read `/agents`, `/gates`, `/specs`, `/forecast/burn`, and `/otel/summary`, and issue `halt` / `resume` writes to `/agents/<id>/ctl`.
- **Bundled Agent, Skill & MCP Server**: Ships `nine-crew-guardian`, the `nine-crew-9p` operational skill, and the `nine-crew` MCP stdio server (`9crewd mcp-stdio`).

## Prerequisites

- Kiro Crew gateway running on `http://localhost:5476`
- Local `9crewd` daemon running on `http://127.0.0.1:9090` (`9crewd serve`)
- Node.js 22+ and npm

## Build the UI Bundle

`@kirocrew/app-sdk`, `@kirocrew/app-sdk/ui`, `react`, `react-dom`, and `lucide-react` are provided at runtime by the Kiro Crew host import map (`window.__kirocrew_modules`) and are externalized in `ui/vite.config.ts` — do **not** `npm install @kirocrew/app-sdk`.

```bash
cd ui
npm install
npx tsc --noEmit
npm run build
```

This emits `ui/dist/index.mjs`.

## Local Development with Kiro Crew

1. Start the `9Crew` core daemon (from the main `9Crew` repository):
   ```bash
   ./bin/9crewd serve
   ```
2. Install and enable this app in Kiro Crew (`localhost:5476`):
   ```bash
   kirocrew app install /absolute/path/to/kiro-crew-app
   kirocrew app enable nine-crew
   ```
   Or iterate directly with Kiro Crew app dev mode:
   ```bash
   kirocrew app dev /absolute/path/to/kiro-crew-app
   ```
   Open `http://localhost:5476/apps/nine-crew`.

## Structure

```text
kiro-crew-app/
├── LICENSE
├── README.md
├── app.json
├── assets/
│   └── icon.png
├── agents/
│   └── nine-crew-guardian.json
├── skills/
│   └── nine-crew-9p/
│       └── SKILL.md
└── ui/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    └── src/
        ├── kirocrew-app-sdk.d.ts
        └── App.tsx
```
