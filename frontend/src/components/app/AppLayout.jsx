import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { USE_MOCKS } from '../../config/env';
import { ROUTES } from '../../routes/paths';
import Brand from './Brand';
import Sidebar from './Sidebar';
import { Menu } from './icons';

const DevToolbar = USE_MOCKS ? lazy(() => import('./DevToolbar')) : null;

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function useElementHeight(ref) {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => setHeight(el.offsetHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return height;
}

export default function AppLayout() {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const toolbarRef = useRef(null);
  const toolbarHeight = useElementHeight(toolbarRef);
  const drawerRef = useRef(null);
  const closeButtonRef = useRef(null);
  const menuButtonRef = useRef(null);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e) => e.matches && setDrawerOpen(false);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const trigger = menuButtonRef.current;
    closeButtonRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDrawerOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !drawerRef.current) return;
      const items = [...drawerRef.current.querySelectorAll(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!drawerRef.current.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (trigger && (document.activeElement === document.body || drawerRef.current?.contains(document.activeElement) || !document.activeElement)) {
        trigger.focus();
      }
    };
  }, [drawerOpen]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      {DevToolbar && (
        <div ref={toolbarRef} className="sticky top-0 z-50">
          <Suspense fallback={null}>
            <DevToolbar />
          </Suspense>
        </div>
      )}

      <aside
        className={`hidden lg:block fixed bottom-0 left-0 z-30 transition-[width] duration-300 ease-in-out ${collapsed ? 'w-20' : 'w-72'}`}
        style={{ top: toolbarHeight }}
      >
        <Sidebar layout={collapsed ? 'collapsed' : 'expanded'} onToggleCollapse={() => setCollapsed((c) => !c)} />
      </aside>

      <div
        className={`fixed inset-0 z-[60] lg:hidden ${drawerOpen ? 'visible' : 'invisible pointer-events-none'}`}
        aria-hidden={!drawerOpen}
      >
        <div
          className={`absolute inset-0 bg-slate-900/50 transition-opacity duration-300 ${drawerOpen ? 'opacity-100' : 'opacity-0'}`}
          onClick={closeDrawer}
          aria-hidden="true"
        />
        <div
          ref={drawerRef}
          id="mobile-navigation"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          className={`relative h-full w-72 max-w-[85vw] shadow-2xl transition-transform duration-300 ease-in-out ${drawerOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          {drawerOpen && <Sidebar layout="expanded" onClose={closeDrawer} closeButtonRef={closeButtonRef} />}
        </div>
      </div>

      <div
        className={`flex flex-col min-h-screen transition-[padding] duration-300 ease-in-out ${collapsed ? 'lg:pl-20' : 'lg:pl-72'}`}
        inert={drawerOpen ? '' : undefined}
      >
        <header className="lg:hidden sticky z-40 bg-white/90 backdrop-blur border-b border-slate-200" style={{ top: toolbarHeight }}>
          <div className="px-4 sm:px-6 h-14 flex items-center gap-3">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              aria-controls="mobile-navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Link to={ROUTES.appHome} className="rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              <Brand />
            </Link>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
