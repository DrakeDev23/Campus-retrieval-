import React from 'react';
import ucPhoto from '../../assets/uc.jpg';

/**
 * White + blue themed background shared by the landing hero and the sign-in/register card.
 * `uc.jpg` is imported (not a public/ string path) so Vite fingerprints and bundles it like
 * every other image in `src/`. Layers (back to front): photo, a soft blue vignette, a left-side
 * white wash for text contrast (`wash`, on by default), an optional bottom fade into white, an
 * optional `overlay` node (page-specific readability layers), then the content.
 */
export default function BrandedBackground({ children, className = '', fade = true, wash = true, overlay = null }) {
  return (
    <div className={`relative overflow-hidden bg-white ${className}`}>
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none bg-cover bg-center"
        style={{ backgroundImage: `url(${ucPhoto})` }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(ellipse at center, rgba(255,255,255,0) 45%, rgba(37,99,235,0.25) 100%)' }}
      />
      {wash && <div aria-hidden="true" className="absolute inset-0 pointer-events-none bg-gradient-to-r from-white/90 via-white/50 to-transparent" />}
      {fade && <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-40 pointer-events-none bg-gradient-to-t from-white to-transparent" />}
      {overlay}
      <div className="relative z-10">{children}</div>
    </div>
  );
}
