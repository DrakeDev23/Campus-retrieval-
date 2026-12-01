import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import campusBg from '../../assets/uc.jpg';
import mascot from '../../assets/uc-tigers-mascot.gif';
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
    <section className="relative overflow-hidden isolate pt-16 pb-24 md:pt-20 md:pb-32 lg:pt-24 lg:pb-40 bg-slate-50">
      <img 
        src={campusBg} 
        alt="" 
        aria-hidden="true"
        className="absolute inset-0 -z-30 h-full w-full object-cover object-[60%_center] md:object-center opacity-25 grayscale blur-[2px]" 
      />
      <div aria-hidden="true" className="absolute inset-0 -z-20 pointer-events-none bg-gradient-to-br from-white via-slate-50/95 to-slate-100/90" />

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-12 xl:gap-10 items-center">
          <div className="xl:col-span-7 flex flex-col space-y-7 text-left">
            <div className="inline-flex items-center gap-2 self-start px-3.5 py-1.5 rounded-full text-xs font-bold bg-white text-slate-700 border border-slate-200 shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-700" aria-hidden="true" />
              Official Campus Lost &amp; Found Portal
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold text-slate-900 tracking-tight leading-[1.1]">
              Lost something on campus?
              <span className="block mt-2 text-slate-600">We'll help you find it.</span>
            </h1>

            {/* Supporting text - recognition over recall */}
            <p className="text-base sm:text-lg text-slate-600 max-w-2xl leading-relaxed">
              Search the official found items catalog, report lost belongings, and track your claims with Campus Security.
            </p>

            {/* Primary CTAs - unmistakable focal point, Fitts's law (large touch targets) */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate(reportNewPath(REPORT_TYPE.MISSING))}
                className="flex-1 sm:flex-initial px-8 py-4 min-h-[56px] rounded-xl bg-blue-700 hover:bg-blue-800 active:bg-blue-900 text-white font-bold text-base shadow-sm hover:shadow-md transition-all duration-150 flex items-center justify-center gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                </svg>
                Report Lost Item
              </button>
              <button
                type="button"
                onClick={() => navigate(ROUTES.items)}
                className="flex-1 sm:flex-initial px-8 py-4 min-h-[56px] rounded-xl bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-900 font-bold text-base border-2 border-slate-300 hover:border-slate-400 shadow-sm transition-all duration-150 flex items-center justify-center gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                Browse Found Catalog
              </button>
            </div>

            <div className="pt-4 max-w-xl">
              <form onSubmit={handleSearchSubmit} className="relative flex items-center" noValidate>
                <label htmlFor="hero-search" className="sr-only">Search for lost items</label>
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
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
                  className={`w-full pl-11 pr-28 py-3.5 min-h-[48px] bg-white border-2 rounded-xl text-sm text-slate-900 placeholder-slate-400 shadow-sm transition-all focus:outline-none focus:ring-2 ${
                    showEmptyHint
                      ? 'border-rose-400 ring-2 ring-rose-200 focus:ring-rose-400 focus:border-rose-400'
                      : 'border-slate-300 focus:ring-blue-600 focus:border-blue-600'
                  }`}
                />
                <button 
                  type="submit" 
                  className="absolute right-2 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-sm font-bold shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  Search
                </button>
              </form>

              {showEmptyHint && (
                <p id="hero-search-hint" role="alert" className="mt-2 text-sm font-medium text-rose-900 flex items-center gap-2">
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
                      className="text-slate-600 hover:text-blue-700 hover:underline font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded px-1"
                    >
                      {term}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>

          <div className="hidden xl:flex xl:col-span-5 justify-center xl:justify-end">
            <div className="relative w-full max-w-[280px] flex justify-center items-center opacity-80">
              <div className="absolute -top-4 left-0 z-10 bg-white rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-md border border-slate-200 select-none flex items-center gap-2 pointer-events-none">
                <span>Need help? I'm here!</span>
                <div className="absolute -bottom-1 left-6 w-2 h-2 bg-white rotate-45 border-r border-b border-slate-200" aria-hidden="true" />
              </div>
              <img 
                src={mascot} 
                alt="UC Tigers mascot" 
                draggable={false} 
                className="w-full max-w-[280px] h-auto select-none drop-shadow-xl grayscale-[20%]" 
              />
            </div>
          </div>

        </div>
      </div>
    </section>
  );
}
