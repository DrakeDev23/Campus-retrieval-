import React from 'react';
import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const claims = vi.fn();
const notes = vi.fn();
vi.mock('../../api/services/usersService', () => ({ listMyClaims: (...a) => claims(...a) }));
vi.mock('../../api/services/notificationsService', () => ({ listNotifications: (...a) => notes(...a) }));

const { default: MyClaimsList } = await import('./MyClaimsList.jsx');

const claim = (id, title) => ({ id, item_id: `i-${id}`, claim_status: 'pending_review', submitted_at: '2026-01-01T00:00:00Z', item: { title } });

beforeEach(() => {
  claims.mockReset();
  notes.mockReset();
});

describe('MyClaimsList unread badges', () => {
  it('flags only the claims that have unread staff messages', async () => {
    claims.mockResolvedValue({ items: [claim('a', 'Umbrella'), claim('b', 'Scarf')], page: 1, page_size: 5, total: 2 });
    notes.mockResolvedValue({ unread_count: 2, items: [{ claim_id: 'b', item_id: 'i-b', item_title: 'Scarf', unread_count: 2, latest_message_at: '2026-01-02T00:00:00Z' }] });
    renderWithProviders(<MyClaimsList />);
    const scarf = (await screen.findByText('Scarf')).closest('li');
    expect(await within(scarf).findByText('2 new messages')).toBeInTheDocument();
    const umbrella = screen.getByText('Umbrella').closest('li');
    expect(within(umbrella).queryByText(/new message/)).toBeNull();
  });
});
