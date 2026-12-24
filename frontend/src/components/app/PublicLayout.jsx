import React, { useState } from 'react';
import { Link, Outlet, matchPath, useLocation, useNavigate } from 'react-router-dom';
import Footer from '../landingPage/Footer';
import ScrollToTop from '../layout/ScrollToTop';
import { SESSION_STATUS, useCurrentUser } from '../../auth/CurrentUserProvider';
import { ROUTES } from '../../routes/paths';
import BrandLink from './BrandLink';
import { HelpCircle, Home, ListChecks, Search } from './icons';
import PublicBottomNav from './PublicBottomNav';
import SignOutConfirmDialog from './SignOutConfirmDialog';

const linkClass = ({ isActive }) =>
  [
    'px-4 py-2 rounded-full text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
    isActive ? 'font-semibold text-blue-700 bg-blue-100' : 'font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50',
  ].join(' ');

export default function PublicLayout({ children }) {
  const { status, signOut } = useCurrentUser();
  const [signOutOpen, setSignOutOpen] = useState(false);
  const signedIn = status === SESSION_STATUS.READY;
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const howItWorksActive = pathname === ROUTES.howItWorks || (pathname === ROUTES.home && hash === '#how-it-works');
  const faqActive = pathname === ROUTES.home && hash === '#faq';
  const browseActive = [ROUTES.items, ROUTES.catalog].some((path) => matchPath({ path, end: false }, pathname));
  const homeActive = pathname === ROUTES.home && !howItWorksActive && !faqActive;

  const handleSectionClick = (sectionId) => (e) => {
    if (pathname !== ROUTES.home) return;
    e.preventDefault();
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    navigate({ pathname: ROUTES.home, hash: `#${sectionId}` }, { replace: true });
  };

  // Already on the landing page the address does not change, so ScrollToTop has nothing to react to.
  const handleHomeClick = () => {
    if (homeActive) window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const links = [
    { label: 'Home', icon: Home, to: ROUTES.home, active: homeActive, onClick: handleHomeClick },
    { label: 'Browse', icon: Search, to: ROUTES.items, active: browseActive, mobileOnly: true },
    {
      label: 'How It Works',
      icon: ListChecks,
      to: `${ROUTES.home}#how-it-works`,
      active: howItWorksActive,
      onClick: handleSectionClick('how-it-works'),
    },
    { label: 'FAQ', icon: HelpCircle, to: `${ROUTES.home}#faq`, active: faqActive, onClick: handleSectionClick('faq') },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans pb-[calc(4rem+1px+env(safe-area-inset-bottom))] md:pb-0">
      <ScrollToTop />
      <header className="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-blue-100 pt-[env(safe-area-inset-top)]">
        <div className="max-w-[1100px] mx-auto px-4 md:px-8 h-16 md:h-20 flex items-center justify-between gap-3 md:gap-4">
          <BrandLink to={ROUTES.home} size="responsive" />
          <nav aria-label="Main" className="hidden md:flex items-center gap-1">
            {links.filter((link) => !link.mobileOnly).map(({ label, to, active, onClick }) => (
              <Link
                key={label}
                to={to}
                onClick={onClick}
                className={linkClass({ isActive: active })}
                aria-current={active ? 'page' : undefined}
              >
                {label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            {signedIn ? (
              <>
                <Link to={ROUTES.appHome} className="touch-target inline-flex items-center whitespace-nowrap px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg">
                  <span className="hidden sm:inline">My&nbsp;</span>
                  Dashboard
                </Link>
                <button type="button" onClick={() => setSignOutOpen(true)} className="touch-target hidden sm:block px-3 py-2 text-xs font-semibold text-rose-600 hover:text-rose-700">
                  Sign out
                </button>
              </>
            ) : (
              <Link to={ROUTES.signIn} className="touch-target inline-flex items-center whitespace-nowrap px-4 py-2 text-sm md:text-xs font-semibold text-blue-700 border border-blue-600 bg-white hover:bg-blue-50 rounded-lg">
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>
      <main className="flex-1">{children ?? <Outlet />}</main>
      <Footer />
      <PublicBottomNav links={links} />
      <SignOutConfirmDialog open={signOutOpen} onConfirm={signOut} onCancel={() => setSignOutOpen(false)} />
    </div>
  );
}
