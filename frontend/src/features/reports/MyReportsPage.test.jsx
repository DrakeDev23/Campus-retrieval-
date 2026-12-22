import React from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const listMyReports = vi.hoisted(() => vi.fn());
const listMyLostItems = vi.hoisted(() => vi.fn());
vi.mock('../../api/services/usersService', () => ({ listMyReports }));
vi.mock('../../api/services/lostItemsService', () => ({ listMyLostItems }));
vi.mock('../../api/services/reportsService', () => ({ cancelReport: vi.fn() }));

const { default: MyReportsPage } = await import('./MyReportsPage.jsx');

beforeEach(() => {
  listMyReports.mockReset();
  listMyLostItems.mockReset();
});

describe('MyReportsPage', () => {
  it('asks the user to choose found or lost reports before loading lists, then switches between them', async () => {
    const user = userEvent.setup();
    listMyReports.mockResolvedValue({
      total: 1,
      items: [
        {
          id: 'rep-1',
          title: 'Found navy bag',
          report_type: 'found',
          report_status: 'approved',
          reported_date: '2026-12-20',
        },
      ],
    });
    listMyLostItems.mockResolvedValue({
      total: 1,
      items: [
        {
          id: 'lost-1',
          title: 'Tumbler AWS black',
          category: 'bottles',
          description: 'Black tumbler.',
          last_known_location: 'Athletic Gymnasium',
          date_lost: '2026-12-23',
          status: 'open',
          created_at: '2026-12-23T00:00:00Z',
          updated_at: '2026-12-23T00:00:00Z',
          is_mine: true,
          photo: null,
        },
      ],
      page: 1,
      page_size: 5,
    });

    renderWithProviders(<MyReportsPage />);

    expect(screen.getByRole('heading', { name: 'Choose which reports to view' })).toBeInTheDocument();
    expect(listMyReports).not.toHaveBeenCalled();
    expect(listMyLostItems).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Found reports/i }));
    expect(await screen.findByRole('link', { name: 'Found navy bag' })).toHaveAttribute('href', '/reports/rep-1');
    expect(screen.queryByRole('link', { name: 'Tumbler AWS black' })).toBeNull();

    await user.click(screen.getByRole('tab', { name: 'Lost reports' }));
    expect(await screen.findByRole('link', { name: 'Tumbler AWS black' })).toHaveAttribute('href', '/lost-items/lost-1');
    expect(screen.queryByRole('link', { name: 'Found navy bag' })).toBeNull();
  });
});
