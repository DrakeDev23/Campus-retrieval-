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
      src={photo.presigned_url}
      alt={alt}
      loading="lazy"
      className={`bg-slate-100 object-cover ${className}`}
      onError={() => {
        setFailedUrl(photo.presigned_url);
        if (!retried && onExpired) {
          setRetried(true);
          onExpired();
        }
      }}
    />
  );
}
