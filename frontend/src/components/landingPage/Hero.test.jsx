import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSecretTaps } from '../../hooks/useSecretTap';
import { ROUTES } from '../../routes/paths';

vi.mock('../../auth/CurrentUserProvider', () => ({
  SESSION_STATUS: { LOADING: 'loading', SIGNED_OUT: 'signedOut', READY: 'ready', ERROR: 'error' },
  useCurrentUser: () => ({ status: 'signedOut', signOut: vi.fn(), user: null, role: null }),
}));

const { default: Hero } = await import('./Hero.jsx');
const { default: PublicLayout } = await import('../app/PublicLayout.jsx');

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function renderHero() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<Hero />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetSecretTaps();
  Element.prototype.scrollIntoView = vi.fn();
});

describe('landing page hero', () => {
  it('has no mascot, rings, help bubble or "Official Campus Lost & Found Portal" badge', () => {
    const { container } = renderHero();
    expect(screen.queryByAltText(/mascot/i)).toBeNull();
    expect(screen.queryByText(/need help/i)).toBeNull();
    expect(screen.queryByText(/official campus lost/i)).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.border-yellow-400')).toBeNull();
  });

  it('shows the headline, subtext and both buttons', () => {
    renderHero();
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('Lost something on campus?');
    expect(heading).toHaveTextContent("We'll help you find it.");
    expect(screen.getByText(/Search the official found items catalog, report lost belongings, and track your claims with Campus Security\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Report Lost Item' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Browse Item Catalog' })).toBeInTheDocument();
  });

  it('stacks headline, subtext, buttons, search and trending searches in that order', () => {
    renderHero();
    const before = (first, second) => Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
    const headline = screen.getByRole('heading', { level: 1 });
    const subtext = screen.getByText(/Search the official found items catalog/);
    const report = screen.getByRole('button', { name: 'Report Lost Item' });
    const browse = screen.getByRole('button', { name: 'Browse Item Catalog' });
    const search = screen.getByRole('textbox', { name: 'Search for lost items' });
    const trending = screen.getByText('Try searching for:');
    expect([before(headline, subtext), before(subtext, report), before(report, browse), before(browse, search), before(search, trending)]).toEqual([true, true, true, true, true]);
  });

  it('keeps the search button inside the search form and the field labelled', () => {
    renderHero();
    const form = screen.getByRole('textbox', { name: 'Search for lost items' }).closest('form');
    expect(form).toContainElement(screen.getByRole('button', { name: 'Search' }));
    expect(form).not.toContainElement(screen.getByRole('button', { name: 'Report Lost Item' }));
  });

  it('does not lay a full-width white overlay over the photo', () => {
    const { container } = renderHero();
    // The only readability layer is a left-side gradient; no flat white wash and no frosted panel.
    expect(container.querySelector('[class*="bg-white/80"], [class*="bg-white/85"], [class*="backdrop-blur"]')).toBeNull();
    expect(container.querySelector('.bg-gradient-to-r')).toBeNull(); // BrandedBackground's own full-width wash is switched off
    const layers = [...container.querySelectorAll('[aria-hidden="true"].pointer-events-none')].map((el) => el.className);
    // A flat white veil is allowed only below lg (text spans the full width there), never on desktop.
    for (const c of layers.filter((c) => /(^|\s)bg-white\//.test(c))) expect(c).toContain('lg:bg-transparent');
    // A 90deg (left to right) gradient that is fully transparent by 50% of the width: nothing over the right half.
    const gradient = layers.map((c) => c.match(/linear-gradient\(90deg,.*?rgba\(255,255,255,0\)_(\d+)%\)/)).find(Boolean);
    expect(gradient).toBeTruthy();
    expect(Number(gradient[1])).toBeLessThanOrEqual(50);
  });

  it('is a left-aligned column, not centred', () => {
    renderHero();
    expect(screen.getByRole('heading', { level: 1 }).closest('.text-left')).not.toBeNull();
    expect(document.querySelector('.text-center')).toBeNull();
  });

  it('searches for the typed term', async () => {
    const user = userEvent.setup();
    renderHero();
    await user.type(screen.getByRole('textbox', { name: 'Search for lost items' }), '  blue wallet ');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/browse-found-items?keyword=blue+wallet');
  });

  it('submits with Enter and warns instead of searching when the field is empty', async () => {
    const user = userEvent.setup();
    renderHero();
    await user.type(screen.getByRole('textbox', { name: 'Search for lost items' }), '{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(/enter a search term/i);
    expect(screen.queryByTestId('where')).toBeNull();
  });

  it('shows the trending searches as chips that each run a search', async () => {
    const user = userEvent.setup();
    renderHero();
    expect(screen.getByText('Try searching for:')).toBeInTheDocument();
    for (const term of ['AirPods', 'Water Bottle', 'Student Card', 'Calculator']) {
      expect(screen.getByRole('button', { name: term })).toBeInTheDocument();
    }
    await user.click(screen.getByRole('button', { name: 'Water Bottle' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/browse-found-items?keyword=Water+Bottle');
  });

  it('chips are reachable with the keyboard', async () => {
    const user = userEvent.setup();
    renderHero();
    const chip = screen.getByRole('button', { name: 'AirPods' });
    chip.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('where')).toHaveTextContent('keyword=AirPods');
  });

  it('opens the report form and the catalog from the buttons', async () => {
    const user = userEvent.setup();
    const { unmount } = renderHero();
    await user.click(screen.getByRole('button', { name: 'Report Lost Item' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/reports/new?type=missing');
    unmount();
    renderHero();
    await user.click(screen.getByRole('button', { name: 'Browse Item Catalog' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/catalog');
  });
});

describe('landing page logo', () => {
  function renderLanding() {
    return render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={<Hero />} />
          </Route>
          <Route path={ROUTES.adminLogin} element={<p>admin sign in page</p>} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('is still a normal link: four clicks stay on the landing page', async () => {
    renderLanding();
    const logo = screen.getAllByRole('link', { name: /campusretrieval/i })[0];
    for (let i = 0; i < 4; i += 1) await userEvent.click(logo);
    expect(screen.queryByText('admin sign in page')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('opens the administrator sign-in on the fifth rapid click', async () => {
    renderLanding();
    const logo = screen.getAllByRole('link', { name: /campusretrieval/i })[0];
    for (let i = 0; i < 5; i += 1) await userEvent.click(logo);
    expect(await screen.findByText('admin sign in page')).toBeInTheDocument();
  });
});

describe('public navigation', () => {
  function renderLanding(route = '/') {
    return render(
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route
              path="/"
              element={
                <>
                  <div id="how-it-works">How the process works</div>
                  <div id="faq">Frequently Asked Questions</div>
                </>
              }
            />
            <Route path="/how-it-works" element={<p>How It Works page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
  }

  it('highlights How It Works after clicking it, and Home after clicking Home', async () => {
    const user = userEvent.setup();
    renderLanding();
    const nav = within(screen.getByRole('navigation', { name: 'Main' }));
    const home = nav.getByRole('link', { name: 'Home' });
    const how = nav.getByRole('link', { name: 'How It Works' });

    expect(home).toHaveAttribute('aria-current', 'page');
    expect(home).toHaveClass('bg-blue-100');
    expect(how).not.toHaveAttribute('aria-current');

    await user.click(how);
    expect(how).toHaveAttribute('aria-current', 'page');
    expect(how).toHaveClass('bg-blue-100');
    expect(home).not.toHaveAttribute('aria-current');
    expect(home).not.toHaveClass('bg-blue-100');

    await user.click(home);
    expect(home).toHaveAttribute('aria-current', 'page');
    expect(how).not.toHaveAttribute('aria-current');
  });

  it('highlights How It Works on its standalone page', () => {
    renderLanding('/how-it-works');
    const nav = within(screen.getByRole('navigation', { name: 'Main' }));
    const how = nav.getByRole('link', { name: 'How It Works' });
    expect(how).toHaveAttribute('aria-current', 'page');
    expect(how).toHaveClass('bg-blue-100');
    expect(nav.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('shows an FAQ link that scrolls to the FAQ section and highlights it', async () => {
    const user = userEvent.setup();
    renderLanding();
    const nav = within(screen.getByRole('navigation', { name: 'Main' }));
    const faq = nav.getByRole('link', { name: 'FAQ' });
    expect(faq).toHaveAttribute('href', '/#faq');

    await user.click(faq);
    expect(faq).toHaveAttribute('aria-current', 'page');
    expect(faq).toHaveClass('bg-blue-100');
    expect(nav.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    expect(nav.getByRole('link', { name: 'How It Works' })).not.toHaveAttribute('aria-current');
  });

  it('has a phone navigation with the same links plus Browse, which follows the current section', async () => {
    const user = userEvent.setup();
    window.scrollTo = vi.fn();
    renderLanding();
    const nav = within(screen.getByRole('navigation', { name: 'Mobile' }));
    expect(nav.getAllByRole('link').map((link) => link.textContent)).toEqual(['Home', 'Browse', 'How It Works', 'FAQ']);
    expect(nav.getByRole('link', { name: 'Browse' })).toHaveAttribute('href', ROUTES.items);
    expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');

    window.scrollTo.mockClear();
    await user.click(nav.getByRole('link', { name: 'Home' }));
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });

    await user.click(nav.getByRole('link', { name: 'FAQ' }));
    expect(nav.getByRole('link', { name: 'FAQ' })).toHaveAttribute('aria-current', 'page');
    expect(nav.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });
});
