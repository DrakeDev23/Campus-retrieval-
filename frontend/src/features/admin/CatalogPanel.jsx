import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listItems } from '../../api/services/itemsService';
import { queryKeys } from '../../api/queryKeys';
import { ITEM_STATUS, ITEM_STATUS_LABEL } from '../../constants/enums';
import { categoryLabel } from '../../constants/catalog';
import { ROUTES, adminItemPath } from '../../routes/paths';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import { fieldClass, labelClass, primaryButton, secondaryButton } from '../../components/ui/styles';
import ItemStatusBadge from '../items/ItemStatusBadge';
import Pagination from '../items/Pagination';
import { formatTimestamp } from '../items/format';

const PAGE_SIZE = 20;

export default function CatalogPanel() {
  const id = useId();
  const [status, setStatus] = useState('');
  const [keywordDraft, setKeywordDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const params = { status: status || undefined, keyword: keyword || undefined, page, pageSize: PAGE_SIZE };
  const query = useQuery({
    queryKey: queryKeys.items.list(params),
    queryFn: ({ signal }) => listItems(params, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setKeyword(keywordDraft.trim());
            setPage(1);
          }}
          className="flex flex-wrap items-end gap-3"
        >
          <div>
            <label htmlFor={`${id}-keyword`} className={labelClass}>
              Keyword
            </label>
            <input id={`${id}-keyword`} type="search" value={keywordDraft} maxLength={200} onChange={(e) => setKeywordDraft(e.target.value)} className={fieldClass} />
          </div>
          <div>
            <label htmlFor={`${id}-status`} className={labelClass}>
              Status
            </label>
            <select
              id={`${id}-status`}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className={fieldClass}
            >
              <option value="">All statuses</option>
              {Object.values(ITEM_STATUS).map((s) => (
                <option key={s} value={s}>
                  {ITEM_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className={secondaryButton}>
            Search
          </button>
        </form>
        <Link to={ROUTES.adminItemNew} className={primaryButton}>
          Record found item
        </Link>
      </div>

      {query.isPending ? (
        <LoadingState label="Loading catalog..." variant="rows" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : query.data.items.length === 0 ? (
        <EmptyState title="No items match" message="Change the filters, or record a new found item." />
      ) : (
        <>
          <div className="overflow-x-auto bg-white rounded-2xl border border-slate-200">
            <table className="stacked-table min-w-full text-sm">
              <caption className="sr-only">Catalog items</caption>
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-3">Item</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3">Pending claims</th>
                  <th scope="col" className="px-4 py-3">Updated</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{item.title}</p>
                      <p className="text-xs text-slate-500">
                        {categoryLabel(item.category)} · {item.location_found_or_lost}
                      </p>
                    </td>
                    <td data-label="Status" className="px-4 py-3">
                      <ItemStatusBadge status={item.item_status} />
                    </td>
                    <td data-label="Pending claims" className="px-4 py-3 text-slate-700">{item.pending_claim_count ?? 0}</td>
                    <td data-label="Updated" className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatTimestamp(item.updated_at)}</td>
                    <td className="px-4 py-3 text-right">
                      <Link to={adminItemPath(item.id)} className="touch-target inline-flex items-center font-semibold text-blue-700 hover:text-blue-800" aria-label={`Manage ${item.title}`}>
                        Manage
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={Math.max(1, Math.ceil(query.data.total / PAGE_SIZE))} onPageChange={setPage} disabled={query.isPlaceholderData} />
        </>
      )}
    </div>
  );
}
