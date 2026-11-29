import React from 'react';

export default function Brand() {
  return (
    <span className="flex items-center gap-3">
      <span className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-sm">
        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
        </svg>
      </span>
      <span className="text-lg font-bold tracking-tight text-slate-900">
        Campus<span className="text-blue-600">Retrieval</span>
      </span>
    </span>
  );
}
