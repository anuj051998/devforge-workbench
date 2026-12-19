import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { CertInspectItem } from '../../../../shared/workbenchTypes';
import { workbenchApi } from '../workbenchApi';

export function CertInspector() {
  const [pem, setPem] = useState('');
  const [certs, setCerts] = useState<CertInspectItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleInspect = async () => {
    setLoading(true);
    try {
      const res = await workbenchApi.inspectCert(pem);
      setCerts(res.certificates);
      setError(res.error ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inspection failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid flex-1 grid-cols-1 overflow-auto bg-zinc-950 lg:grid-cols-2">
      <div className="flex flex-col border-r border-zinc-800 p-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-zinc-100">
              PEM / X.509 Certificate Chain Input
            </h2>
          </div>
          <button
            type="button"
            onClick={handleInspect}
            disabled={loading || !pem.trim()}
            className="rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {loading ? 'Inspecting...' : 'Inspect Offline'}
          </button>
        </div>
        <p className="mb-3 text-xs text-zinc-400">
          Paste one or more <code className="text-zinc-300">-----BEGIN CERTIFICATE-----</code>{' '}
          blocks. Parsed locally via Node crypto without sending data anywhere.
        </p>
        <textarea
          value={pem}
          onChange={(e) => setPem(e.target.value)}
          placeholder={'-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----'}
          spellCheck={false}
          className="flex-1 resize-none rounded-lg border border-zinc-800 bg-zinc-900/60 p-3 font-mono text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
        />
      </div>

      <div className="flex flex-col overflow-auto p-4">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Parsed Certificates ({certs.length})
        </h3>
        {error && (
          <div className="mb-3 flex items-center gap-2 rounded border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {certs.length === 0 && !error ? (
          <p className="text-xs text-zinc-500">
            Paste a PEM certificate on the left and click Inspect Offline.
          </p>
        ) : (
          <div className="space-y-3">
            {certs.map((c) => (
              <div
                key={c.index}
                className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 text-xs"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-zinc-100">
                    Certificate #{c.index + 1} {c.ca ? '(CA)' : '(Leaf)'}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      c.isExpired
                        ? 'bg-rose-500/20 text-rose-300'
                        : c.daysRemaining < 30
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {c.isExpired
                      ? 'Expired'
                      : `${c.daysRemaining} days remaining`}
                  </span>
                </div>
                <dl className="grid grid-cols-1 gap-1.5 font-mono text-[11px]">
                  <div>
                    <dt className="text-zinc-500">Subject</dt>
                    <dd className="break-all text-zinc-200">{c.subject}</dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Issuer</dt>
                    <dd className="break-all text-zinc-300">{c.issuer}</dd>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <dt className="text-zinc-500">Valid From</dt>
                      <dd className="text-zinc-300">{c.validFrom}</dd>
                    </div>
                    <div>
                      <dt className="text-zinc-500">Valid To</dt>
                      <dd className="text-zinc-300">{c.validTo}</dd>
                    </div>
                  </div>
                  {c.subjectAltName && (
                    <div>
                      <dt className="text-zinc-500">Subject Alt Names</dt>
                      <dd className="break-all text-indigo-300">
                        {c.subjectAltName}
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-zinc-500">SHA-256 Fingerprint</dt>
                    <dd className="break-all text-zinc-400">
                      {c.fingerprint256}
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
