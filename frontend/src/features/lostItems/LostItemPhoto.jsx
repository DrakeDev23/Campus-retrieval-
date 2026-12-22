import React, { useState } from 'react';

/** The report photo. Signed URLs expire, so one failed load asks the parent for a fresh report (and a fresh URL). */
export default function LostItemPhoto({ photo, alt, className = '', onExpired }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const [retried, setRetried] = useState(false);
  if (!photo) return null;
  if (failedUrl === photo.presigned_url) {
    return (
      <div className={`flex items-center justify-center bg-slate-100 text-xs font-medium text-slate-500 ${className}`}>Photo unavailable</div>
    );
  }
  return (
    <img
      key={retried ? 'retry' : 'first'}
      src={photo.presigned_url}
      alt={alt}
      loading="lazy"
      className={`bg-slate-100 object-cover ${className}`}
      onError={() => {
        if (retried) {
          setFailedUrl(photo.presigned_url);
          return;
        }
        // The server may answer with the same URL while it is still valid, so also load this one once more (new key).
        setRetried(true);
        onExpired?.();
      }}
    />
  );
}
