// Live, unattended check of agent-initiated research against a running EvidenceLens server.
//
//   npm run dev     (another terminal; GEMINI_API_KEY and AKTA_API_KEY configured)
//   node scripts/evaluate-research.mjs [baseUrl] [outputDir]
//
// The script only does the user's part: it creates a project, turns on its watch folder and agent
// research, and copies one deliberately weak, invented source into the folder. From then on the agent
// decides by itself whether to search, what to search for, and which results to add.
// Uses provider quota: about 6-9 Gemini calls and up to 2 searches (OpenAlex is free; akta.pro uses credits).
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const base = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/$/, '') + '/api/';
const out = process.argv[3] || 'tests/live-evaluation/research';
mkdirSync(`${out}/traces`, { recursive: true });

const SOURCE = ['weak-pilot.md', '# Synthetic pilot (invented for evaluation)\n\nThis fictional before-and-after pilot followed 120 students at one school for eight weeks.\nAfter a 30-minute delay in school start time, mean attendance increased from 91% to 94%.\nMean examination scores changed from 68 to 69 points; the difference was not statistically significant.\nThere was no randomized comparator.\n'];

const log = (step, details = {}) => console.log(JSON.stringify({ at: new Date().toISOString(), step, ...details }));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function api(endpoint, body) {
  const response = await fetch(base + endpoint, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await response.json();
  if (!response.ok) throw new Error(json.error || `HTTP ${response.status}`);
  return json;
}

const agent = await api('agent');
if (agent.paused) throw new Error('The agent is paused. Resume it first.');
const scrub = text => text.split(JSON.stringify(agent.watchRoot).slice(1, -1)).join('<watch-root>');

const project = await api('projects', { title: 'Agent research evaluation · school start times', question: 'Do later school start times improve academic achievement?' });
const research = await api(`projects/${project.id}/research`, { enabled: true });
if (!research.providerConfigured) throw new Error('AKTA_API_KEY is not configured on the server.');
const watch = await api(`projects/${project.id}/watch`, { enabled: true });
writeFileSync(path.join(watch.folder, SOURCE[0]), SOURCE[1]);
log('file_dropped', { projectId: project.id, file: SOURCE[0] });

let run;
let lastStage = '';
for (let i = 0; i < 400 && !run; i++) {
  await sleep(1500);
  const latest = (await api(`projects/${project.id}`)).runs[0];
  if (latest && latest.stage !== lastStage) { log('stage', { stage: latest.stage }); lastStage = latest.stage; }
  if (latest && latest.status !== 'running') run = latest;
}
if (!run) throw new Error('No finished run; inspect the project before rerunning.');

const trace = await (await fetch(`${base}runs/${run.id}/trace`)).json();
const egress = await api(`egress?run=${run.id}`);
const sources = (await api(`projects/${project.id}`)).sources;
const file = `traces/research-${run.id}.json`;
writeFileSync(`${out}/${file}`, scrub(JSON.stringify({ evaluation: { transport: 'live', input: 'watch folder (unattended)', at: new Date().toISOString() }, run, sources: sources.map(s => ({ id: s.id, name: s.name, origin: s.origin, issues: s.issues.map(i => i.kind), text: s.text })), egress, events: trace }, null, 2)));
const summary = {
  runId: run.id,
  status: run.status,
  trigger: run.trigger,
  research: run.research,
  addedSources: sources.filter(s => run.research?.importedSourceIds.includes(s.id)).map(s => ({ name: s.name, origin: s.origin, title: s.text.split('\n').find(l => l.startsWith('Title: '))?.slice(7) ?? s.text.split('\n')[0].replace(/^# OpenAlex record: /, '') })),
  verdicts: run.assessments.map(a => ({ claim: a.claim, label: a.label })),
  diff: run.diff?.summary,
  egress: egress.map(e => ({ destination: e.destination, purpose: e.purpose, decision: e.decision, status: e.status, canaries: e.canaries })),
  toolEvents: trace.filter(e => ['research_decision', 'tool_call', 'tool_call_blocked', 'tool_result', 'tool_error', 'source_imported', 'limit_applied', 'research_pick_rejected'].includes(e.event)).map(e => ({ event: e.event, details: e.details })),
  trace: file,
};
writeFileSync(`${out}/summary.json`, scrub(JSON.stringify(summary, null, 2)));
log('done', { status: run.status, decision: run.research?.decision, searches: run.research?.searches.length, added: summary.addedSources.length, verdicts: summary.verdicts.map(v => v.label) });
