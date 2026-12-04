import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import mascot from '../../assets/uc-tigers-mascot.gif';
import BrandedBackground from '../app/BrandedBackground';
import { REPORT_TYPE } from '../../constants/enums';
import { ROUTES, reportNewPath } from '../../routes/paths';

const TRENDING = ['AirPods', 'Water Bottle', 'Student Card', 'Calculator'];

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
    <BrandedBackground className="min-h-screen flex flex-col justify-center isolate pt-28 pb-32 lg:pb-40">
      <div className="max-w-[1100px] mx-auto px-8 w-full flex flex-col lg:flex-row items-center gap-12 lg:gap-16">
        <div className="flex flex-col items-start text-left space-y-7 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold bg-white border border-blue-200 text-blue-700 shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-600" aria-hidden="true" />
            Official Campus Lost &amp; Found Portal
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.1] text-[#0f2a5c]">
            Lost something on campus?
            <span className="block mt-2 text-blue-600">We'll help you find it.</span>
          </h1>

          <p className="text-base sm:text-lg text-slate-700 max-w-2xl leading-relaxed">
            Search the official found items catalog, report lost belongings, and track your claims with Campus Security.
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => navigate(reportNewPath(REPORT_TYPE.MISSING))}
              className="flex-1 sm:flex-initial px-8 py-4 min-h-[56px] rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-base shadow-lg shadow-blue-600/40 transition-all duration-150 flex items-center justify-center gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              Report Lost Item
            </button>
            <button
              type="button"
              onClick={() => navigate(ROUTES.items)}
              className="flex-1 sm:flex-initial px-8 py-4 min-h-[56px] rounded-xl bg-white hover:bg-blue-50 active:bg-blue-100 text-blue-700 font-bold text-base border-[1.5px] border-blue-600 shadow-sm transition-all duration-150 flex items-center justify-center gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              Browse Found Catalog
            </button>
          </div>

          <div className="pt-4 w-full max-w-xl">
            <form onSubmit={handleSearchSubmit} className="relative flex items-center w-full" noValidate>
              <label htmlFor="hero-search" className="sr-only">Search for lost items</label>
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-blue-400">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                </svg>
              </div>
              <input
                id="hero-search"
                type="text"
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder="Quick search: Student ID, MacBook, keys..."
                aria-invalid={showEmptyHint}
                aria-describedby={showEmptyHint ? 'hero-search-hint' : undefined}
                className={`w-full pl-11 pr-28 py-3.5 min-h-[48px] bg-white border rounded-xl text-sm text-slate-900 placeholder-slate-400 shadow-xl shadow-blue-600/20 transition-all focus:outline-none focus:ring-2 ${
                  showEmptyHint
                    ? 'border-rose-400 ring-2 ring-rose-200 focus:ring-rose-400 focus:border-rose-400'
                    : 'border-blue-200 focus:ring-blue-600 focus:border-blue-600'
                }`}
              />
              <button
                type="submit"
                className="absolute right-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-bold shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Search
              </button>
            </form>

            {showEmptyHint && (
              <p id="hero-search-hint" role="alert" className="mt-2 text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5 flex items-center gap-2 w-fit">
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                </svg>
                Please enter a search term (e.g., "wallet" or "laptop")
              </p>
            )}

            <div className="flex items-center flex-wrap gap-x-3 gap-y-1 mt-3 text-xs">
              <span className="font-semibold text-slate-700">Trending searches:</span>
              {TRENDING.map((term, index) => (
                <React.Fragment key={term}>
                  {index > 0 && <span aria-hidden="true" className="text-slate-300">•</span>}
                  <button
                    type="button"
                    onClick={() => searchFor(term)}
                    className="text-slate-700 hover:text-blue-700 hover:underline font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded px-1"
                  >
                    {term}
                  </button>
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>

        <div className="hidden lg:flex flex-1 justify-center items-center">
          <div className="relative w-80 h-80 xl:w-96 xl:h-96 shrink-0">
            <div className="absolute -top-2 -right-6 xl:-right-10 z-10 bg-white rounded-xl px-3.5 py-2 text-xs font-semibold text-blue-700 shadow-lg border border-blue-200 select-none flex items-center gap-2 pointer-events-none">
              <span>Need help? I'm here!</span>
              <div className="absolute -bottom-1 left-6 w-2 h-2 bg-white rotate-45 border-r border-b border-blue-200" aria-hidden="true" />
            </div>
            <div className="w-full h-full rounded-full border-4 border-blue-600 shadow-2xl shadow-blue-600/30 p-2">
              <div className="w-full h-full rounded-full border-4 border-yellow-400 overflow-hidden bg-white">
                <img src={mascot} alt="UC Tigers mascot" draggable={false} className="w-full h-full object-contain select-none" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </BrandedBackground>
  );
}
