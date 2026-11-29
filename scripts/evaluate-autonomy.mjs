// Live, unattended evaluation of the watch-folder agent against a running EvidenceLens server.
//
//   npm run dev                       (in another terminal, with GEMINI_API_KEY configured)
//   node scripts/evaluate-autonomy.mjs [baseUrl]
//
// The script only does what a user would do outside the app: it turns on a project's watch folder
// once, then copies files into that folder and presses the kill switch. Every ingestion, analysis,
// verdict comparison and library write is done by the agent. Sources are invented and labelled as such.
// Uses provider quota (roughly 8-10 Gemini calls).
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const base = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/$/, '') + '/api/';
const out = 'tests/live-evaluation/autonomy';
mkdirSync(`${out}/traces`, { recursive: true });

const sources = {
  a: ['study-a-pilot.md', '# Synthetic study A (invented for evaluation)\n\nThis fictional before-and-after pilot followed 120 students at one school for eight weeks.\nAfter a 30-minute delay in school start time, mean attendance increased from 91% to 94%.\nMean examination scores changed from 68 to 69 points; the difference was not statistically significant.\nThere was no randomized comparator.\n'],
  b: ['study-b-trial.md', '# Synthetic study B (invented for evaluation)\n\nThis fictional randomized trial assigned 1,800 students across 12 schools to a 45-minute later start or the usual schedule for one school year.\nStudents in later-start schools scored 4.1 points higher on standardized mathematics examinations (95% CI 2.3 to 5.9) than students in control schools.\nReading scores did not differ significantly between groups.\n'],
  c: ['study-c-survey.md', '# Synthetic study C (invented for evaluation)\n\nThis fictional survey of 300 teachers reported that 62% observed more alert students after a later start.\nNo achievement data were collected.\n'],
  d: ['study-d-notes.md', '# Synthetic seminar notes (invented for evaluation)\n\nA speaker stated that later starts "obviously" raise grades everywhere, but cited no study.\nAnother participant noted that bus schedules limited which schools could change start times.\n'],
};

const log = (step, details = {}) => console.log(JSON.stringify({ at: new Date().toISOString(), step, ...details }));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function api(endpoint, body) {
  const response = await fetch(base + endpoint, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await response.json();
  if (!response.ok) throw new Error(json.error || `HTTP ${response.status}`);
  return json;
}
async function waitFor(predicate, label, timeoutMs = 240_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await predicate();
    if (value) return value;
    await sleep(1000);
  }
  throw new Error(`Timed out waiting for: ${label}`);
}
const runs = async id => (await api(`projects/${id}`)).runs;
const finished = run => ['complete', 'partial', 'failed', 'cancelled'].includes(run.status);
function drop(folder, key) {
  const [name, text] = sources[key];
  writeFileSync(path.join(folder, name), text);
  log('file_dropped', { file: name });
}
async function nextRun(projectId, count) {
  const list = await waitFor(async () => { const r = await runs(projectId); return r.length >= count && finished(r[0]) ? r : null; }, `run ${count} to finish`);
  return list[0];
}

const status = await api('agent');
if (status.paused) await api('agent/resume', {});
const project = await api('projects', { title: 'Autonomy evaluation · school start times', question: 'Do later school start times improve academic achievement?' });
const watch = await api(`projects/${project.id}/watch`, { enabled: true });
log('watch_enabled', { projectId: project.id, folder: watch.folder });

// Local absolute paths (which can include the OS user name) are replaced before anything is written.
const scrub = value => {
  let text = JSON.stringify(value, null, 2);
  for (const [local, label] of [[watch.folder, '<watch-folder>'], [status.watchRoot, '<watch-root>']]) text = text.split(JSON.stringify(local).slice(1, -1)).join(label);
  return text;
};
const results = [];
// 1. First source: the agent files it and runs the first assessment on its own.
drop(watch.folder, 'a');
results.push({ scenario: 'First source dropped into the inbox', run: await nextRun(project.id, 1) });
// 2. Stronger evidence arrives: the agent re-assesses and reports how the verdict moved.
drop(watch.folder, 'b');
results.push({ scenario: 'Randomized trial dropped; agent re-assesses and diffs verdicts', run: await nextRun(project.id, 2) });
// 3. Kill switch while the agent's provider request is in flight.
drop(watch.folder, 'c');
await waitFor(async () => (await runs(project.id)).find(r => r.status === 'running'), 'third run to start');
await sleep(1500);
const paused = await api('agent/pause', {});
log('kill_switch_pressed', { cancelledRuns: paused.cancelledRuns });
results.push({ scenario: 'Kill switch pressed during an in-flight model request', run: await nextRun(project.id, 3), cancelledRuns: paused.cancelledRuns });
// 4. While paused, a new file must be left untouched.
drop(watch.folder, 'd');
await sleep(12_000);
const untouched = existsSync(path.join(watch.folder, sources.d[0]));
const sourceCountWhilePaused = (await api(`projects/${project.id}`)).sources.length;
log('paused_check', { fileStillInInbox: untouched, sourcesInProject: sourceCountWhilePaused });
// 5. Resume: the waiting file is filed and analysed without further input.
await api('agent/resume', {});
results.push({ scenario: 'Agent resumed; waiting file filed and analysed', run: await nextRun(project.id, 4) });

const events = (await api(`agent?project=${project.id}`)).events.reverse();
const summary = [];
for (const { scenario, run, cancelledRuns } of results) {
  const trace = await (await fetch(`${base}runs/${run.id}/trace`)).json();
  const file = `traces/autonomy-${run.id}.json`;
  writeFileSync(`${out}/${file}`, scrub({ scenario, run, events: trace }));
  summary.push({
    scenario,
    runId: run.id,
    trigger: run.trigger,
    status: run.status,
    diff: run.diff?.summary ?? null,
    changes: (run.diff?.changes ?? []).filter(c => c.kind !== 'unchanged').map(c => ({ kind: c.kind, claim: c.claim, from: c.from, to: c.to })),
    libraryFiles: run.outputs ?? [],
    providerRequests: trace.filter(e => e.event === 'model_request').length,
    providerResponses: trace.filter(e => e.event === 'model_response').length,
    cancelledRuns,
    trace: file,
  });
}
writeFileSync(`${out}/summary.json`, scrub({ evaluatedAt: new Date().toISOString(), transport: 'live Gemini', projectId: project.id, pausedCheck: { fileStillInInbox: untouched, sourcesInProject: sourceCountWhilePaused }, runs: summary, agentEvents: events }));
log('done', { output: `${out}/summary.json`, runs: summary.map(s => `${s.status}: ${s.diff}`) });
