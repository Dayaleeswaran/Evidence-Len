# Three-minute demonstration

The video must show one full unattended run, from trigger to result, with no one at the keyboard during the run. In EvidenceLens the trigger is a file landing in a watched folder, so the run itself needs no clicks.

**Before recording:** configure `GEMINI_API_KEY`, start the app, create a project ("Do later school start times improve academic achievement?"), open the **Autopilot** tab, select **Watch a folder**, and let one invented source (for example `study-a-pilot.md` from `scripts/evaluate-autonomy.mjs`) produce the first verdict. Put the app and a file-explorer window showing the watch folder side by side. Keep a second invented source (`study-b-trial.md`) on the desktop. Record the shipped version; do not substitute the synthetic "Try a demo" mode for the live run.

1. **0:00–0:20 · Problem.** Summaries hide weak or conflicting evidence, and research questions change as new papers arrive. Show the current verdict: *Insufficient evidence*.
2. **0:20–1:20 · Unattended run.** Drag `study-b-trial.md` into the watch folder, then take your hands off the keyboard. The Autopilot tab shows *New source filed*, then *Re-assessment started*. The progress card moves through the stages and the file moves to `processed/`. Use the real latency and don't speed it up.
3. **1:20–1:50 · Result.** The **What changed** card shows the verdict moving (*Insufficient → Mixed evidence*) and how many passages came from the new source. Open a citation: the highlighted quote is an exact stored span. Say that provenance is verified in code, while the label is a model appraisal.
4. **1:50–2:10 · Library.** Open `library/<project>/reading-brief.md` in an editor and show current verdicts plus a change log written by the agent.
5. **2:10–2:40 · Kill switch.** Drop a third file. While the run is active, press **Kill switch**. The run shows *Cancelled*, and the **Activity** tab shows `model_request` followed by `cancelled` with no response. Drop a fourth file: it stays in the inbox while paused.
6. **2:40–3:00 · Reliability.** Show the Trap Pack results table and the autonomy evaluation (`tests/live-evaluation/autonomy/RESULTS.md`). State one limitation honestly: the verdict label is not deterministically verified.

Optional akta.pro segment: an explicit news search and import, labelled as a secondary summary. Leave it out of the core unattended segment.
