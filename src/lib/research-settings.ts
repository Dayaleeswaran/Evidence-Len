import { agentLog, getProject, getSetting, setSetting } from './db';

/**
 * Per-project consent for agent-initiated research. Off by default: turning it on lets the agent send
 * short, policy-checked search queries to OpenAlex (papers) and akta.pro (news, if configured) and add
 * results as sources by itself.
 */
const key = (projectId: string) => `research:${projectId}`;

export function isResearchEnabled(projectId: string) {
  return getSetting(key(projectId)) === 'on';
}

export function researchStatus(projectId: string) {
  // OpenAlex needs no key, so research is always possible; news search additionally needs akta.pro.
  return { enabled: isResearchEnabled(projectId), providerConfigured: true, providers: { papers: true, news: Boolean(process.env.AKTA_API_KEY) } };
}

export function setResearchEnabled(projectId: string, enabled: boolean) {
  getProject(projectId);
  setSetting(key(projectId), enabled ? 'on' : 'off');
  agentLog(projectId, enabled ? 'research_enabled' : 'research_disabled', { providers: researchStatus(projectId).providers });
  return researchStatus(projectId);
}
