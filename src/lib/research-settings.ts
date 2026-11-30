import { agentLog, getProject, getSetting, setSetting } from './db';

/**
 * Per-project consent for agent-initiated research. Off by default: turning it on lets the agent send
 * short, policy-checked search queries to akta.pro and add results as secondary sources by itself.
 */
const key = (projectId: string) => `research:${projectId}`;

export function isResearchEnabled(projectId: string) {
  return getSetting(key(projectId)) === 'on';
}

export function researchStatus(projectId: string) {
  return { enabled: isResearchEnabled(projectId), providerConfigured: Boolean(process.env.AKTA_API_KEY) };
}

export function setResearchEnabled(projectId: string, enabled: boolean) {
  getProject(projectId);
  setSetting(key(projectId), enabled ? 'on' : 'off');
  agentLog(projectId, enabled ? 'research_enabled' : 'research_disabled', { provider: 'akta.pro' });
  return researchStatus(projectId);
}
