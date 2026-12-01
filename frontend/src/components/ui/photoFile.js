

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_PHOTO_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);
export const PHOTO_ACCEPT = ACCEPTED_PHOTO_TYPES.join(',');

export function photoProblem(file) {
  if (!file) return null;
  if (!ACCEPTED_PHOTO_TYPES.includes(file.type)) return 'Choose a JPEG, PNG, or WebP image.';
  if (file.size > MAX_PHOTO_BYTES) return 'Photos must be 5 MB or smaller.';
  if (file.size === 0) return 'This file is empty.';
  return null;
}
