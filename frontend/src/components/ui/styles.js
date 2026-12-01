

const focus = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1';

export const card = 'bg-white rounded-xl border border-slate-200';
export const cardPadded = `${card} p-5 sm:p-6`;
export const cardElevated = `${card} shadow-sm`;

export const primaryButton = `inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-blue-700 hover:bg-blue-800 active:bg-blue-900 text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-blue-700 ${focus}`;

export const secondaryButton = `inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-white border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-400 active:bg-slate-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${focus}`;

export const dangerButton = `inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-slate-50 border border-slate-300 text-sm font-semibold text-rose-800 hover:bg-rose-50 hover:border-rose-300 active:bg-rose-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${focus}`;

export const successButton = `inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-slate-50 border border-slate-300 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 hover:border-emerald-300 active:bg-emerald-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${focus}`;

export const linkClass = 'text-sm font-semibold text-blue-700 hover:text-blue-800 hover:underline rounded cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 transition-colors';

export const dangerLinkClass = 'action-danger-link';

export const outlineActionButton = 'action-outline-neutral';

export const fieldClass =
  'w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 aria-[invalid=true]:border-rose-500 aria-[invalid=true]:ring-rose-500';

export const labelClass = 'block text-sm font-semibold text-slate-700 mb-1.5';

export const eyebrow = 'text-xs font-bold text-slate-500 uppercase tracking-wider';
