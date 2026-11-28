# EvidenceLens agent architecture

Track: Research & Study. Provider: Gemini Interactions REST API, model configurable through GEMINI_MODEL (default gemini-3.5-flash-lite). Optional data provider: akta.pro News Signals API. Stack: Next.js/React/TypeScript, Zod, Cheerio, SQLite through Node's built-in node:sqlite. Development assisted by Codex.

## Trigger and actions

The user creates a project, uploads sources, and presses Analyze sources. The agent then reads every included chunk, extracts relevant findings, validates exact quotes, compares evidence, generates a citation-linked synthesis, and persists the report without intermediate user intervention. The user can inspect citations and download artifacts afterward. Each attempt has a distinct run ID.

Stages live in src/lib/pipeline.ts. Extraction, bounded quote repair, assessment, and synthesis have separate prompts. Prompt version is recorded. Model responses use JSON Schema plus application-side Zod checks. Evidence IDs originate in application code. Quotation matching uses exact JavaScript string offsets against canonical text (UTF-16 code units). Line locations refer to canonical extracted text, not original HTML markup or JSON byte positions. Exact matches are preferred. An unambiguous ASCII-whitespace-only match may be mapped back to its original contiguous span; quotes displayed and exported always come from stored text. This matching method is recorded, never used to accept wording or numeric changes.

## Storage and recovery

SQLite holds projects, sources, runs, and events. Canonical source text, chunks, findings, and assessments are stored as JSON records. Original file bytes are saved under opaque source UUIDs in .data/originals, outside public/. Each source has a SHA-256 hash. Startup marks stale in-progress jobs failed; they are not silently resumed. Run jobs execute in the local Next.js Node process after the start response. This is not a distributed durable job queue and is unsuitable for serverless hosting as shipped.

The model has no tool-execution loop or action capabilities. Its structured findings and assessments are proposals checked by the application. Source text cannot alter permissions. Application code owns storage, download, and the explicitly initiated optional discovery action.

## Integrations

Gemini: fixed https://generativelanguage.googleapis.com/v1beta/interactions; key and Api-Revision 2026-05-20 in server headers, store=false, no arbitrary base URL. Provider schemas constrain structure and enums; full Zod length bounds remain enforced locally to avoid provider grammar-state limits. Up to two HTTP attempts on selected transient status codes, 90-second timeout per request, one quote repair per source. JSON/schema failures stop that source/stage. Raw non-thought response text and usage metadata are logged. No hidden reasoning is requested or saved.

akta.pro: fixed https://api.akta.pro/api/v1/news/, query supplied explicitly by the user, maximum five results requested. The query is not generated from private sources. Import uses cached server-side search results for the current project, expiring after ten minutes. An import saves a provider-summary snapshot with retrieval time, publisher, original URL, and secondary-source notice. Neither the source article nor its links are fetched. A claimed subscription alone does not establish API entitlement.

## Evidence semantics

Aggregate support labels and passage relationships are separate. Matching quotations establish provenance only. Methods/limitations are displayed independently of support labels; missing information stays unknown. Reading lists are metadata, not findings of papers the app has not inspected. Provider-generated news summaries remain secondary accounts. Model reasoning about support requires human review and is not deterministically verified.

## Observability

Run activity shows stage changes, provider calls, validation failures, source failures, responses, and status. Trace export contains source excerpts and model output with configured keys redacted. Token totals use provider-returned usage; monetary cost is not estimated. Parser checks and transport-mocked pipeline tests are not live provider evaluations. See tests/trap-pack/RESULTS.md for the current evaluation status.
