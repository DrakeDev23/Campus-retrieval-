import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import LoadingState from '../feedback/LoadingState';
import BottomNav from './BottomNav';
import BrandLink from './BrandLink';
import MoreSheet from './MoreSheet';
import NotificationBell from './NotificationBell';
import Sidebar from './Sidebar';

/** Sidebar on wide screens (lg), bottom navigation with a "More" sheet below that. */
export default function AppLayout() {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const closeMore = useCallback(() => setMoreOpen(false), []);

  const [sheetPath, setSheetPath] = useState(location.pathname);
  if (sheetPath !== location.pathname) {
    setSheetPath(location.pathname);
    setMoreOpen(false);
  }

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e) => e.matches && setMoreOpen(false);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <aside
        className={`hidden lg:block fixed top-0 bottom-0 left-0 z-30 transition-[width] duration-300 ease-in-out ${collapsed ? 'w-20' : 'w-72'}`}
      >
        <Sidebar layout={collapsed ? 'collapsed' : 'expanded'} onToggleCollapse={() => setCollapsed((c) => !c)} />
      </aside>

      <div
        className={`flex flex-col min-h-screen transition-[padding] duration-300 ease-in-out ${collapsed ? 'lg:pl-20' : 'lg:pl-72'}`}
        inert={moreOpen ? '' : undefined}
      >
        <header className="lg:hidden sticky top-0 z-40 bg-white/90 backdrop-blur border-b border-slate-200 pt-[env(safe-area-inset-top)]">
          <div className="px-4 sm:px-6 h-14 flex items-center gap-3">
            <BrandLink to={ROUTES.appHome} />
            <div className="ml-auto">
              <NotificationBell />
            </div>
          </div>
        </header>

        <div className="hidden lg:flex justify-end px-8 pt-4">
          <NotificationBell />
        </div>

        {/* The bottom padding keeps the end of every page above the fixed navigation (4rem) and the home indicator. */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:py-8">
          <Suspense fallback={<LoadingState />}>
            <Outlet />
          </Suspense>
        </main>
        <BottomNav moreOpen={moreOpen} onMore={() => setMoreOpen(true)} />
      </div>
      {moreOpen && <MoreSheet onClose={closeMore} />}
    </div>
  );
}
