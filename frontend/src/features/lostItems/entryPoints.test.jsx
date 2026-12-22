import React from 'react';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';
import { NAVIGATION } from '../../routes/navigation';

vi.mock('../../auth/CurrentUserProvider', () => ({
  useCurrentUser: () => ({ user: { id: 'me', first_name: 'Sam', email: 's@campus.edu' }, role: 'student', isStudent: true, isAdmin: false }),
}));

const { default: ReportFormPage } = await import('../reports/ReportFormPage.jsx');
const { default: QuickActions } = await import('../home/QuickActions.jsx');
const { default: WelcomeBanner } = await import('../home/WelcomeBanner.jsx');

describe('lost-item entry points', () => {
  it('sends the old missing-report link to the Lost Items form', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/reports/new" element={<ReportFormPage />} />
        <Route path="/lost-items/new" element={<p>lost form</p>} />
      </Routes>,
      { route: '/reports/new?type=missing' },
    );
    expect(await screen.findByText('lost form')).toBeInTheDocument();
  });

  it('keeps /reports/new a found-item form with no lost-item toggle', () => {
    renderWithProviders(<ReportFormPage />, { route: '/reports/new' });
    expect(screen.getByRole('heading', { name: 'Report a found item' })).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByRole('link', { name: 'Report a lost item' })).toHaveAttribute('href', '/lost-items/new');
  });

  it('points the home quick action at the Lost Items and Found Item forms without duplicating them in the banner', () => {
    renderWithProviders(
      <>
        <QuickActions />
        <WelcomeBanner />
      </>,
    );
    expect(screen.getByRole('link', { name: /report lost item/i })).toHaveAttribute('href', '/lost-items/new');
    expect(screen.getByRole('link', { name: /report found item/i })).toHaveAttribute('href', '/reports/new?type=found');
    expect(screen.queryByRole('link', { name: /^report lost$/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /^report found$/i })).toBeNull();
  });

  it('has Lost items navigation for students and administrators', () => {
    expect(NAVIGATION.student.find((l) => l.label === 'Lost items')?.to).toBe('/lost-items');
    expect(NAVIGATION.administrator.find((l) => l.label === 'Lost items')?.to).toBe('/admin/lost-items');
    expect(NAVIGATION.student.some((l) => l.to.includes('type=missing'))).toBe(false);
  });
});
