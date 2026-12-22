import React, { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getItemPhoto } from '../../api/services/itemsService';
import { queryKeys } from '../../api/queryKeys';

const MAX_REFRESHES = 1;

export default function PresignedImage({ itemId, photo, alt, className = '', loading, showRetry = true, fetchFresh }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState(photo.presigned_url ? 'loading' : 'failed');
  const refreshes = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const [trackedUrl, setTrackedUrl] = useState(photo.presigned_url);
  if (trackedUrl !== photo.presigned_url) {
    setTrackedUrl(photo.presigned_url);
    setState(photo.presigned_url ? 'loading' : 'failed');
  }

  const refresh = async () => {
    refreshes.current += 1;
    setState('refreshing');
    try {
      if (fetchFresh) {
        const fresh = await fetchFresh();
        if (!fresh) throw new Error('Photo no longer available');
        if (mounted.current && fresh.presigned_url === photo.presigned_url) setState('loading');
        return;
      }
      const fresh = await queryClient.fetchQuery({
        queryKey: [...queryKeys.items.photos(itemId), photo.id],
        queryFn: ({ signal }) => getItemPhoto(itemId, photo.id, { signal }),
        staleTime: 0,
        gcTime: 0,
        retry: false,
      });
      queryClient.setQueryData(queryKeys.items.photos(itemId), (photos) =>
        Array.isArray(photos) ? photos.map((p) => (p.id === fresh.id ? { ...p, ...fresh } : p)) : photos,
      );
      if (mounted.current && fresh.presigned_url === photo.presigned_url) setState('loading');
    } catch {
      if (mounted.current) setState('failed');
    }
  };

  const handleError = () => {
    if (refreshes.current >= MAX_REFRESHES) setState('failed');
    else refresh();
  };

  const handleLoad = () => {
    refreshes.current = 0;
    setState('loaded');
  };

  const retry = () => {
    refreshes.current = 0;
    refresh();
  };

  if (state === 'failed') {
    return (
      <div className={`flex flex-col items-center justify-center gap-2 bg-slate-100 text-slate-500 ${className}`}>
        <span className="text-xs font-medium">Photo unavailable</span>
        {showRetry && (
          <button type="button" onClick={retry} className="touch-target px-3 text-xs font-semibold text-blue-700 underline">
            Retry
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`relative bg-slate-100 ${className}`}>
      {state !== 'refreshing' && (
        <img
          src={photo.presigned_url}
          alt={alt}
          loading={loading}
          onLoad={handleLoad}
          onError={handleError}
          className={`h-full w-full object-cover transition-opacity ${state === 'loaded' ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
      {state !== 'loaded' && (
        <span aria-hidden="true" className="absolute inset-0 animate-pulse bg-slate-200/70" />
      )}
    </div>
  );
}
