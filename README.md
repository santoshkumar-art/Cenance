# Cadence — Clock & Flowchart Task Planner

Cadence is an interactive multi-page task planner featuring:

- **Clock Page (`#/clock`)**: 24-hour and 12-hour AM/PM radial task clock with drag-to-reschedule arcs, conflict indicators, click-to-add hour slots, and an inline AI prompt bar that maps your day onto both the clock and flowchart.
- **Flowchart Page (`#/flowchart`)**: Interactive pan-and-zoom node-and-edge canvas (tasks, start/end, decisions, milestones, breaks). Drag nodes freely, drag from connector ports to link dependencies, label edges, auto-layout, auto-map from the clock, undo/redo, or ask the AI agent to draw the flow for you.
- **Tasks Page (`#/tasks`)**: Clean agenda/board list with priority and status filters, quick completion toggles, time adjustments, and direct links to each task on the Clock and Flowchart.
- **Agent Page (`#/agent`)**: Dedicated multi-turn AI Task & Flow Architect workspace that turns plain-language plans into connected clock blocks and flowchart diagrams.
- **Plugins Page (`#/plugins`)**: Modular AI provider configuration (Built-in Gemini, Google Gemini custom key, OpenAI, Anthropic Claude, or any HTTPS OpenAI-compatible endpoint), toggleable agent tool plugins, JSON workspace export/import, and local Linux run reference.

## Run Locally on Linux

### Prerequisites

- **Node.js 20+** (recommended: Node.js 22 LTS)
- **npm 10+** (bundled with Node.js)

Check your versions:

```bash
node -v
npm -v
```

### 1. Install dependencies

From the project folder:

```bash
npm install
```

### 2. Configure environment variables

Copy the example file:

```bash
cp .env.example .env
```

Optional: set `GEMINI_API_KEY` in `.env` if you want to use the **Built-in Gemini** server provider. You can also leave it empty and plug in your own API key (Gemini, OpenAI, Anthropic, or custom OpenAI-compatible endpoint) directly inside the **Plugins** page at runtime.

```env
GEMINI_API_KEY=""
APP_URL="http://localhost:3000"
```

### 3. Start in development mode

```bash
npm run dev
```

Open **http://localhost:3000** in your browser. All tasks, flowcharts, and preferences work locally in your browser even without signing in or setting up a cloud database.

### 4. Run a production build locally

```bash
npm run build
npm run start:local
```

This bundles both the frontend and `dist/server.js` and serves the full application on **http://localhost:3000**.

### Optional: Run unit tests and typecheck

```bash
npm run lint
npx tsx --test src/lib/clockMath.test.ts src/lib/flowMath.test.ts
```

## Notes on API Keys & Privacy

- API keys entered in the **Plugins** page are sent only per request to your local/server `/api/assistant` route and are never logged or saved to cloud storage.
- By default, custom keys stay in memory for the current session unless you explicitly check **"Remember this key in this browser only"**.
- Custom OpenAI-compatible base URLs must use HTTPS and block private/local network addresses to prevent SSRF.
