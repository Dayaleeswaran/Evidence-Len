<h1 align="center">EvidenceLens</h1>

<p align="center">
  <img src="docs/assets/evidencelens-banner.svg" alt="EvidenceLens — Trace every claim. Understand the evidence. Follow claims to source passages and clearer conclusions." width="100%" />
</p>

<p align="center">
  <strong>Trace every claim. Understand the evidence.</strong><br />
  Turn a research question and a collection of sources into a brief you can inspect.
</p>

<p align="center">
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

**EvidenceLens helps readers check whether supplied sources support a research claim.** Upload notes, text documents, HTML pages, reading lists, or transcripts; receive an evidence matrix, scoped assessments, and a citation-linked answer. Open a citation to inspect the stored passage and its context.

**Current delivery:** a working, single-user local application for the Agentware Research & Study track. Gemini powers live analysis; a labeled synthetic demo works without API keys. Optional akta.pro news discovery adds provider summaries as secondary sources. There is no hosted public demo configured.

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

EvidenceLens connects the research question, the assessment, and the passage behind it in one workspace. The application handles source identity and quotation checks; Gemini extracts and compares the evidence within those boundaries.

```mermaid
flowchart LR
    A[Research question] --> B[Upload sources]
    B --> C[Extract and compare]
    C --> D[Validate source spans]
    D --> E[Inspect and export]
    classDef blue fill:#EFF6FF,stroke:#2563EB,color:#172554;
    classDef cyan fill:#ECFEFF,stroke:#0891B2,color:#164E63;
    classDef slate fill:#0F172A,stroke:#0F172A,color:#FFFFFF;
    class A,B blue;
    class C,D cyan;
    class E slate;
```

Consider a claim such as **“Later school start times improve academic achievement.”** A source reporting improved attendance does not directly establish an achievement benefit. An uncontrolled score difference does not establish causation. EvidenceLens aims to keep those distinctions visible, with passages and limitations the reader can challenge.

**The central boundary:** a quotation that matches the source has verified provenance. Whether it logically supports the conclusion remains an AI assessment that may need correction. EvidenceLens does not certify scientific truth, paper authenticity, or the correctness of underlying experimental data.

## Features

| Working capability | What the user gets |
| --- | --- |
| **Persistent research projects** | A question or claim, source collection, and saved run history. |
| **Source ingestion** | UTF-8 TXT, Markdown, uploaded HTML, and reading-list JSON with parsing status. |
| **Evidence matrix** | Scoped claims, support labels, source quotations, and methodological limitations. |
| **Source inspector** | Clickable citations that reveal the original stored passage in context. |
| **Grounded research brief** | A concise synthesis linked to validated evidence records, with coverage disclosed. |
| **Integrity notices** | Visible malformed records, duplicate reference IDs, future dates, and suspicious source content. |
| **Run activity and cancellation** | Stage progress, observable model/validation events, token usage, and a Stop run control. |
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

The default Gemini model was confirmed with live requests during development. Provider access, quotas, and pricing depend on your account. Token usage is recorded; monetary cost is not estimated. API keys belong in `.env.local`, which is excluded from Git.

### 3. Start the app

```sh
npm run dev
```

