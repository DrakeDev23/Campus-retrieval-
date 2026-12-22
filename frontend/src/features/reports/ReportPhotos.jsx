import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteReportPhoto } from '../../api/services/reportsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import PresignedImage from '../items/PresignedImage';

/** The photos of a report. `canDelete` is true for the reporter or an administrator while the report is pending review. */
export default function ReportPhotos({ report, refetchReport, canDelete = false }) {
  const queryClient = useQueryClient();
  const [deleting, setDeleting] = useState(null);
  const remove = useMutation({
    mutationFn: (photoId) => deleteReportPhoto(report.id, photoId),
    onSuccess: () => {
      setDeleting(null);
      invalidateKeys(queryClient, queryKeys.reports.all, queryKeys.users.all);
    },
    // The report was decided or the photo is already gone: show the current state instead of a stale list.
    onError: (error) => {
      if ([404, 409].includes(error?.status)) invalidateKeys(queryClient, queryKeys.reports.all);
    },
  });

  if (!report.photos?.length) return <p className="text-sm text-slate-500">No photos attached.</p>;
  return (
    <>
      <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3" aria-label="Report photos">
        {report.photos.map((photo, i) => (
          <li key={photo.id} className="space-y-2">
            <div className="relative">
              <PresignedImage
                key={photo.id}
                photo={photo}
                alt={`${report.title}, photo ${i + 1} of ${report.photos.length}`}
                className="aspect-[4/3] w-full rounded-xl overflow-hidden border border-slate-200"
                fetchFresh={async () => {
                  const fresh = await refetchReport();
                  return fresh?.photos?.find((p) => p.id === photo.id) || null;
                }}
              />
              {photo.is_primary && (
                <span className="absolute left-2 top-2 rounded bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">Primary</span>
              )}
            </div>
            {canDelete && (
              <button
                type="button"
                onClick={() => setDeleting(photo)}
                aria-label={`Delete photo ${i + 1} of ${report.photos.length}`}
                className="touch-target rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                Delete
              </button>
            )}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this photo?"
        confirmLabel="Delete photo"
        tone="danger"
        busy={remove.isPending}
        onConfirm={() => remove.mutate(deleting.id)}
        onCancel={() => {
          setDeleting(null);
          remove.reset();
        }}
      >
        <p>The photo is removed from this report and from storage. {deleting?.is_primary && report.photos.length > 1 && 'The next photo becomes the main one.'}</p>
        <FormError error={remove.error} />
      </ConfirmDialog>
    </>
  );
}
