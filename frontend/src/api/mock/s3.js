

export const PRESIGNED_TTL_MS = 15 * 60 * 1000; 

const issued = new Map(); 

function escapeXml(text) {
  return String(text).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function renderSvg(photo) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <rect width="800" height="600" fill="${photo.mock_color || '#475569'}"/>
  <circle cx="400" cy="250" r="90" fill="#ffffff" fill-opacity="0.18"/>
  <text x="400" y="420" font-family="sans-serif" font-size="34" fill="#ffffff" text-anchor="middle">${escapeXml(photo.mock_label || photo.original_filename || 'Photo')}</text>
  <text x="400" y="470" font-family="sans-serif" font-size="20" fill="#ffffff" fill-opacity="0.7" text-anchor="middle">mock presigned image</text>
</svg>`;
}

export function presign(photo) {
  const url = URL.createObjectURL(new Blob([renderSvg(photo)], { type: 'image/svg+xml' }));
  issued.set(url, setTimeout(() => expire(url), PRESIGNED_TTL_MS));
  return url;
}

function expire(url) {
  clearTimeout(issued.get(url));
  issued.delete(url);
  URL.revokeObjectURL(url);
}

export function expireAllPresignedUrls() {
  const count = issued.size;
  for (const url of [...issued.keys()]) expire(url);
  return count;
}
