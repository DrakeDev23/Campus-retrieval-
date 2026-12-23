import React, { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import Footer from '../landingPage/Footer';
import ScrollToTop from '../layout/ScrollToTop';
import { SESSION_STATUS, useCurrentUser } from '../../auth/CurrentUserProvider';
import { ROUTES } from '../../routes/paths';
import BrandLink from './BrandLink';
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
  const homeActive = pathname === ROUTES.home && !howItWorksActive && !faqActive;

  const handleSectionClick = (sectionId) => (e) => {
    if (pathname !== ROUTES.home) return;
    e.preventDefault();
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    navigate({ pathname: ROUTES.home, hash: `#${sectionId}` }, { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans">
      <ScrollToTop />
      <header className="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-blue-100">
        <div className="max-w-[1100px] mx-auto px-8 h-20 flex items-center justify-between gap-4">
          <BrandLink to={ROUTES.home} size="lg" />
          <nav aria-label="Main" className="hidden md:flex items-center gap-1">
            <Link
              to={ROUTES.home}
              className={linkClass({ isActive: homeActive })}
              aria-current={homeActive ? 'page' : undefined}
            >
              Home
            </Link>
            <Link
              to={`${ROUTES.home}#how-it-works`}
              onClick={handleSectionClick('how-it-works')}
              className={linkClass({ isActive: howItWorksActive })}
              aria-current={howItWorksActive ? 'page' : undefined}
            >
              How It Works
            </Link>
            <Link
              to={`${ROUTES.home}#faq`}
              onClick={handleSectionClick('faq')}
              className={linkClass({ isActive: faqActive })}
              aria-current={faqActive ? 'page' : undefined}
            >
              FAQ
            </Link>
          </nav>
          <div className="flex items-center gap-2">
            {signedIn ? (
              <>
                <Link to={ROUTES.appHome} className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg">
                  My dashboard
                </Link>
                <button type="button" onClick={() => setSignOutOpen(true)} className="px-3 py-2 text-xs font-semibold text-rose-600 hover:text-rose-700">
                  Sign out
                </button>
              </>
            ) : (
              <Link to={ROUTES.signIn} className="px-4 py-2 text-xs font-semibold text-blue-700 border border-blue-600 bg-white hover:bg-blue-50 rounded-lg">
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>
      <main className="flex-1">{children ?? <Outlet />}</main>
      <Footer />
      <SignOutConfirmDialog open={signOutOpen} onConfirm={signOut} onCancel={() => setSignOutOpen(false)} />
    </div>
  );
}
