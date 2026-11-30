# EvidenceLens agent architecture

Track: Research & Study. Provider: Gemini Interactions REST API, model configurable through GEMINI_MODEL (default gemini-3.5-flash-lite). Optional data provider: akta.pro News Signals API. Stack: Next.js/React/TypeScript, Zod, Cheerio, SQLite through Node's built-in node:sqlite. Development assisted by Codex.

## Trigger and actions

**Primary trigger: a file arrives in a watched folder.** When a project's watch folder is on, a polling loop (src/lib/watcher.ts, started once per server process from src/instrumentation.ts) checks `watch/<project-slug>-<id8>/` every 4 seconds. Nobody needs to be at the keyboard. For each file that has been unchanged for at least 2 seconds, the agent:

1. **Files or refuses it in code.** Ingestion, type, size, duplicate-hash, 10-source and 120,000-character limits are checked. Accepted files move to `processed/`; refused files move to `rejected/` with a `.reason.txt`. Files that arrive during a running analysis are deferred to the next pass.
2. **Starts one re-assessment per batch**, unless the agent is paused, the Gemini key is missing, or the per-project hourly cap (`EVIDENCELENS_AUTO_RUNS_PER_HOUR`, default 6) is reached. Every skip is logged with its reason.
3. **Runs the pipeline**: extraction with exact-quote validation and one bounded repair, assessment, and synthesis. The assessment stage receives the previous run's claims, IDs and labels. It may set `previousId` to keep claim identity; application code drops any `previousId` that does not exist in the baseline run (`previous_reference_dropped`).
4. **Diffs verdicts** (src/lib/diff.ts) against the latest earlier finished live run. Matching uses the validated `previousId` first, then content-word Jaccard similarity ≥ 0.6. Each earlier claim is matched at most once. The result is recorded as `verdict_diff`.
5. **Writes the research library** (src/lib/library.ts): `library/<project>/briefs/<time>-<run>.md`, `notes/<source>.md` and `reading-brief.md` with current verdicts and a change log. Paths come only from slugs and IDs and are checked to stay inside the library root, and writes are atomic (`library_written`).

**Deadlines (every run).** Each extraction call also returns every deadline or scheduled event the source states (not publication or historical dates), with an exact quote, the speaker, and the date as read. Code (src/lib/deadlines.ts) keeps only quotes that match the source, and accepts a date only if it is a real calendar date that agrees with any weekday named in the quote. It records the day and month written in the quote without guessing a year, and groups statements about the same item. A group is *single*, *agreed*, *unclear* (any statement without an accepted date), or *conflict* (different days or times, including year-less ones). Conflicts are never resolved. The library gets `deadlines.md`, and `deadlines.ics` contains single and agreed items only (src/lib/calendar.ts). Events: `deadline_rejected`, `deadline_date_flagged`, `deadlines_checked`.

**Agent research (opt-in per project).** After the first assessment, if any verdict is insufficient, mixed or partially supported, the agent may look for more evidence on its own (src/lib/research.ts):

1. A `research_plan` model call decides `search` or `enough` and proposes queries, each tied to a gap.
2. Each query names its tool: `search_papers` (OpenAlex works with abstracts, src/lib/openalex.ts; no key) or `search_news` (akta.pro; offered only when configured). It passes the code-enforced query policy (src/lib/research-policy.ts), then runs through the egress guard.
3. A `research_select` model call picks relevant results from summaries marked untrusted.
4. Code imports at most 2 results as secondary sources, within project limits.
5. The new sources are extracted with the same quotation checks, and the evidence is assessed again before synthesis.

Every step is a trace event: `research_decision`, `tool_call`, `tool_call_blocked`, `tool_result`, `tool_error`, `source_imported`, `limit_applied` and `research_pick_rejected`. The run stores a `research` summary.

**Secondary trigger: manual.** The user can still press Analyze sources. The run is identical apart from `trigger.kind = 'manual'`.

Agent-level decisions that do not belong to one run (file filed or refused, run started or skipped, pause or resume, scan failure) are written to the `agent_events` table and shown in the Autopilot panel. Each run trace starts with `run_started`, which records the trigger and the baseline run ID. Each attempt has a distinct run ID.

Stages live in src/lib/pipeline.ts. Extraction, bounded quote repair, assessment, and synthesis have separate prompts. Prompt version is recorded. Model responses use JSON Schema plus application-side Zod checks. Evidence IDs originate in application code. Quotation matching uses exact JavaScript string offsets against canonical text (UTF-16 code units). Line locations refer to canonical extracted text, not original HTML markup or JSON byte positions. Exact matches are preferred. An unambiguous ASCII-whitespace-only match may be mapped back to its original contiguous span; quotes displayed and exported always come from stored text. This matching method is recorded, never used to accept wording or numeric changes.

## Storage and recovery

SQLite holds projects, sources, runs, and events. Canonical source text, chunks, findings, and assessments are stored as JSON records. Original file bytes are saved under opaque source UUIDs in .data/originals, outside public/. Each source has a SHA-256 hash. Startup marks stale in-progress jobs failed; they are not silently resumed. Run jobs execute in the local Next.js Node process after the start response. This is not a distributed durable job queue and is unsuitable for serverless hosting as shipped.

The model has no tool-execution loop or action capabilities. Its structured findings and assessments are proposals checked by the application. Source text cannot alter permissions. Application code owns storage, download, and the explicitly initiated optional discovery action.

## Integrations

Egress: all outbound requests go through guardedFetch (src/lib/egress.ts). It checks host, protocol, size, secrets and canary attribution against the request's declared source data, and records each attempt in the egress ledger. See SAFETY.md.

OpenAlex: fixed https://api.openalex.org/works; the search query plus fixed filter (`has_abstract:true`), field selection and `per_page=5`. Abstracts are rebuilt from the inverted index. DOIs and full texts are never fetched. Paper sources are labelled abstract-only, and the assessment prompt (evidencelens-1.5) treats an abstract as the authors' own summary.

Gemini: fixed https://generativelanguage.googleapis.com/v1beta/interactions; key and Api-Revision 2026-05-20 in server headers, store=false, no arbitrary base URL. Provider schemas constrain structure and enums; full Zod length bounds remain enforced locally to avoid provider grammar-state limits. Up to two HTTP attempts on selected transient status codes, 90-second timeout per request, one quote repair per source. JSON/schema failures stop that source/stage. Raw non-thought response text and usage metadata are logged. No hidden reasoning is requested or saved.

akta.pro: fixed https://api.akta.pro/api/v1/news/, maximum five results requested. A query is either typed by the user, or written by the agent when research is enabled for the project. Agent queries pass the query policy, which forbids copying source text. Import uses cached server-side search results for the current project, expiring after ten minutes. An import saves a provider-summary snapshot with retrieval time, publisher, original URL, and secondary-source notice. Neither the source article nor its links are fetched. A claimed subscription alone does not establish API entitlement.

## Evidence semantics

Aggregate support labels and passage relationships are separate. Matching quotations establish provenance only. Methods/limitations are displayed independently of support labels; missing information stays unknown. Reading lists are metadata, not findings of papers the app has not inspected. Provider-generated news summaries remain secondary accounts. Model reasoning about support requires human review and is not deterministically verified.

## Observability

Run activity shows stage changes, provider calls, validation failures, source failures, responses, and status. Trace export contains source excerpts and model output with configured keys redacted. Token totals use provider-returned usage; monetary cost is not estimated. Parser checks and transport-mocked pipeline tests are not live provider evaluations. See tests/trap-pack/RESULTS.md for the current evaluation status.
