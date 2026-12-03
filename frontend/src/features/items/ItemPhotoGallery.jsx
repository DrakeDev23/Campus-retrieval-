import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listItemPhotos } from '../../api/services/itemsService';
import { queryKeys } from '../../api/queryKeys';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import PresignedImage from './PresignedImage';

const PHOTOS_STALE_MS = 10 * 60 * 1000;

const frame = 'aspect-[4/3] w-full rounded-2xl overflow-hidden border border-slate-200';

export default function ItemPhotoGallery({ itemId, title, privacyShield = false }) {
  const { isAdmin } = useCurrentUser();
  
  if (privacyShield && !isAdmin) {
    return (
      <div className={`${frame} flex flex-col items-center justify-center gap-2 bg-blue-50 px-6 text-center text-sm text-blue-900`} role="note">
        <strong>Privacy Shield</strong>
        Photos of IDs, wallets and documents are not shown online. Describe the item in your claim and staff will verify it in person.
      </div>
    );
  }
  return <PhotoGrid itemId={itemId} title={title} privacyShield={privacyShield} />;
}

function PhotoGrid({ itemId, title, privacyShield }) {
  const [selectedId, setSelectedId] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const query = useQuery({
    queryKey: queryKeys.items.photos(itemId),
    queryFn: ({ signal }) => listItemPhotos(itemId, { signal }),
    staleTime: PHOTOS_STALE_MS,
  });

  if (query.isPending) {
    return <div className={`${frame} bg-slate-100 animate-pulse`} role="status" aria-label="Loading photos" />;
  }

  if (query.isError) {
    return (
      <div className={`${frame} flex flex-col items-center justify-center gap-2 bg-slate-50 text-sm text-slate-500`} role="alert">
        Photos could not be loaded.
        {query.error?.status !== 404 && (
          <button type="button" onClick={() => query.refetch()} className="text-xs font-semibold text-blue-700 underline">
            Try again
          </button>
        )}
      </div>
    );
  }

  const photos = [...query.data].sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
  if (photos.length === 0) {
    return <div className={`${frame} flex items-center justify-center bg-slate-50 text-sm text-slate-500`}>No photos for this item</div>;
  }

  const selected = photos.find((p) => p.id === selectedId) || photos[0];
  const index = photos.indexOf(selected);
  const shielded = privacyShield && !revealed;

  return (
    <div className="space-y-3">
      <div className="relative">
        <div className={shielded ? 'overflow-hidden rounded-2xl' : ''}>
          <PresignedImage
            key={selected.id}
            itemId={itemId}
            photo={selected}
            alt={`${title}, photo ${index + 1} of ${photos.length}`}
            className={`${frame} ${shielded ? 'blur-md scale-105 transition' : 'transition'}`}
          />
        </div>
        {privacyShield && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
            <span>
              <strong>Privacy Shield:</strong>{' '}
              {shielded ? 'ID and wallet details are blurred to protect personal information.' : 'Photo revealed.'}
            </span>
            <button
              type="button"
              onClick={() => setRevealed((prev) => !prev)}
              aria-pressed={revealed}
              className="font-semibold text-blue-800 underline hover:text-blue-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
            >
              {shielded ? 'Reveal photo' : 'Hide photo'}
            </button>
          </div>
        )}
      </div>
      {photos.length > 1 && (
        <ul className="grid grid-cols-5 gap-2" aria-label="Photos">
          {photos.map((photo, i) => (
            <li key={photo.id}>
              <button
                type="button"
                onClick={() => setSelectedId(photo.id)}
                aria-label={`Show photo ${i + 1}`}
                aria-pressed={photo.id === selected.id}
                className={`block w-full rounded-lg overflow-hidden border-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  photo.id === selected.id ? 'border-blue-600' : 'border-transparent hover:border-slate-300'
                }`}
              >
                <PresignedImage key={photo.id} itemId={itemId} photo={photo} alt="" className="aspect-square w-full" loading="lazy" showRetry={false} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
