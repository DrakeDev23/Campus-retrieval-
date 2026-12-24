import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import BrandedBackground from '../app/BrandedBackground';
import { REPORT_TYPE } from '../../constants/enums';
import { ROUTES, reportNewPath } from '../../routes/paths';

const TRENDING = ['AirPods', 'Water Bottle', 'Student Card', 'Calculator'];

const focusRing = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2';

// Readability only where the text sits: white at the far left, fading to nothing by half the width.
// The right half is the untouched photo on desktop. Below lg the text spans the whole width, so a light
// uniform veil is used there instead. A white glow around the glyphs (HALO) covers the stretch
// where the text crosses the dark glass of the building.
const HALO = '[text-shadow:0_0_2px_#fff,0_0_10px_rgba(255,255,255,0.95),0_0_22px_rgba(255,255,255,0.75)]';

const LEFT_READABILITY = (
  <div
    aria-hidden="true"
    className="absolute inset-0 pointer-events-none bg-white/70 md:bg-white/40 lg:bg-transparent lg:bg-[linear-gradient(90deg,rgba(255,255,255,0.7)_0%,rgba(255,255,255,0.55)_32%,rgba(255,255,255,0)_50%)]"
  />
);

export default function Hero() {
  const [searchQuery, setSearchQuery] = useState('');
  const [showEmptyHint, setShowEmptyHint] = useState(false);
  const navigate = useNavigate();

  const searchFor = (keyword) => navigate(`${ROUTES.items}?${new URLSearchParams({ keyword })}`);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const query = searchQuery.trim();
    if (!query) {
      setShowEmptyHint(true);
      return;
    }
    searchFor(query);
  };

  const handleSearchChange = (e) => {
    setSearchQuery(e.target.value);
    if (showEmptyHint) setShowEmptyHint(false);
  };

  return (
    <BrandedBackground
      className="md:min-h-screen flex flex-col justify-center isolate pt-10 pb-14 md:pt-28 md:pb-32 lg:pb-40"
      wash={false}
      overlay={LEFT_READABILITY}
    >
      <div className="max-w-[1100px] mx-auto w-full px-4 sm:px-8 text-left">
        {/* From lg up the block moves left of the header logo by up to 56px, never closer than 24px to the screen edge. */}
        <div className="lg:ml-[calc(-1*clamp(0px,calc((100vw_-_1100px)/2_+_0.5rem),3.5rem))]">
          <h1
            className="max-w-[760px] text-[clamp(2rem,9vw,2.5rem)] md:text-[clamp(2.25rem,4vw,3.5rem)] font-extrabold tracking-tight leading-[1.08] text-[#0f2a5c]"
          >
            <span className="block [text-wrap:balance]">Lost something on campus?</span>
            <span className="block mt-1 sm:mt-2 text-blue-600 [text-wrap:balance]">We&apos;ll help you find it.</span>
          </h1>

          <div className="max-w-[640px]">
            <p className={`mt-3 md:mt-5 max-w-[520px] text-base sm:text-lg leading-[1.6] sm:leading-[1.6] text-slate-700 ${HALO}`}>
              Search the official found items catalog, report lost belongings, and track your claims with Campus Security.
            </p>

            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => navigate(reportNewPath(REPORT_TYPE.MISSING))}
                className={`w-full sm:w-auto min-h-[48px] px-6 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-base shadow-lg shadow-blue-600/30 transition-colors flex items-center justify-center gap-2 ${focusRing}`}
              >
                <svg
                  className="w-[18px] h-[18px]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                </svg>
                Report Lost Item
              </button>
              <button
                type="button"
                onClick={() => navigate(ROUTES.catalog)}
                className={`w-full sm:w-auto min-h-[48px] px-6 rounded-xl bg-white md:bg-transparent text-blue-700 font-bold text-base border-2 border-blue-600 transition-colors flex items-center justify-center ${focusRing}`}
              >
                Browse Item Catalog
              </button>
            </div>

            <form onSubmit={handleSearchSubmit} className="relative mt-6 flex items-center w-full" noValidate>
              <label htmlFor="hero-search" className="sr-only">
                Search for lost items
              </label>
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-blue-500">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"
                  />
                </svg>
              </div>
              <input
                id="hero-search"
                type="text"
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder="Wallet, keys, ID..."
                enterKeyHint="search"
                aria-invalid={showEmptyHint}
                aria-describedby={showEmptyHint ? 'hero-search-hint' : undefined}
                className={`w-full h-14 pl-12 pr-28 sm:pr-32 bg-white border-2 rounded-xl text-base text-slate-900 placeholder-slate-500 shadow-lg shadow-blue-600/10 transition focus:outline-none focus:ring-4 ${
                  showEmptyHint
                    ? 'border-rose-400 focus:ring-rose-200 focus:border-rose-500'
                    : 'border-blue-200 focus:ring-blue-600/25 focus:border-blue-600'
                }`}
              />
              <button
                type="submit"
                className="absolute right-[6px] h-11 md:right-[7px] md:h-[42px] px-5 sm:px-6 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-lg text-base font-bold shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                Search
              </button>
            </form>

            {showEmptyHint && (
              <p
                id="hero-search-hint"
                role="alert"
                className="mt-3 text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2 flex items-center gap-2 w-fit"
              >
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
                  />
                </svg>
                Please enter a search term (e.g., &quot;wallet&quot; or &quot;laptop&quot;)
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2 md:gap-2.5">
              <span className={`w-full sm:w-auto text-sm font-semibold text-slate-800 ${HALO}`}>Try searching for:</span>
              {TRENDING.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => searchFor(term)}
                  className={`px-3.5 md:px-3 py-1.5 min-h-[44px] md:min-h-[32px] rounded-full bg-white border border-blue-200 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-blue-50 hover:border-blue-400 hover:text-blue-800 active:bg-blue-100 ${focusRing}`}
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </BrandedBackground>
  );
}
