import React from 'react';

const SIZES = {
  // Compact mobile/in-app headers (h-14/h-16 bars) where a bigger mark would overflow.
  sm: { box: 'w-9 h-9', boxRadius: 'rounded-xl', icon: 'w-5 h-5', text: 'text-lg' },
  // Public site header: `sm` on phones, `lg` from `md` up.
  responsive: { box: 'w-9 h-9 md:h-14 md:w-14', boxRadius: 'rounded-xl md:rounded-2xl', icon: 'w-5 h-5 md:w-7 md:h-7', text: 'text-lg md:text-[28px]' },
  // The auth card, with room to spare.
  lg: { box: 'h-14 w-14', boxRadius: 'rounded-2xl', icon: 'w-7 h-7', text: 'text-[28px]' },
};

export default function Brand({ size = 'sm' }) {
  const s = SIZES[size] || SIZES.sm;
  return (
    <span className="flex items-center gap-3">
      <span className={`${s.box} ${s.boxRadius} bg-blue-600 flex items-center justify-center text-white shadow-sm shrink-0`}>
        <svg className={s.icon} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
        </svg>
      </span>
      <span className={`${s.text} font-bold tracking-tight text-[#0f2a5c]`}>
        Campus<span className="text-blue-600">Retrieval</span>
      </span>
    </span>
  );
}
