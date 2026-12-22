import React from 'react';
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const listMyReports = vi.hoisted(() => vi.fn());
vi.mock('../../api/services/usersService', () => ({
  listMyReports,
}));

const { default: MyReportsList } = await import('./MyReportsList.jsx');

beforeEach(() => {
  listMyReports.mockReset();
});

describe('MyReportsList', () => {
  it('renders reports without Report lost or Report found buttons', async () => {
    listMyReports.mockResolvedValue({
      total: 1,
      items: [
        {
          id: 'rep-1',
          title: 'tumbler aws',
          report_type: 'missing',
          report_status: 'pending_review',
          reported_date: '2026-12-22',
        },
      ],
    });

    renderWithProviders(<MyReportsList />);

    expect(await screen.findByRole('link', { name: 'tumbler aws' })).toHaveAttribute('href', '/reports/rep-1');
    expect(screen.getByRole('link', { name: 'Manage item tumbler aws' })).toHaveAttribute('href', '/reports/rep-1');
    expect(screen.getByRole('link', { name: 'Manage item tumbler aws' })).toHaveTextContent('Manage item');
    expect(screen.queryByRole('link', { name: 'Report lost' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Report found' })).toBeNull();
  });

  it('renders a Manage item link for non-pending reports too', async () => {
    listMyReports.mockResolvedValue({
      total: 1,
      items: [
        {
          id: 'rep-2',
          title: 'Blue backpack',
          report_type: 'found',
          report_status: 'approved',
          reported_date: '2026-12-20',
        },
      ],
    });

    renderWithProviders(<MyReportsList />);

    const manageLink = await screen.findByRole('link', { name: 'Manage item Blue backpack' });
    expect(manageLink).toHaveAttribute('href', '/reports/rep-2');
    expect(manageLink).toHaveTextContent('Manage item');
    expect(screen.queryByRole('button', { name: /Cancel report/i })).toBeNull();
  });

  it('shows empty state without referencing removed header buttons', async () => {
    listMyReports.mockResolvedValue({ total: 0, items: [] });

    renderWithProviders(<MyReportsList />);

    expect(await screen.findByText("You haven't submitted any reports yet.")).toBeInTheDocument();
  });
});
