import React from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const listMyReports = vi.hoisted(() => vi.fn());
const cancelReport = vi.hoisted(() => vi.fn());
vi.mock('../../api/services/usersService', () => ({
  listMyReports,
}));
vi.mock('../../api/services/reportsService', () => ({
  cancelReport,
}));

const { default: MyReportsList } = await import('./MyReportsList.jsx');

beforeEach(() => {
  listMyReports.mockReset();
  cancelReport.mockReset();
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

    expect(await screen.findByText("You haven't reported any found items yet.")).toBeInTheDocument();
  });

  it('deletes a pending report when the user confirms cancellation', async () => {
    const user = userEvent.setup();
    listMyReports
      .mockResolvedValueOnce({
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
      })
      .mockResolvedValueOnce({ total: 0, items: [] });
    cancelReport.mockResolvedValue({ id: 'rep-1', report_status: 'cancelled' });

    renderWithProviders(<MyReportsList />);

    await user.click(await screen.findByRole('button', { name: 'Cancel report tumbler aws' }));
    const dialog = screen.getByRole('dialog', { name: 'Cancel and delete this report?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete report' }));

    expect(cancelReport).toHaveBeenCalledWith('rep-1');
    expect(await screen.findByText("You haven't reported any found items yet.")).toBeInTheDocument();
  });

  it('paginates after 5 reports', async () => {
    const user = userEvent.setup();
    const makeItem = (i) => ({
      id: `rep-${i}`,
      title: `Report ${i}`,
      report_type: 'found',
      report_status: 'pending_review',
      reported_date: '2026-12-22',
    });
    listMyReports
      .mockResolvedValueOnce({
        total: 6,
        items: [1, 2, 3, 4, 5].map(makeItem),
      })
      .mockResolvedValueOnce({
        total: 6,
        items: [makeItem(6)],
      });

    renderWithProviders(<MyReportsList />);

    expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByRole('link', { name: 'Report 6' })).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(listMyReports).toHaveBeenLastCalledWith({ page: 2, pageSize: 5 }, expect.any(Object));
  });
});
