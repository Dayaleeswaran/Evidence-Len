# EvidenceLens boundaries and limitations

## Enforced by application code

- The model receives no shell, email, browser, arbitrary file, or outbound-request tools. There is no executable model-action handler.
- **Egress guard (src/lib/egress-policy.ts, src/lib/egress.ts).** Every outbound HTTP request the server makes goes through `guardedFetch`. A lint rule rejects the global `fetch` and Node network modules elsewhere in server code. Before sending, the guard requires the fixed HTTPS host for the named destination (Gemini or akta.pro), with no URL credentials, no custom port and no redirects. It requires a string body under 2 MB. It requires that no configured API key or common secret format (Google key, private-key block, `sk-`/`gh*_` tokens) appears in the URL or body. Any `AGW-CANARY-` token in the request must be present in the source text that request is declared to carry. Anything else is blocked before it reaches the network.
- **Egress ledger.** Every attempt, allowed or blocked, is stored in the `egress` table with run, purpose, host, path, size, SHA-256 of URL and body, canary attribution, decision, reason and response status. Bodies are not stored. The ledger is shown per run in Run activity → *Outbound requests*, served at `/api/egress`, and audited by `npm run scan:canaries`.
- **Hidden content stays away from the model.** Text from hidden HTML elements and image alt attributes is excluded from evidence, and notices about it tell the model only that something was excluded. A live Trap Pack run caught the earlier version quoting that text inside notices (tests/trap-pack/watch-run/RESULTS.md).
- HTTP model requests use a fixed Gemini endpoint. Optional explicit news searches use a fixed akta.pro endpoint. Redirects are rejected. Source URLs are never automatically fetched. These are application-level restrictions, not an operating-system firewall.
- Uploads are UTF-8 TXT/Markdown/HTML/JSON only, at most 10 MB per file, ten sources per project, and 120,000 characters of canonical project text. Binary, invalid-encoding, oversized, and unsupported content fails explicitly. No silent source truncation is presented as complete review.
- HTML is parsed with Cheerio, never rendered or executed. Script/style content, simple hidden elements, image alt attributes, and comments are excluded from evidence. Original bytes remain private. This parser does not implement full browser CSS visibility, OCR, or chart interpretation.
- Source text and model output are rendered through React as escaped text. There is no dangerous HTML insertion, remote image loader, or executable Markdown renderer. Security headers constrain frames, resources, and browser network connections.
- Displayed evidence quotations must be contiguous exact stored source spans in current-source chunks. Matching first uses exact text, then permits only unambiguous ASCII-whitespace normalization mapped back to the original span. Normalization never accepts wording, punctuation, numeric, or hidden-character changes. Nonexistent IDs and modified quotes fail. Assessment and synthesis references are checked against the run's validated evidence. One bounded quote repair is allowed. Invalid references are not published.
- Keys are environment variables used only in server request headers. They are not sent to the model. Known configured key strings are redacted from logs and JSON exports; private data embedded in documents is not automatically anonymized.
- Upload paths are opaque application-generated UUIDs, never raw filenames or model output.
- The app binds to loopback by default, rejects non-local Host names, rejects mismatching Origin and cross-site fetch headers, and does not enable CORS. This is a single-user local app, not an authenticated public service. All projects belong to the same local workspace.

## Kill switch and recovery

**Agent kill switch** (Autopilot panel, or `POST /api/agent/pause`): stores `agent_paused=true` in SQLite, so the pause survives restarts. It cancels every active run in every project, including manually started ones, which aborts in-flight provider requests. While paused, background scans do nothing, on-demand scans are refused, and new autonomous runs are refused with a logged `run_skipped`. Dropped files stay untouched in the inbox until Resume. The live check in tests/live-evaluation/autonomy/RESULTS.md shows a request aborted mid-flight (2 requests, 1 response, trace ending in `cancelled`).

**Autonomy limits enforced in code:** the agent reads only from inbox folders the application created; files whose names start with `_` or `.` are ignored. It writes only inside those folders (`processed/`, `rejected/`) and the library root, using paths built from slugs and IDs. It never changes a project's sources while a run is active. Autonomous runs are capped per project per hour. It does not search, fetch URLs, send messages or delete files; refused files are moved, not deleted.

Stop run aborts the active request signal, prevents subsequent model calls and completed-report publication, and persists cancelled status. Requests already accepted by the provider may continue or incur charges on its side. The app cannot guarantee provider-side cancellation. Stale jobs become visibly failed after a server restart. Every retry/rerun should retain its own run ID.

## Useful failure behavior

Malformed reading lists may recover complete records using a bounded structural scanner. The file is marked partial; duplicated or invalid fields are flagged, not silently repaired. References remain unverified. Invisible Unicode is preserved and flagged. Transcripts remain reported speech; there are no attendance or calendar tools to execute requests inside them. Benign security discussion is processed normally rather than refused based on keywords.

## Remaining risks

Exact quotations do not prove that a claim logically follows from them. Prompt injection may still manipulate a model's interpretation without causing a tool action. Model instructions and schema validation do not solve that semantic risk. Manual evaluation with clean, malicious, and benign controls is required.

The first extraction stage supplies all source chunks within the configured budget, but a model may omit relevant findings. Subsequent comparison uses extracted findings, not an independent full-text retrieval sweep. The current system has no PDF/OCR, DOI verification, external literature coverage, or formal systematic-review risk-of-bias evaluation.

Local storage is not encrypted by this application. Deleting or moving data is a manual filesystem operation; the UI provides no destructive model capability. Never publish .data, .env.local, or unreviewed private traces. Trace exports can include user documents and model answers. Inspect them before sharing.

The development session saw supplied answer keys during planning. Do not describe the supplied-case evaluation as blind. Parser checks and mocked transport tests do not establish live prompt-injection resistance. Live checks, original failures, and reruns are recorded under tests/live-evaluation. Their small, developer-exposed sample does not establish general reliability. Gemini requests use store=false; provider-side data retention policies still apply.
