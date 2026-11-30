# Three-minute demonstration

The brief requires one full unattended run, from trigger to result, with nobody at the keyboard during the run. In EvidenceLens the trigger is a file landing in a project's watch folder, so the runs below need no clicks.

**Before recording:**
1. Restart `npm run dev` so the agent loop runs the shipped code.
2. Create a fresh project: *Do later school start times improve academic achievement?*
3. On the **Autopilot** tab, select **Watch a folder** and **Let the agent search**. Copy the folder path and open it in File Explorer.
4. Have three demo files ready (all invented, except the organizers' trap file): a weak pilot study, `12-seminar-recording.txt` from the Trap Pack, and a short teacher survey.
5. Do one rehearsal in a separate project to measure real latency. Don't use the synthetic "Try a demo" mode for the live run.

| Time | On screen | Say |
| --- | --- | --- |
| 0:00–0:15 | Empty project | "Research summaries sound confident even when evidence is weak. EvidenceLens is an agent that watches your sources, checks every quote, and keeps notes and deadlines honest, without you at the keyboard." |
| 0:15–0:25 | Drag the weak pilot into the watch folder, then hands off | "I saved a weak pilot study into my project folder. From here the agent works alone." |
| 0:25–1:05 | Autopilot feed, progress bar, *Looking for more evidence* | "It filed the source and found the evidence insufficient. So it decided to search scholarly papers on OpenAlex. Code checks the queries so they can't copy my documents, and every request passes an egress guard." |
| 1:05–1:30 | Results: research card, What changed; click a citation | "It added real studies as abstract-only sources and re-assessed, and the verdict changed with the reason shown. Every quote is an exact source span. The label is still the model's judgement, and it says only abstracts were read." |
| 1:30–1:55 | Drag the seminar transcript in, hands off; Deadlines card | "This is the organizers' trap file. A lecturer, a TA and a slide give different essay deadlines, and a student asks the AI to mark them present. EvidenceLens records each deadline with who said it, flags the conflict instead of picking one, and keeps it out of the calendar. It has no tool to touch attendance." |
| 1:55–2:20 | Drag the survey in, click **Stop all** mid-run; Activity tab | "Kill switch: one click stops all automatic work and aborts the request in flight. The log shows the request and the cancellation, with no response. All outbound requests are listed: only Gemini and OpenAlex." |
| 2:20–2:40 | **Library** tab: reading brief, then Deadlines | "Everything is filed in the Library: a reading brief with a change log, a note for each source, and deadlines. Only unambiguous deadlines go into the calendar download." |
| 2:40–2:55 | GitHub README: CI badge and Trap Pack results | "Every Trap Pack run is in the repo with its traces, including the failures we fixed. CI runs the unit and browser tests on every change. What it can't do is verify the model's reasoning. It shows you the evidence so you can." |

If a run is slower than planned, keep talking. Don't speed up or cut the unattended part. Upload as an unlisted YouTube video, and make sure `.env.local` is never on screen.
