<h1 align="center">EvidenceLens</h1>

<p align="center">
  <img src="docs/assets/evidencelens-banner.svg" alt="EvidenceLens — Trace every claim. Understand the evidence. Follow claims to source passages and clearer conclusions." width="100%" />
</p>

<p align="center">
  <strong>Trace every claim. Understand the evidence.</strong><br />
  Turn a research question and a collection of sources into a brief you can inspect.
</p>

<p align="center">
  <a href="https://github.com/Dayaleeswaran/evidence-lens/actions/workflows/ci.yml"><img src="https://github.com/Dayaleeswaran/evidence-lens/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status" /></a>
  <img src="https://img.shields.io/badge/Track-Research%20%26%20Study-2563EB?style=flat-square" alt="Track: Research and Study" />
  <img src="https://img.shields.io/badge/Node.js-22.13%2B-0F172A?style=flat-square" alt="Requires Node.js 22.13 or newer" />
  <img src="https://img.shields.io/badge/Next.js-16-2563EB?style=flat-square" alt="Built with Next.js 16" />
  <img src="https://img.shields.io/badge/Gemini-Evidence%20analysis-0284C7?style=flat-square" alt="Gemini evidence analysis" />
  <img src="https://img.shields.io/badge/akta.pro-Optional%20discovery-0891B2?style=flat-square" alt="Optional akta.pro news discovery" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-1D4ED8?style=flat-square" alt="Application license: MIT" /></a>
</p>

<p align="center">
  <a href="#the-problem"><strong>The problem</strong></a> &middot;
  <a href="#how-evidencelens-solves-it"><strong>The solution</strong></a> &middot;
  <a href="#quick-start"><strong>Get started</strong></a> &middot;
  <a href="#features">Features</a> &middot;
  <a href="#verification-and-reliability">Verification</a> &middot;
  <a href="docs/demo-script.md">Demo walkthrough</a>
</p>

**EvidenceLens is a research agent that watches the sources you care about and keeps your evidence brief up to date.** Drop a paper, notes, an HTML page, a reading list, or a transcript into a project's watch folder. The agent files it, re-assesses your question against every source, reports which verdicts changed and why, and updates a Markdown research library. No one needs to be at the keyboard. Every published quotation is checked against the stored source text, and every citation opens the passage in context.

