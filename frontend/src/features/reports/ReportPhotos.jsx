import React from 'react';
import PresignedImage from '../items/PresignedImage';

export default function ReportPhotos({ report, refetchReport }) {
  if (!report.photos?.length) return <p className="text-sm text-slate-500">No photos attached.</p>;
  return (
    <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3" aria-label="Report photos">
      {report.photos.map((photo, i) => (
        <li key={photo.id} className="relative">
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
        </li>
      ))}
    </ul>
  );
}
