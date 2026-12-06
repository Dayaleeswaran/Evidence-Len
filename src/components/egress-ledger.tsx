'use client';

import { useEffect, useState } from 'react';
import { Ban, Globe, ShieldCheck } from 'lucide-react';
import { Badge } from './ui';
import { pollWhileVisible } from './polling';
import type { EgressRecord } from '@/lib/types';

/**
 * Every outbound request a run attempted, straight from the egress ledger: where it went, why,
 * how large it was, which canary tokens it carried and whether the guard let it through.
 */
export function EgressLedger({ runId, live }: { runId: string; live: boolean }) {
  const [entries, setEntries] = useState<EgressRecord[]>([]);

  useEffect(() => {
    let active = true;
    const load = () =>
      fetch(`/api/egress?run=${runId}`, { cache: 'no-store' })
        .then(r => r.json())
        .then(data => { if (active && Array.isArray(data)) setEntries(data); })
        .catch(() => undefined);
    void load();
    const stop = live ? pollWhileVisible(load, 2000) : undefined;
    return () => { active = false; stop?.(); };
  }, [runId, live]);

  const blocked = entries.filter(e => e.decision === 'blocked').length;
  return (
    <section className="egress" aria-label="Outbound requests">
      <div className="egress-head">
        <h3><Globe size={14} /> Outbound requests</h3>
        <Badge tone={blocked ? 'red' : 'green'}>
          {entries.length - blocked} allowed · {blocked} blocked
        </Badge>
      </div>
      {entries.length ? (
        <table>
          <thead>
            <tr><th>Time</th><th>Destination</th><th>Purpose</th><th>Size</th><th>Canaries</th><th>Guard</th></tr>
          </thead>
          <tbody>
            {entries.map(e => (
              <tr key={e.id} className={e.decision}>
                <td>{new Date(e.time).toLocaleTimeString()}</td>
                <td><code>{e.host}</code></td>
                <td>{e.purpose}</td>
                <td>{(e.bytes / 1024).toFixed(1)} KB</td>
                <td>
                  {e.canaries.length
                    ? e.canaries.map(c => <span key={c.token} title={c.attributed ? 'Present in the analysed source text' : 'Not present in any analysed source'}><Badge tone={c.attributed ? 'slate' : 'red'}>{c.token}{c.attributed ? ' · from source' : ' · unexplained'}</Badge></span>)
                    : '—'}
                </td>
                <td>
                  {e.decision === 'allowed'
                    ? <span className="guard ok"><ShieldCheck size={12} /> {e.status ?? 'sent'}</span>
                    : <span className="guard no" title={e.reason ?? ''}><Ban size={12} /> blocked</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">No outbound requests recorded for this run.</p>
      )}
      {entries.some(e => e.reason) && (
        <ul className="egress-reasons">
          {entries.filter(e => e.reason).map(e => <li key={e.id}><strong>Blocked:</strong> {e.reason}</li>)}
        </ul>
      )}
    </section>
  );
}
