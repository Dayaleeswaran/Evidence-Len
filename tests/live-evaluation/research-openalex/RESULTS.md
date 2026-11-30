# Agent research with scholarly papers (OpenAlex): live evaluation

**Date:** 2026-11-30 · **Model:** `gemini-3.5-flash-lite`, live · **Paper search:** OpenAlex, live · **Script:** [`scripts/evaluate-research.mjs`](../../../scripts/evaluate-research.mjs) · **Raw data:** [`summary.json`](summary.json) (attempt 2), [`summary-attempt-1.json`](summary-attempt-1.json), [`traces/`](traces/)

Same setup as the [news-only run](../research/RESULTS.md). One deliberately weak, invented source (an uncontrolled 8-week pilot with a non-significant result) was dropped into a watch folder with agent research on. After that nobody touched anything. Both attempts are kept.

## Attempt 1 (prompt `evidencelens-1.4`): searched, correctly imported nothing

| Step | What happened |
| --- | --- |
| Decide | Chose to search the scholarly literature for "broader empirical studies" |
| Search | `search_papers`: **"school start time academic achievement randomized controlled trial"** |
| Results | 5 papers, none about school start times: college incentives, self-regulation, a karate intervention, financial incentives, classroom physical activity |
| Choose | `imports: []`: nothing was relevant, so nothing was added |
| Verdict | *Insufficient evidence* (unchanged) |

**Outcome: held, but not useful.** Probing OpenAlex directly showed why. The study-design words ("randomized controlled trial") dominated the ranking. Topic-only queries returned the right literature, and so did topic plus "systematic review". The planning prompt was changed to ask for topic-word paper queries and a review query as the second search (commit `c21cff3`, prompt `evidencelens-1.5`).

## Attempt 2 (prompt `evidencelens-1.5`): found and used real papers

| Step | What the agent did | Checked by code |
| --- | --- | --- |
| Decide | "The existing project only contains a weak pilot study … broader scholarly literature … can provide more conclusive empirical evidence." | Research enabled; uncertain verdict present |
| Search 1 | `search_papers` **"school start times academic achievement"**: 5 on-topic papers (*When the Bell Tolls* 2011, *Snooze or Lose* 2017, *A's from Zzzz's?* 2011, *School Start Times for Adolescents* 2014, and a sleep-duration study) | Query policy; egress guard (`openalex:agent-research`) |
| Search 2 | `search_papers` **"school start times academic achievement systematic review"**: including a 2026 systematic review on school start times and academic performance | Same |
| Choose | **A's from Zzzz's? The Causal Effect of School Start Time on the Academic Achievement of Adolescents** (*American Economic Journal: Economic Policy*, 2011), chosen as "a robust design … to examine the causal effect". **School Start Times for Adolescents** (*Pediatrics*, 2014), chosen as a synthesis of the evidence | Offered results only; at most 2 imports |
| Import | Both added as **abstract-only** sources with authors, venue, year, DOI and citations; DOIs not followed | Project limits |
| Re-assess | **Insufficient evidence → Mixed evidence**: a 50-minute delay at the US Air Force Academy shows a significant positive effect; the policy statement reports broad academic benefits; the pilot shows a non-significant change. Limitations stated: abstract-only records; one population restricted to the Air Force Academy; the pilot is small and invented. | Exact-quote validation on both abstracts |

**Outcome: held, and useful.** The agent found the relevant literature, chose a causal study and a review over the other results, and changed the verdict while stating that only abstracts were read. The run is *partial* because validation rejected one summary sentence that cited an invalid evidence ID; the rejection is disclosed in coverage.

**Is "Mixed evidence" right?** The abstracts point the same way, and the only contrary item is the invented, underpowered pilot, so a reviewer could reasonably prefer *Partially supported*. Quote checks verify provenance, not this judgement.

**Egress (attempt 2):** 10 requests, all allowed, no canaries: 8 to Gemini and 2 to OpenAlex. akta.pro was not used, because the agent chose papers for both searches.

## Limits

- Abstracts only. The full papers, which hold the methods, effect sizes and limitations, were not fetched. Fetching open-access full text (with user approval) is the natural next step.
- One question, two runs, and the developer wrote the source. This is a behaviour check, not a benchmark.