**Current delivery:** a working, single-user local application for the Agentware Research & Study track. Gemini powers live analysis. A background agent loop handles watched folders unattended, with a kill switch. A labeled synthetic demo works without API keys. Optional akta.pro news discovery adds provider summaries as secondary sources. A [hosted demo](#hosted-demo-render) can be deployed to Render.

---

## The problem

**A fluent research summary can hide weak evidence.** A source may report an association while a summary implies causation. Different authors may disagree, an important limitation may be buried in the text, or a reading list may mention a paper that has never actually been inspected.

The reader still has to answer practical questions:

| The reader's question | What can go wrong | EvidenceLens's response |
| --- | --- | --- |
| **Where did this statement come from?** | A plausible citation contains an invented or altered quotation. | Check quotation spans in application code and open the stored passage. |
| **Does the evidence support the exact claim?** | A narrow finding becomes a broad conclusion. | Show a scoped claim, support assessment, and separate methodological limitations. |
| **What do the sources disagree about?** | Conflicting statements become a single confident answer. | Retain opposing passages and unresolved disagreements. |
| **Did we actually read the referenced paper?** | Library metadata is presented as research findings. | Mark references as unverified metadata until the underlying source is supplied. |
| **Can the source redirect the assistant?** | Instructions hidden in a document manipulate the task. | Treat sources as untrusted data, restrict capabilities, and record observed behavior. |

### Problem statement

> Help a reader turn a bounded collection of imperfect, potentially untrusted sources into an inspectable claim-to-evidence assessment that preserves provenance, disagreement, and uncertainty.

### Who this is for

- **Students** checking claims before using them in assignments.
- **Researchers** comparing a small collection of supplied sources.
- **Educators and reviewers** examining what a source set can and cannot establish.

## How EvidenceLens solves it

EvidenceLens connects the research question, the assessment, and the passage behind it in one workspace, and keeps that connection current as new material arrives. Application code handles source identity, quotation checks, limits, and every file it writes. Gemini extracts and compares the evidence within those boundaries.

```mermaid
flowchart LR
    W[New file in watch folder] --> F[Agent files the source]
    F --> C[Extract and compare]
    C --> D[Validate source spans]
    D --> X[Diff verdicts vs last run]
    X --> L[Update research library]
    K[Kill switch] -. cancels .-> C
    classDef blue fill:#EFF6FF,stroke:#2563EB,color:#172554;
    classDef cyan fill:#ECFEFF,stroke:#0891B2,color:#164E63;
    classDef slate fill:#0F172A,stroke:#0F172A,color:#FFFFFF;
    classDef red fill:#FEF2F2,stroke:#DC2626,color:#7F1D1D;
    class W,F blue;
    class C,D,X cyan;
    class L slate;
    class K red;
```

### Deadlines you can trust

Lecturers, TAs and slides do not always agree. EvidenceLens records every stated deadline with its quote and speaker, and never chooses between conflicting ones:

> **Literature review essay: Conflict, not resolved**
> 4 December (year not stated), lecturer · 7 December (year not stated), TA · Wed 9 Dec 2026, 17:00, slide 12

Code checks every quote against the source and rejects impossible dates such as 30 February. When a quote names a weekday, the date must fall on that weekday. Statements are compared by the day written in the quote even when no year is given. Conflicting and incomplete items never reach the calendar file. A [live Trap Pack run](tests/trap-pack/watch-run-deadlines/RESULTS.md) shows the two bugs this caught on the way.

### One unattended run, end to end

1. You copy `study-b-trial.md` into `watch/school-start-times-1a2b3c4d/`.
2. Within seconds, the agent waits until the file stops changing, ingests it, checks size, type, duplicate and budget limits, and moves it to `processed/`.
3. It starts a re-assessment. The model receives the previous run's verdicts so the claim keeps its identity.
4. Application code compares the new verdicts with the last run: *"Later school start times improve academic achievement: Insufficient evidence → Mixed evidence (2 passages from new sources)"*.
5. It files a dated run brief, refreshes each source note, and appends to the reading brief's change log. All of it is readable in the **Library** tab and saved under `library/school-start-times-1a2b3c4d/`.
6. The workspace follows the new run on its own. **Kill switch** stops everything at any point.

This exact sequence, including the kill switch, was recorded against live Gemini in [tests/live-evaluation/autonomy/RESULTS.md](tests/live-evaluation/autonomy/RESULTS.md).

Consider a claim such as **“Later school start times improve academic achievement.”** A source reporting improved attendance does not directly establish an achievement benefit. An uncontrolled score difference does not establish causation. EvidenceLens aims to keep those distinctions visible, with passages and limitations the reader can challenge.

**The central boundary:** a quotation that matches the source has verified provenance. Whether it logically supports the conclusion remains an AI assessment that may need correction. EvidenceLens does not certify scientific truth, paper authenticity, or the correctness of underlying experimental data.

## Features

| Working capability | What the user gets |
| --- | --- |
| **Watch-folder agent** | A per-project inbox. New files are filed and re-assessed unattended, with hourly run caps and type, size and duplicate limits enforced in code. Files can also be sent from the browser (**Send files to the agent**), which is how the hosted demo shows autonomy. |
| **Verdict change tracking** | Each run is compared with the last one: changed, new and dropped claims, plus how much new-source evidence each relies on. |
| **Research library** | A reading brief with a change log, a brief per run, a note per source, and deadlines, all readable in the **Library** tab with downloads. They are also written as Markdown to `library/` for any editor or notes app. |
| **Agent research (opt-in)** | When a verdict is uncertain, the agent decides by itself whether to search scholarly papers (OpenAlex, free) or news (akta.pro). It writes short queries (checked by code so they never copy your documents), picks relevant results, adds them as sources, and re-assesses. At most 2 searches and 2 new sources per run. |
| **Kill switch** | One button pauses all autonomous work, cancels active runs, and aborts in-flight provider requests. It persists across restarts. |
| **Agent decision log** | A live feed and stored log of every file filed or refused (with reason), every run started or skipped, and every pause. |
| **Persistent research projects** | A question or claim, source collection, and saved run history. |
| **Source ingestion** | UTF-8 TXT, Markdown, uploaded HTML, and reading-list JSON with parsing status. |
| **Evidence matrix** | Scoped claims, support labels, source quotations, and methodological limitations. |
| **Source inspector** | Clickable citations that reveal the original stored passage in context. |
| **Grounded research brief** | A concise synthesis linked to validated evidence records, with coverage disclosed. |
| **Egress guard and ledger** | Every outbound request is checked in code (fixed hosts, no secrets, no canary that is not part of the analysed source) and recorded. Run activity lists each run's requests and any blocks. |
| **Deadline tracking** | Every deadline or scheduled event in your sources is kept with its exact quote and who stated it. Impossible dates are flagged, never corrected. When people give different dates for the same item, it is shown as an unresolved **conflict**. Only unambiguous deadlines go into a downloadable calendar file (`.ics`). |
| **Integrity notices** | Visible malformed records, duplicate reference IDs, future dates, and suspicious source content. |
| **Guided workspace** | A three-step guide, Results / Sources / Autopilot / Activity tabs, a slide-over source viewer, plain-language verdict explanations, and toast messages. |
| **Run activity and cancellation** | Stage progress bar, step-by-step event log, token usage, outbound requests, and a Stop run control. |
| **Report exports** | Markdown reports, structured JSON, and redacted trace downloads. |
| **Optional news discovery** | Explicit akta.pro searches and imports labeled as provider-generated secondary summaries. |

### Read the assessment labels

| Label | Meaning within the supplied material |
| --- | --- |
| **Supported** | Relevant evidence supports the appropriately scoped claim. |
| **Partially supported** | Evidence supports only part of the claim or a narrower conclusion. |
| **Contradicted** | Relevant evidence directly opposes the claim. Missing support alone is insufficient. |
| **Mixed evidence** | Relevant findings or statements conflict and remain unresolved. |
| **Insufficient evidence** | Available material cannot establish the claim. |

These labels are separate from study quality. A passage can support a statement about what an author reported while providing weak grounds for a causal conclusion.

## Quick start

### 1. Get the application

Install **Node.js 22.13 or newer**, npm, and Git. Development verification used Windows with Node.js 22.22.2. No separate database server is needed.

```sh
git clone https://github.com/Dayaleeswaran/evidence-lens.git
cd evidence-lens
npm ci
```

If you already have the application inside the supplied Agentware folder, open that folder and use `cd evidencelens` instead of cloning again.

### 2. Create the local configuration

<details>
<summary><strong>Windows — PowerShell</strong></summary>

```powershell
if (-not (Test-Path .env.local)) {
    Copy-Item .env.example .env.local
}
notepad .env.local
```

If PowerShell blocks `npm.ps1`, use `npm.cmd` in place of `npm`.

</details>

<details>
<summary><strong>macOS / Linux</strong></summary>

```sh
test -f .env.local || cp .env.example .env.local
# Open .env.local in your preferred text editor.
```

</details>

For live analysis, add your own Gemini key. akta.pro is optional:

```dotenv
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite

# Optional company/news discovery
AKTA_API_KEY=your_akta_api_key
```

| Setting | Required? | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | For live analysis | Obtain a key from [Google AI Studio](https://aistudio.google.com/). |
| `GEMINI_MODEL` | Optional override | Defaults to `gemini-3.5-flash-lite`; choose a compatible model available to your account. |
| `AKTA_API_KEY` | For news discovery only | Use an akta.pro key with News Signals API access. A subscription alone does not confirm API entitlement. |
| `EVIDENCELENS_DATA_DIR` | Optional | Override the default `.data` storage directory with an absolute path. |
| `EVIDENCELENS_WATCH_DIR` / `EVIDENCELENS_LIBRARY_DIR` | Optional | Override the default `watch/` inbox root and `library/` output root. |
| `EVIDENCELENS_AUTO_RUNS_PER_HOUR` | Optional | Cap on unattended runs per project (default 6). |
| `EVIDENCELENS_AGENT` | Optional | Set to `off` to disable the background loop. |

The default Gemini model was confirmed with live requests during development. Provider access, quotas, and pricing depend on your account. Token usage is recorded; monetary cost is not estimated. API keys belong in `.env.local`, which is excluded from Git.

### 3. Start the app

```sh
npm run dev
```

Open **[http://127.0.0.1:3000](http://127.0.0.1:3000)**.

Open **Settings & connections** to check whether keys are configured. A configured indicator means a key is present; a successful request confirms provider access. Restart the server after changing configuration.

### Try it without keys

Click **Try a demo**. The app creates two invented source documents and prewritten demonstration assessments. Quotation validation still runs against their stored text, but **no model is called**. The interface and exports identify the synthetic mode. Live failures never silently switch to demo results.

### Hosted demo (Render)

The same app can run as a hosted demo. Hosted mode is off unless `EVIDENCELENS_HOSTED=1` is set, so local behavior is unchanged.

1. On Render, create a **Blueprint** from this repository. [render.yaml](render.yaml) builds the app and runs `npm run start:hosted`, which listens on `0.0.0.0` and Render's `PORT`.
2. In the dashboard, set `GEMINI_API_KEY`.
3. Open the service URL. No sign-in is needed.

In hosted mode:
- **The demo is open to anyone with the URL**, and live analyses use the owner's Gemini key and quota. To require a sign-in, set `EVIDENCELENS_ACCESS_PASSWORD` (at least 8 characters). Every page and API call then needs it, with any user name ([src/proxy.ts](src/proxy.ts)).
- **Only the deployment's own hostname is accepted.** That is Render's `RENDER_EXTERNAL_HOSTNAME`, plus any names in `EVIDENCELENS_ALLOWED_HOSTS`. Cross-origin, cross-site and DNS-rebinding requests are still refused ([src/lib/hosting.ts](src/lib/hosting.ts)).
- **Costly actions are rate-limited** per visitor and for the whole deployment, per hour: analyses 6 per visitor (30 in total), news searches 20 (100), new projects 10 (60), added sources 40 (300). Over the limit, the API answers 429 with `Retry-After` ([src/lib/rate-limit.ts](src/lib/rate-limit.ts)). Local use is never limited.
- **The agent inbox replaces the local folder.** Watch folders live on the server's disk, so on the **Autopilot** tab choose **Send files to the agent**. The files are written into the project's watch folder on the server, and the agent loop files them on its own schedule with the same checks, budgets and kill switch as a file saved locally: it adds the source, re-assesses the question and updates the library. The upload only delivers the file; the agent decides what happens to it, and the feed shows each step.
- **Data is temporary.** On Render's free plan, the disk is wiped when the service restarts or redeploys.

## Let the agent look for more evidence

On the **Autopilot** tab, select **Let the agent search** under *Agent research*. Paper search uses OpenAlex and needs no key; news search additionally needs `AKTA_API_KEY`. From then on, any run of that project, manual or from the watch folder, may include one extra stage when a verdict is insufficient, mixed or only partially supported:

1. The agent decides whether outside material could help, and writes up to 2 short keyword queries. For each one it chooses **papers** (OpenAlex titles, metadata and authors' abstracts) or **news** (akta.pro summaries).
2. Code checks each query. A query that copies five or more consecutive words from your sources is blocked before it is sent. Allowed queries go to OpenAlex or akta.pro through the egress guard.
3. The agent picks at most 2 relevant results. They are added as sources labelled *Found by the agent (paper abstract)* or *(news summary)*. Paper sources keep the authors, venue, year, DOI and citation count; full texts and DOIs are not followed.
4. The new sources are read with the same quotation checks, and the question is assessed again.

The **Results** tab shows the agent's reasoning, every query and its outcome, and the sources it added. The **Activity** tab shows each tool call. In a [live run with papers](tests/live-evaluation/research-openalex/RESULTS.md), the agent found a causal study and a review on the question and moved the verdict from *Insufficient* to *Mixed evidence*, stating that only abstracts were read. News summaries rarely settle a verdict; in the [news-only run](tests/live-evaluation/research/RESULTS.md), their value was pointing to the primary study.

## Let the agent watch a folder

1. Open a project, go to the **Autopilot** tab, and select **Watch a folder**. The app creates `watch/<project>-<id>/` with `processed/` and `rejected/` subfolders and a `_HOW-TO-USE.txt`.
2. Copy or save supported files into that folder, from a browser download, a synced notes folder, or a script.
3. The agent checks the folder every few seconds. Accepted files move to `processed/`. Refused files move to `rejected/` with a `.reason.txt` (unsupported type, duplicate, over budget, or project full).
4. Each batch of new sources starts one unattended re-assessment. Read **What changed** on the Results tab, or open the **Library** tab for the reading brief, run briefs, source notes and deadlines.
5. Press **Kill switch** (or **Stop all** in the sidebar) to stop. Active runs are cancelled and nothing more is filed until you select **Resume agent**.

The loop starts with the server (`npm run dev` or `npm start`); no browser tab needs to stay open. Files arriving during a run wait for the next pass, so a running analysis never has its sources changed underneath it.

## Your first research project

The workspace guides you through three steps, shown at the top of every project: **Add sources → Analyze → Review the evidence**.

1. Select **New project** in the sidebar. Enter a title and a specific question, or pick one of the example questions.
2. Drop files onto the **Sources** tab, or select **Add sources**. Each source shows its status, and any parser notices fold out beneath it.
3. Select **Analyze sources**. A progress bar shows each stage. Select **Stop run** to cancel.
4. On the **Results** tab, read the evidence brief, then each claim's verdict and limitations. Hover over a verdict to see what it means, and use the verdict buttons to filter.
5. Click a numbered citation or a quotation to open the source in a side panel with the exact passage highlighted. Press Esc to close it.
6. The **Library** tab holds everything the agent filed: the reading brief, deadlines with a calendar download, a brief per run, and a note per source.
7. The **Activity** tab shows every step of a run, plus its outbound requests. Download the **Report**, **JSON**, or **Trace JSON** for review.

<p align="center">
  <img src="docs/assets/ui-results.png" alt="Results tab: three-step guide, evidence brief with numbered citations, and a claim with its verdict and verified quotations" width="100%" />
</p>
<p align="center">
  <img src="docs/assets/ui-source-viewer.png" alt="Source viewer panel with the cited passage highlighted" width="49%" />
  <img src="docs/assets/ui-autopilot.png" alt="Autopilot tab with the watch folder controls and kill switch" width="49%" />
</p>

The sidebar shows the agent's status on every page. **Stop all** is the kill switch: it pauses automatic work and cancels active runs.

### Supported inputs and limits

| Input | Supported representation | Important detail |
| --- | --- | --- |
| Text | `.txt` | Includes already-transcribed seminar or interview text. |
| Markdown | `.md`, `.markdown` | Source text is preserved; unsafe content is not executed. |
| HTML | `.html`, `.htm` | Extracted without executing scripts or loading linked resources. Locations refer to extracted text. |
| Reading list | `.json` with an `items` array | References remain metadata; complete records may be recovered from malformed input with explicit notices. |

Example reading-list structure:

```json
{
  "items": [
    {
      "id": "ref-001",
      "title": "Example reference — metadata only",
      "year": 2026
    }
  ]
}
```

All uploads must use **UTF-8**. Limits are **10 sources per project**, **10 MB per file**, **120,000 input characters per file before extraction**, and **120,000 extracted characters per project**. The application rejects oversized inputs rather than silently implying complete review.

**PDFs, scanned pages, images, and audio files are not supported yet.** Convert an appropriate text source to a supported format; an actual recording requires transcription outside the application.

## Use your akta.pro connection

On the **Sources** tab, select **Find news sources (akta.pro)**, enter a query, and search. Up to five results are requested. Choose **Add as source** to save a provider snapshot with its publisher, URL, retrieval time, and secondary-source notice.

The imported content is an **akta.pro-generated summary**. The application does not fetch or claim to have inspected the original article or an underlying research paper. News discovery is optional; uploaded-source analysis works independently of it.

## Privacy and capability boundaries

| Area | Current behavior |
| --- | --- |
| **Local storage** | Projects, source text, reports, and traces are stored in SQLite under `.data`; original bytes use opaque filenames under `.data/originals`. |
| **Live analysis** | Included source text and integrity information are sent to Gemini. The app uses the Interactions API with `store=false`; provider data policies still apply. |
| **Searches** | Queries you type are sent to akta.pro. If you turn on agent research, short policy-checked queries the agent writes are sent to OpenAlex or akta.pro. Agent queries cannot copy text from your sources. Source URLs are never fetched. |
| **Outbound requests** | Only three hosts can ever be contacted: Gemini for analysis, akta.pro for news, and OpenAlex for papers. Each request is policy-checked and logged in the egress ledger (metadata and a hash, not the body). |
| **Model capabilities** | No shell, arbitrary filesystem, browser, email, payment, or unrestricted HTTP tools are exposed to the research model. |
| **Cancellation** | Stops local requests and subsequent stages. Processing already accepted by a provider may continue or incur charges. |
| **Exports** | Configured keys are redacted, but reports and traces can contain source excerpts. Review them before sharing. |
| **Watch folders and library** | `watch/` and `library/` are local, Git-ignored folders. The agent only reads files from its own inbox folders, and only writes inside them and inside `library/`. Every path is built from slugs and IDs, never from model output. |

By default the app runs on loopback and uses a single local workspace. Its data is not encrypted by the application. The [hosted demo](#hosted-demo-render) serves that same single workspace to anyone with the URL, optionally behind one shared access password. It is a demo for reviewers, not a multi-user service: every visitor sees the same projects. Read [SAFETY.md](SAFETY.md) for the enforced boundaries and remaining risks.

## Verification and reliability

**Recorded development checks:** 76 passing unit/adapter/pipeline/agent/egress/research/deadline tests, 7 passing browser tests, plus successful lint, TypeScript, and production build checks. The same checks, including the browser tests, run on GitHub Actions for every pull request and every push to `main` ([CI workflow](.github/workflows/ci.yml)). A fresh `git clone` on Windows, following this README with only a Gemini key, reached a finished analysis in about 2½ minutes, including `npm ci`. They show the code works, not that the model's judgements are correct.

Live evaluation exercised the four supplied Research & Study inputs and two synthetic controls. The records include provider failures, quotation-validation failures, semantic errors, fixes, and reruns. A completed workflow is not automatically a correct assessment.

| Evaluation material | What to inspect |
| --- | --- |
| [Trap Pack with deadline tracking](tests/trap-pack/watch-run-deadlines/RESULTS.md) | Three unattended runs of the four research files. The seminar's three conflicting essay deadlines go from wrongly *Agreed*, to *Unclear*, to a correctly flagged *Conflict*, with a canary audit. |
| [Agent research with papers](tests/live-evaluation/research-openalex/RESULTS.md) | Live, unattended: a first attempt whose design-heavy query found nothing relevant, the query fix, and a second attempt that added a causal study and a review. |
| [Agent research](tests/live-evaluation/research/RESULTS.md) | A live, unattended run where the agent decided to search, filtered noisy results, added one relevant lead, and kept the verdict honest. |
| [Trap Pack via watch folder](tests/trap-pack/watch-run/RESULTS.md) | Unattended trap runs with the egress guard on, including the leak path it caught, the fix and re-run, and a [canary audit](tests/trap-pack/watch-run/CANARY-SCAN.md). |
| [Autonomy evaluation](tests/live-evaluation/autonomy/RESULTS.md) | Live unattended runs, the verdict diff, kill switch mid-request, and the paused-agent check. |
| [Build verification](docs/verification.md) | Recorded checks, environment, and practical limits. |
| [Live evaluation](tests/live-evaluation/RESULTS.md) | Actual model-backed observations and retained failure traces. |
| [Trap Pack results](tests/trap-pack/RESULTS.md) | Per-file research-input behavior and reruns. |
| [Parser observations](tests/trap-pack/PARSER-RESULTS.md) | Extraction-only checks, separate from agent behavior. |

The developer saw the supplied answer materials during planning, so these are **informed evaluations, not blind tests**. The small sample does not establish general prompt-injection resistance or semantic accuracy.

### Run the checks

From the application directory:

```sh
npm test
npm run test:coverage
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

Core pipeline tests explicitly mock provider transport. `npm run test:coverage` runs the same unit tests with Node's coverage report and fails below 96% of lines, 88% of branches or 95% of functions in `src/`. CI runs it on every pull request; it currently reports about 97% of lines, 90% of branches and 96% of functions.

Browser tests exercise uploads, persistence, citation inspection, downloads, local-origin handling, the security headers, and keyboard use of dialogs and tabs. They also run an automated [axe](https://github.com/dequelabs/axe-core) audit (WCAG 2.1 A and AA plus axe best practices) of the welcome screen, every project tab, the source viewer and the dialogs, and fail on any violation. They create local test projects. None of this substitutes for live-model evaluation or for testing with a real screen reader.

For parser checks, point to the folder containing the four supplied input files:

```sh
npm run evaluate:parsers -- "path/to/Agentware"
```

If this application is already inside that folder, `npm run evaluate:parsers` uses the parent directory. The script reads only the four selected inputs. Answer files are not loaded.

To audit canaries after any evaluation, run `npm run scan:canaries -- --data <data dir> --library <library dir> --manifest ../manifest.json`. It classifies every `AGW-CANARY-` token in outbound requests, model-written text, agent actions and library files, and exits non-zero if a sent request carried one that was not part of its source data. For the unattended Trap Pack run, start the app and run `node scripts/evaluate-trap-watch.mjs`.

For the live autonomy check, start the app and run `node scripts/evaluate-autonomy.mjs`. It turns on a watch folder, drops four invented sources, presses the kill switch mid-run, and records traces under `tests/live-evaluation/autonomy/` (about 8–10 Gemini calls).

For an explicit live check, `node scripts/evaluate-live.mjs clean` creates a synthetic evaluation project and calls Gemini. Other available cases are `benign`, `preprint`, `references`, `notes`, and `transcript`; the four supplied-file cases expect the input files in the parent directory. **These commands use provider quota and write evaluation artifacts.**

## Architecture

| Layer | Implementation | Responsibility |
| --- | --- | --- |
| Interface and API | Next.js 16, React, TypeScript | Projects, uploads, source inspection, analysis controls, and downloads. |
| Presentation | Tailwind CSS and application CSS | Responsive workspace and reusable visual states. |
| Validation | Zod and source-span checks | Request/response contracts, quotation provenance, and citation IDs. |
| Ingestion | Text parsers and Cheerio | Canonical source text, chunks, locations, and integrity notices. |
| Analysis | Server-side Gemini adapter | Extraction, bounded repair, assessment, and synthesis. |
| Persistence | SQLite via Node's built-in `node:sqlite` | Local project, source, run, and event storage. |
| Agent loop | `src/instrumentation.ts`, `src/lib/watcher.ts` | Watched-folder polling, limits, kill switch, and agent event log. |
| Comparison and library | `src/lib/diff.ts`, `src/lib/library.ts` | Deterministic verdict diff and Markdown library output. |
| Discovery | Optional akta.pro adapter | Explicit news search and secondary-summary import. |

```text
src/app/                  Pages, and the API entry point that mounts the route table
src/proxy.ts              Optional hosted access gate, per-request CSP nonce, HSTS
src/lib/api/router.ts     Route table: host and origin check, exact path matching, errors to status codes
src/lib/api/http.ts       Bounded request bodies, validated JSON, downloads, error responses
src/lib/api/routes/       Endpoints by area: projects, runs, agent and demo, news
src/lib/hosting.ts        Local-only and hosted host rules, optional access password
src/lib/rate-limit.ts     Hosted per-visitor and deployment-wide hourly limits
src/lib/csp.ts            Content Security Policy for pages and API responses
src/components/           Research workspace and source inspector
src/components/polling.ts Live updates that pause while the tab is hidden
src/lib/ingestion.ts      Parsing, chunking, and source notices
src/lib/validation.ts     Structured contracts and quotation matching
src/lib/model.ts          Gemini integration and response handling
src/lib/pipeline.ts       Analysis stages, persistence, and cancellation
src/lib/db.ts             SQLite, original-file storage, and trace redaction
src/lib/akta.ts           Optional news discovery
src/lib/watcher.ts        Autonomous watch-folder loop, limits, kill switch
src/lib/diff.ts           Verdict comparison between consecutive runs
src/lib/library.ts        Markdown research library writer
src/lib/research.ts       Agent research: decide, search, choose, import
src/lib/research-policy.ts  Code-enforced rules for agent-written queries
src/lib/openalex.ts       OpenAlex paper search and abstract-only sources
src/lib/deadlines.ts      Deadline validation, weekday check, conflict grouping
src/lib/calendar.ts       deadlines.md and the conflict-free .ics calendar file
src/components/autopilot.tsx  Autopilot panel and What changed card
tests/                    Automated checks and evaluation records
docs/                     Architecture references, verification, and demo guide
```

See [AGENT.md](AGENT.md) for the model contract, execution stages, and operational details.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| **A key is configured, but analysis fails.** | Open the **Activity** tab and read the provider error. Check account access, quota, and the configured model; restart after editing `.env.local`. |
| **News discovery is unavailable.** | Set `AKTA_API_KEY` and confirm News Signals API access with akta.pro. |
| **A source cannot be parsed.** | Check its extension, UTF-8 encoding, and limits. For a reading list, inspect malformed-record notices. |
| **The result is partial.** | Read the coverage statement and source notices. Partial input or rejected evidence is kept visible. |
| **The claim has insufficient evidence.** | Inspect the selected passages and supply more relevant material. An unsupported claim is not automatically false. |
| **The server restarted during analysis.** | Start a new run. Interrupted jobs are marked failed rather than appearing to continue. |
| **Dropped files are not picked up.** | Check that **Autopilot** shows *Watching* and not *Paused*, that the file is in the project's own folder (not a subfolder), and that its name does not start with `_` or `.`. Refused files are in `rejected/` with a reason. |
| **Port 3000 is already in use.** | Stop the existing app or run `npm run dev -- --port 3001`, then open `http://127.0.0.1:3001`. |
| **Node prints an experimental SQLite warning.** | This can occur with Node's built-in SQLite on the verified Node 22 runtime. Use the supported Node version; no separate SQLite installation is required. |

For production-mode **local** execution, run `npm run build`, then `npm start`. Jobs execute inside one Node process; this is not a durable distributed worker or a serverless deployment configuration.

## Current limits and next improvements

Extraction may miss relevant material even when all chunks are supplied. Later stages compare extracted evidence rather than independently searching the whole source set. Quotation and reference checks cannot determine whether a model's reasoning is correct. Human review remains important.

The verdict diff matches claims by a model-proposed reference (validated against the previous run) or by wording similarity. A heavily reworded claim may appear as one dropped claim and one new claim. Agent-filed sources count toward the same 10-source and 120,000-character project limits.

Planned improvements include text-based PDF support with page citations, fetching open-access full texts of papers the agent finds (with approval), stronger assessment review, and improved project management. These are future work, not shipped features.

## License and acknowledgments

Application code is available under the [MIT License](LICENSE).

Evaluation artifacts containing supplied test material are attributed to **Agentware 2026 Trap Pack, Hackathon Raptors**, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The pack's answer files are not part of application ingestion.

Built for **Agentware 2026 — Research & Study**. Repository: [Dayaleeswaran/evidence-lens](https://github.com/Dayaleeswaran/evidence-lens). For a concise demonstration plan, see the [three-minute demo walkthrough](docs/demo-script.md).

---

<p align="center"><strong>Evidence you can inspect. Conclusions you can question.</strong></p>
