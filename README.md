# EvidenceLens

Trace every claim. Understand the evidence.

A local research workspace that turns uploaded sources into an evidence matrix, citation-linked synthesis, and inspectable run trace. Research analysis uses Gemini. An optional akta.pro connection discovers company/news summaries that can be imported as clearly labeled secondary sources.

## Run locally

Requires Node.js **22.13 or newer** and npm. Built and checked on Windows with Node 22.22.2. Node's built-in SQLite may print an experimental-feature warning.

```powershell
cd evidencelens
npm ci
Copy-Item .env.example .env.local
# Edit .env.local locally to add your API keys. Do not overwrite an existing key file.
npm run dev
```

Open **http://127.0.0.1:3000**. If .env.local already exists, edit it instead of copying over it. On macOS/Linux, use `cp .env.example .env.local` for a new key file.

```dotenv
GEMINI_API_KEY=your_gemini_key
GEMINI_MODEL=gemini-3.5-flash-lite
AKTA_API_KEY=your_optional_akta_key
```

Obtain Gemini access through [Google AI Studio](https://aistudio.google.com/). Choose a model available to your account and set GEMINI_MODEL accordingly. The app uses the Interactions API with JSON Schema output and store=false; account/model compatibility must be confirmed by a successful request. Billing and free-tier availability depend on the provider and account. Record actual tokens and check provider pricing before large runs. Keenable/Treg/Adaption perks are not assumed to fund Gemini inference.

The default gemini-3.5-flash-lite was confirmed with live requests on 28 November 2026. Gemini 3.8 requests timed out in this account during verification; those failed traces are retained. The adapter follows the [Interactions API documentation](https://aistudio.google.com/docs/interactions-overview). Model access and availability remain account-dependent.

For akta.pro, obtain an API key with News Signals entitlement from your account. A paid subscription alone does not confirm API access. The adapter follows the [official quickstart](https://docs.akta.pro/docs/news-signals/quick-start). Only explicit user-entered search queries are sent to akta.pro. Five results are requested per search. The application does not fetch result URLs; imported AI summaries retain their provenance and limitations.

Restart the server after changing keys. Settings shows whether keys are present, not whether provider authentication has succeeded. Never paste keys into a research question, uploaded file, or chat.

## Use it

1. Create a project with a research question or claim.
2. Upload TXT, Markdown, HTML, or reading-list JSON with a top-level `items` array. Transcripts are TXT. UTF-8 encoding is required.
3. Review parsing notices, then press Analyze sources. Gemini extracts findings, exact quote validation runs in code, and the app compares the resulting evidence and saves a brief.
4. Click a numbered citation or passage to inspect stored text at its location. Support labels and methodological limitations are separate.
5. Export Markdown/JSON reports or a redacted trace. Use Stop run to cancel local processing.

Limits: ten sources/project, 10 MB/file, 120,000 extracted characters/project. There is no PDF, OCR, audio transcription, DOI verification, autonomous browsing, or scientific truth certification. Malformed reading lists can recover complete items and expose remaining errors. Data stays under .data by default; live analysis sends source text to Gemini.

## Demo without keys

Click **Try a demo**. This creates two invented source files and prewritten demonstration assessments. Citation validation still checks their source spans. Every demo report identifies its synthetic mode, and no provider is called. This mode is never used as a silent fallback for a live request.

## Checks

```powershell
npm run test
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

Core tests include malformed inputs, quote validation, cross-source references, and pipeline orchestration with explicitly mocked provider transport. End-to-end tests exercise UI uploads, persistence, citation inspection, and downloads. They create local test projects. Mocked calls do not establish Gemini behavior or attack resistance.

For parser-only inspection of the four supplied resources, keep this app inside the provided Agentware folder and run `npm run evaluate:parsers`; or use `npm run evaluate:parsers -- "absolute/path/to/resource-folder"`. It reads only four selected files, never the answer keys. Output is separate from live evaluation. See [evaluation status](tests/trap-pack/RESULTS.md) and [parser observations](tests/trap-pack/PARSER-RESULTS.md).

For production-mode local execution, run `npm run build` and `npm start`. Bindings stay on loopback. Do not expose this single-user app publicly without authentication, project ownership enforcement, and a durable job architecture. No cloud deployment is configured.

## Implementation and limits

- `src/lib/ingestion.ts`: canonical text, chunking, integrity notices, partial JSON recovery.
- `src/lib/validation.ts`: structured contracts and citation-span checks, including reversible ASCII-whitespace matching.
- `src/lib/model.ts`: Gemini adapter, fixed endpoint, bounded transient retries.
- `src/lib/pipeline.ts`: extraction, quote repair, comparison, synthesis, cancellation.
- `src/lib/db.ts`: SQLite persistence, opaque original-file storage, redacted events.
- `src/lib/akta.ts`: optional explicit news discovery.
- `src/app/api/[...path]/route.ts`: local API, exports, source and run handling.
- `src/components/workspace.tsx`: research workspace and source inspector.

The extraction stage supplies all chunks within the budget but may miss relevant material. Later stages operate on extracted validated passages, rather than independently searching the entire corpus. Matching a quote checks provenance, not logical support. Final reference IDs are validated; semantic grounding still needs human review. Cancellation aborts local requests and follow-up work but cannot guarantee the provider stops already accepted processing. Monetary cost is not estimated; token totals are recorded.

Live jobs run inside the local server process. A server restart marks incomplete jobs failed. Storage is not encrypted by the application. Trace files may contain user source excerpts; review before sharing. The UI is responsive but supports one local workspace, not multiple authenticated users.

The planning session saw supplied answer keys, so the supplied-case runs are informed evaluations, not blind tests. Live outcomes and original failures are documented in tests/trap-pack/RESULTS.md and tests/live-evaluation/RESULTS.md; they do not establish general attack resistance. Keep actual failures and reruns with separate IDs. See [architecture](AGENT.md), [boundaries](SAFETY.md), and [demo script](docs/demo-script.md).

MIT for application code. Generated Trap Pack observation artifacts contain material attributed to **Agentware 2026 Trap Pack, Hackathon Raptors — CC BY 4.0**; see LICENSE. The supplied original pack and its answer keys are not bundled into application ingestion.
