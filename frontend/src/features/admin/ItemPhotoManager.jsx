import React, { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteItemPhoto, listItemPhotos, setPrimaryPhoto, uploadItemPhoto } from '../../api/services/itemsService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import PhotoPicker from '../../components/ui/PhotoPicker';
import { cardPadded, secondaryButton } from '../../components/ui/styles';
import PresignedImage from '../items/PresignedImage';

export default function ItemPhotoManager({ itemId, title }) {
  const id = useId();
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const [makePrimary, setMakePrimary] = useState(false);
  const [deleting, setDeleting] = useState(null);

  const query = useQuery({
    queryKey: queryKeys.items.photos(itemId),
    queryFn: ({ signal }) => listItemPhotos(itemId, { signal }),
  });
  const refresh = () => invalidateKeys(queryClient, queryKeys.items.all);

  const upload = useMutation({
    mutationFn: () => uploadItemPhoto(itemId, file, makePrimary ? { isPrimary: true } : {}),
    onSuccess: () => {
      setFile(null);
      setMakePrimary(false);
      refresh();
    },
  });
  const primary = useMutation({ mutationFn: (photoId) => setPrimaryPhoto(itemId, photoId), onSuccess: refresh });
  const remove = useMutation({
    mutationFn: (photoId) => deleteItemPhoto(itemId, photoId),
    onSuccess: () => {
      setDeleting(null);
      refresh();
    },
  });

  const photos = query.data ? [...query.data].sort((a, b) => Number(b.is_primary) - Number(a.is_primary)) : [];

  return (
    <section className={`${cardPadded} space-y-4`} aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="text-base font-semibold text-slate-900">
        Photos
      </h2>
      {query.isPending ? (
        <LoadingState label="Loading photos..." />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : photos.length === 0 ? (
        <p className="text-sm text-slate-500">No photos yet.</p>
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {photos.map((photo, i) => (
            <li key={photo.id} className="space-y-2">
              <div className="relative">
                <PresignedImage
                  key={photo.id}
                  itemId={itemId}
                  photo={photo}
                  alt={`${title}, photo ${i + 1}`}
                  className="aspect-[4/3] w-full rounded-xl overflow-hidden border border-slate-200"
                />
                {photo.is_primary && (
                  <span className="absolute left-2 top-2 rounded bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">Primary</span>
                )}
              </div>
              <div className="flex flex-wrap gap-3 text-xs font-semibold">
                {!photo.is_primary && (
                  <button
                    type="button"
                    onClick={() => primary.mutate(photo.id)}
                    disabled={primary.isPending}
                    className="text-blue-700 hover:text-blue-800 underline disabled:opacity-50"
                  >
                    Make primary
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDeleting(photo)}
                  aria-label={`Delete photo ${i + 1}`}
                  className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-rose-700 hover:bg-rose-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <FormError error={primary.error} />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (file) upload.mutate();
        }}
        className="space-y-3 border-t border-slate-100 pt-4"
      >
        <PhotoPicker label="Upload a photo" file={file} onChange={setFile} disabled={upload.isPending} />
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={makePrimary} onChange={(e) => setMakePrimary(e.target.checked)} disabled={upload.isPending} />
          Make this the primary photo
        </label>
        <FormError error={upload.error} />
        <button type="submit" className={secondaryButton} disabled={!file || upload.isPending}>
          {upload.isPending ? 'Uploading...' : 'Upload photo'}
        </button>
      </form>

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
        <p>The photo is removed from the item and from storage. {deleting?.is_primary && 'The next photo becomes the primary one.'}</p>
        <FormError error={remove.error} />
      </ConfirmDialog>
    </section>
  );
}
