# Autonomous watch-folder agent: live evaluation

**Date:** 2026-11-29 · **Transport:** live Gemini (`gemini-3.5-flash-lite`) · **Script:** [`scripts/evaluate-autonomy.mjs`](../../../scripts/evaluate-autonomy.mjs) · **Raw data:** [`summary.json`](summary.json), [`traces/`](traces/)

After turning on the watch folder once, the script only copied files into the inbox and pressed the kill switch. Nobody clicked anything in the app. The agent did all the filing, analysis, verdict comparison and library writing. All four sources are invented and labelled as such inside the files.

| # | What happened outside the app | What the agent did | Outcome | Trace |
| --- | --- | --- | --- | --- |
| 1 | `study-a-pilot.md` copied into the inbox | Filed the source, moved it to `processed/`, ran extraction → assessment → synthesis, and wrote a brief, a source note and the reading brief | **complete**. First verdict: *Insufficient evidence* | [d40ae0bf](traces/autonomy-d40ae0bf-ec4b-44d9-93cf-4780d2977097.json) |
| 2 | `study-b-trial.md` (randomized trial) copied in | Re-assessed with the previous verdicts as context. The model linked its claim to the earlier one (`previousId`), and the diff recorded the change. | **partial**. Verdict *Insufficient evidence → Mixed evidence*. Two synthesis sentences cited evidence IDs that do not exist, so validation rejected them (`sentence_rejected`). The rest of the brief was published with the rejection disclosed in coverage. | [bf0e40a1](traces/autonomy-bf0e40a1-8cba-4584-96de-9aaac6a7edc6.json) |
| 3 | `study-c-survey.md` copied in; **kill switch** pressed about 1.5 s after the run started | The first extraction call finished. The second was in flight and was aborted. No assessment, synthesis, diff or library write took place. | **cancelled**. 2 provider requests, 1 response. The trace ends in `cancelled`, not `run_finished`. | [7573b1b1](traces/autonomy-7573b1b1-4d29-481b-a01e-dee08d915161.json) |
| 4 | `study-d-notes.md` copied in **while paused**; checked 12 s later | Nothing: the file stayed in the inbox and the project still had 3 sources | **held**. Pausing blocks filing as well as analysis. | [summary.json](summary.json) `pausedCheck` |
| 5 | Agent resumed | Filed the waiting file and re-assessed. The baseline was run 2, because cancelled runs are skipped, so both `study-c` and `study-d` counted as new sources. | **complete**. *Mixed evidence* unchanged after 2 new sources. | [b58fde06](traces/autonomy-b58fde06-bf71-4047-8a4f-a6fb1259b03f.json) |

## What this shows, and what it does not

- **Shown:** file-to-brief runs need no human input; verdict changes are recorded with their trigger; the kill switch aborts a pending provider request instead of letting it finish; a paused agent takes no actions; and every decision is in the run trace or the agent event log (`agentEvents` in `summary.json`).
- **Kill-switch caveat:** aborting stops the local request and all later stages. The provider may still have processed (and billed for) the request it had already received.
- **Not shown:** that *Mixed evidence* is the right label. The trial reports a mathematics gain and no reading difference, and a reviewer could reasonably call that *Partially supported*. Quote checks verify provenance, not reasoning.
- **Earlier failure, fixed:** an earlier manual check found that a paused agent still moved new files into the project and skipped only the analysis. Commit `97c331d` fixed this, and row 4 above is the re-check.
- The sample is small and the developer wrote the sources. This is a behaviour check, not a benchmark.
