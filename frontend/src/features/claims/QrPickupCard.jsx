import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { getClaimQr } from '../../api/services/qrService';
import { queryKeys } from '../../api/queryKeys';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import StatusBadge from '../../components/ui/StatusBadge';
import { cardPadded, eyebrow, secondaryButton } from '../../components/ui/styles';

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function formatRemaining(expiresAt, now) {
  const diffMs = new Date(expiresAt).getTime() - now;
  if (Number.isNaN(diffMs) || diffMs <= 0) return { expired: true, label: 'Expired' };
  const totalMinutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return { expired: false, label: `${days}d ${remHours}h remaining` };
  }
  if (hours > 0) return { expired: false, label: `${hours}h ${minutes}m remaining` };
  return { expired: false, label: `${Math.max(1, minutes)}m remaining` };
}

export default function QrPickupCard({ claimId }) {
  const query = useQuery({
    queryKey: queryKeys.qr.claim(claimId),
    queryFn: ({ signal }) => getClaimQr(claimId, { signal }),
  });

  return (
    <section className={`${cardPadded} space-y-4`} aria-labelledby="qr-heading">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className={eyebrow}>Pickup</span>
          <h2 id="qr-heading" className="mt-1 text-lg font-bold text-slate-900">
            Pickup reference
          </h2>
        </div>
        {query.data && (
          <button type="button" onClick={() => window.print()} className={`${secondaryButton} print:hidden`}>
            Print / Save pass
          </button>
        )}
      </div>
      {query.isPending ? (
        <LoadingState label="Loading pickup reference..." />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <Card card={query.data} />
      )}
    </section>
  );
}

function Card({ card }) {
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const countdown = formatRemaining(card.expires_at, now);

  const copyReference = async () => {
    try {
      await navigator.clipboard.writeText(card.pickup_reference);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4 avoid-break">
      <div className="grid gap-5 sm:grid-cols-[auto_1fr] items-center avoid-break">
        <div className="justify-self-center rounded-xl border border-slate-200 bg-white p-3">
          <QRCodeSVG value={card.qr_reference} size={176} level="M" title={`Pickup QR code for ${card.item_title}`} />
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Reference</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <p className="font-mono text-3xl font-bold tracking-widest text-slate-900">{card.pickup_reference}</p>
                <button
                  type="button"
                  onClick={copyReference}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 print:hidden"
                >
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            <StatusBadge tone={countdown.expired ? 'red' : 'green'}>{countdown.label}</StatusBadge>
          </div>
          <p className="text-sm text-slate-600">
            {card.item_title} · valid until <time dateTime={card.expires_at}>{timeFormat.format(new Date(card.expires_at))}</time>
          </p>
          <p role="note" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
            {card.notice}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
        <p className="font-semibold text-slate-900">Pickup checklist</p>
        <ul className="mt-1.5 list-disc pl-5 space-y-1 text-xs sm:text-sm text-slate-700">
          <li>Go to the Campus Security / Lost &amp; Found Desk during office hours.</li>
          <li>Bring your valid Student ID card for in-person verification.</li>
          <li>Tell staff your 6-digit pickup PIN (generate it in the Pickup PIN section). This QR code and reference only identify your claim; they do not release the item.</li>
        </ul>
      </div>
    </div>
  );
}
