import React, { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { listReports } from '../../api/services/reportsService';
import { listItems } from '../../api/services/itemsService';
import { queryKeys } from '../../api/queryKeys';
import { REPORT_STATUS, ITEM_STATUS } from '../../constants/enums';
import { ADMIN_TAB } from '../../routes/paths';
import CatalogPanel from './CatalogPanel';
import ClaimsReviewQueue from './ClaimsReviewQueue';
import HandoverQueue from './HandoverQueue';
import ReportReviewQueue from './ReportReviewQueue';
import UsersPanel from './UsersPanel';

const TABS = [
  { id: ADMIN_TAB.REPORTS, label: 'Pending reports', Panel: ReportReviewQueue, countKey: 'reports' },
  { id: ADMIN_TAB.CLAIMS, label: 'Claims review', Panel: ClaimsReviewQueue, countKey: 'claims' },
  { id: ADMIN_TAB.HANDOVER, label: 'Handover', Panel: HandoverQueue, countKey: 'handover' },
  { id: ADMIN_TAB.CATALOG, label: 'Catalog', Panel: CatalogPanel, countKey: null },
  { id: ADMIN_TAB.USERS, label: 'Users', Panel: UsersPanel, countKey: null },
];

export default function AdminHomePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const current = TABS.find((t) => t.id === searchParams.get('tab')) || TABS[0];
  const { Panel } = current;

  // The tab bar scrolls sideways on phones; keep the selected tab in view.
  useEffect(() => {
    document.getElementById(`admin-tab-${current.id}`)?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [current.id]);

  const reportsQuery = useQuery({
    queryKey: queryKeys.reports.list({ status: REPORT_STATUS.PENDING_REVIEW, page: 1, pageSize: 1 }),
    queryFn: ({ signal }) => listReports({ status: REPORT_STATUS.PENDING_REVIEW, page: 1, pageSize: 1 }, { signal }),
  });

  const claimsQuery = useQuery({
    queryKey: queryKeys.items.list({ hasPendingClaims: true, page: 1, pageSize: 1 }),
    queryFn: ({ signal }) => listItems({ hasPendingClaims: true, page: 1, pageSize: 1 }, { signal }),
  });

  const handoverQuery = useQuery({
    queryKey: queryKeys.items.list({ status: ITEM_STATUS.CLAIMED, page: 1, pageSize: 1 }),
    queryFn: ({ signal }) => listItems({ status: ITEM_STATUS.CLAIMED, page: 1, pageSize: 1 }, { signal }),
  });

  const counts = {
    reports: reportsQuery.data?.total ?? 0,
    claims: claimsQuery.data?.total ?? 0,
    handover: handoverQuery.data?.total ?? 0,
  };

  const onKeyDown = (event) => {
    const index = TABS.indexOf(current);
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = TABS[(index + delta + TABS.length) % TABS.length];
    setSearchParams({ tab: next.id });
    document.getElementById(`admin-tab-${next.id}`)?.focus();
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Admin portal</h1>
        <p className="mt-1 text-sm text-slate-600">Review reports, verify claims, confirm handovers, manage catalog items, and manage accounts.</p>
      </header>

      
      {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus -- focus is managed on the tabs (roving tabindex) */}
      <div role="tablist" aria-label="Admin sections" className="-mx-4 flex gap-1 overflow-x-auto border-b-2 border-slate-200 px-4 sm:mx-0 sm:flex-wrap sm:gap-2 sm:px-0" onKeyDown={onKeyDown}>
        {TABS.map((tab) => {
          const selected = tab.id === current.id;
          const count = tab.countKey ? counts[tab.countKey] : null;
          const hasCount = count !== null && count > 0;

          return (
            <button
              key={tab.id}
              id={`admin-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`admin-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setSearchParams({ tab: tab.id })}
              className={`-mb-0.5 shrink-0 whitespace-nowrap px-4 sm:px-5 py-3 text-sm font-bold border-b-2 rounded-t-lg transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${
                selected 
                  ? 'border-blue-700 bg-blue-50/50 text-blue-900' 
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {tab.label}
                {hasCount && (
                  <span className={`inline-flex items-center justify-center min-w-[1.5rem] h-5 px-1.5 rounded-full text-xs font-bold ${
                    selected ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700'
                  }`}>
                    {count}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`admin-panel-${current.id}`} aria-labelledby={`admin-tab-${current.id}`}>
        <Panel />
      </div>
    </div>
  );
}