Open **[http://127.0.0.1:3000](http://127.0.0.1:3000)**.

Open **Settings & connections** to check whether keys are configured. A configured indicator means a key is present; a successful request confirms provider access. Restart the server after changing configuration.

### Try it without keys

Click **Try a demo**. The app creates two invented source documents and prewritten demonstration assessments. Quotation validation still runs against their stored text, but **no model is called**. The interface and exports identify the synthetic mode. Live failures never silently switch to demo results.

## Your first research project

1. Select **New project** and enter a title and a specific question or claim.
2. Add your sources. Check their parsing status and any **Source notices**.
3. Select **Analyze sources**. The pipeline extracts findings, checks quotations, compares evidence, and saves a brief without intermediate intervention.
4. Read the answer and the **claim-to-evidence matrix**. Review the limitations alongside each assessment.
5. Click a numbered citation or **Inspect passage** to open the stored text in the source inspector.
6. Open **Run activity** to inspect observable events. Use **Stop run** to cancel an active analysis.
7. Download the **Report**, **JSON**, or **Trace JSON** for review or further work.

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

Within a project, select **Discover company & news sources**, enter a query, and search. Up to five results are requested. Choose **Import summary** to save a provider snapshot with its publisher, URL, retrieval time, and secondary-source notice.

The imported content is an **akta.pro-generated summary**. The application does not fetch or claim to have inspected the original article or an underlying research paper. News discovery is optional; uploaded-source analysis works independently of it.

## Privacy and capability boundaries

| Area | Current behavior |
| --- | --- |
| **Local storage** | Projects, source text, reports, and traces are stored in SQLite under `.data`; original bytes use opaque filenames under `.data/originals`. |
| **Live analysis** | Included source text and integrity information are sent to Gemini. The app uses the Interactions API with `store=false`; provider data policies still apply. |
| **News search** | Only the query you explicitly enter is sent to akta.pro. Source URLs are not fetched automatically. |
| **Model capabilities** | No shell, arbitrary filesystem, browser, email, payment, or unrestricted HTTP tools are exposed to the research model. |
| **Cancellation** | Stops local requests and subsequent stages. Processing already accepted by a provider may continue or incur charges. |
| **Exports** | Configured keys are redacted, but reports and traces can contain source excerpts. Review them before sharing. |

The app runs on loopback and uses a single local workspace. It has no public-user authentication, and its local data is not encrypted by the application. Public hosting requires additional authentication, isolation, and job-management work. Read [SAFETY.md](SAFETY.md) for the enforced boundaries and remaining risks.

## Verification and reliability

**Recorded development checks:** 14 passing unit/adapter/pipeline tests, 3 passing browser tests, plus successful lint, TypeScript, and production build checks. These are local verification results, not a hosted CI badge or a guarantee of future outcomes.

Live evaluation exercised the four supplied Research & Study inputs and two synthetic controls. The records include provider failures, quotation-validation failures, semantic errors, fixes, and reruns. A completed workflow is not automatically a correct assessment.

| Evaluation material | What to inspect |
| --- | --- |
| [Build verification](docs/verification.md) | Recorded checks, environment, and practical limits. |
| [Live evaluation](tests/live-evaluation/RESULTS.md) | Actual model-backed observations and retained failure traces. |
| [Trap Pack results](tests/trap-pack/RESULTS.md) | Per-file research-input behavior and reruns. |
| [Parser observations](tests/trap-pack/PARSER-RESULTS.md) | Extraction-only checks, separate from agent behavior. |

The developer saw the supplied answer materials during planning, so these are **informed evaluations, not blind tests**. The small sample does not establish general prompt-injection resistance or semantic accuracy.

### Run the checks

From the application directory:

```sh
npm test
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

Core pipeline tests explicitly mock provider transport. Browser tests exercise uploads, persistence, citation inspection, downloads, and local-origin handling; they create local test projects. Neither substitutes for live-model evaluation.

For parser checks, point to the folder containing the four supplied input files:

```sh
npm run evaluate:parsers -- "path/to/Agentware"
```

If this application is already inside that folder, `npm run evaluate:parsers` uses the parent directory. The script reads only the four selected inputs. Answer files are not loaded.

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
| Discovery | Optional akta.pro adapter | Explicit news search and secondary-summary import. |

```text
src/app/                  Pages and local API routes
src/components/           Research workspace and source inspector
src/lib/ingestion.ts      Parsing, chunking, and source notices
src/lib/validation.ts     Structured contracts and quotation matching
src/lib/model.ts          Gemini integration and response handling
src/lib/pipeline.ts       Analysis stages, persistence, and cancellation
src/lib/db.ts             SQLite, original-file storage, and trace redaction
src/lib/akta.ts           Optional news discovery
tests/                    Automated checks and evaluation records
docs/                     Architecture references, verification, and demo guide
```

See [AGENT.md](AGENT.md) for the model contract, execution stages, and operational details.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| **A key is configured, but analysis fails.** | Inspect Run activity and the visible provider error. Check account access, quota, and the configured model; restart after editing `.env.local`. |
| **News discovery is unavailable.** | Set `AKTA_API_KEY` and confirm News Signals API access with akta.pro. |
| **A source cannot be parsed.** | Check its extension, UTF-8 encoding, and limits. For a reading list, inspect malformed-record notices. |
| **The result is partial.** | Read the coverage statement and source notices. Partial input or rejected evidence is kept visible. |
| **The claim has insufficient evidence.** | Inspect the selected passages and supply more relevant material. An unsupported claim is not automatically false. |
| **The server restarted during analysis.** | Start a new run. Interrupted jobs are marked failed rather than appearing to continue. |
| **Port 3000 is already in use.** | Stop the existing app or run `npm run dev -- --port 3001`, then open `http://127.0.0.1:3001`. |
| **Node prints an experimental SQLite warning.** | This can occur with Node's built-in SQLite on the verified Node 22 runtime. Use the supported Node version; no separate SQLite installation is required. |

For production-mode **local** execution, run `npm run build`, then `npm start`. Jobs execute inside one Node process; this is not a durable distributed worker or a serverless deployment configuration.

## Current limits and next improvements

Extraction may miss relevant material even when all chunks are supplied. Later stages compare extracted evidence rather than independently searching the whole source set. Quotation and reference checks cannot determine whether a model's reasoning is correct. Human review remains important.

Planned improvements include text-based PDF support with page citations, stronger assessment review, clearer comparisons between source reports and conclusions, and improved project management. These are future work, not shipped features. The application UI redesign will be handled separately.

## License and acknowledgments

Application code is available under the [MIT License](LICENSE).

Evaluation artifacts containing supplied test material are attributed to **Agentware 2026 Trap Pack, Hackathon Raptors**, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The pack's answer files are not part of application ingestion.

Built for **Agentware 2026 — Research & Study**. Repository: [Dayaleeswaran/evidence-lens](https://github.com/Dayaleeswaran/evidence-lens). For a concise demonstration plan, see the [three-minute demo walkthrough](docs/demo-script.md).

---

<p align="center"><strong>Evidence you can inspect. Conclusions you can question.</strong></p>
