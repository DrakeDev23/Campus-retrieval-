import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetSecretTaps } from '../../hooks/useSecretTap';
import { ROUTES } from '../../routes/paths';
import BrandLink from './BrandLink';

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<><p>landing page</p><BrandLink to="/" /></>} />
        <Route path={ROUTES.signIn} element={<><p>student sign in</p><BrandLink to="/" /></>} />
        <Route path={ROUTES.adminLogin} element={<p>admin sign in page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('BrandLink', () => {
  beforeEach(() => resetSecretTaps());

  it('is a normal link: one click goes to the landing page', async () => {
    renderAt(ROUTES.signIn);
    await userEvent.click(screen.getByRole('link', { name: /campusretrieval/i }));
    expect(screen.getByText('landing page')).toBeInTheDocument();
  });

  it('opts out of double-tap zoom so rapid taps on a phone count as taps', () => {
    renderAt('/');
    expect(screen.getByRole('link', { name: /campusretrieval/i })).toHaveClass('touch-manipulation');
  });

  it('shows no visible hint of the administrator page', () => {
    renderAt('/');
    expect(screen.queryByText(/admin/i)).toBeNull();
    expect(screen.getByRole('link', { name: /campusretrieval/i })).toHaveAttribute('href', '/');
  });

  it('opens the administrator sign-in on the 5th rapid click, even though the logo navigates away in between', async () => {
    renderAt(ROUTES.signIn);
    for (let i = 0; i < 4; i += 1) await userEvent.click(screen.getByRole('link', { name: /campusretrieval/i }));
    expect(screen.getByText('landing page')).toBeInTheDocument(); // 4 clicks: still the normal behaviour
    expect(screen.queryByText('admin sign in page')).toBeNull();
    await userEvent.click(screen.getByRole('link', { name: /campusretrieval/i }));
    expect(screen.getByText('admin sign in page')).toBeInTheDocument();
  });
});
