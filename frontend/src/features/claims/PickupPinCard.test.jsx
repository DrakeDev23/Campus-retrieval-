import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const status = vi.fn();
const issue = vi.fn();
vi.mock('../../api/services/pickupPinService', () => ({
  getPickupPinStatus: (...a) => status(...a),
  issuePickupPin: (...a) => issue(...a),
}));

const { default: PickupPinCard } = await import('./PickupPinCard.jsx');
const base = {
  claim_id: 'c',
  max_attempts: 5,
  issued_at: null,
  expires_at: null,
  locked_until: null,
  redeemed_at: null,
  attempts_remaining: null,
};
const active = { ...base, state: 'active', attempts_remaining: 5, issued_at: '2030-01-01T10:00:00Z', expires_at: '2030-01-04T10:00:00Z' };
const networkError = () => Object.assign(new Error('offline'), { status: 0 });

// Default react-query cache times (not the test helper's gcTime 0) so retention in the caches is observable.
function setup(props = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PickupPinCard claimId="c" {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { client, ...view };
}

const cacheDump = (client) =>
  JSON.stringify([
    client
      .getQueryCache()
      .getAll()
      .map((q) => q.state.data),
    client
      .getMutationCache()
      .getAll()
      .map((m) => [m.state.data, m.state.variables]),
  ]);

beforeEach(() => {
  status.mockReset();
  issue.mockReset();
});

describe('PickupPinCard', () => {
  it('shows the PIN once after it is generated and never from the status response', async () => {
    status.mockResolvedValue({ ...base, state: 'not_issued' });
    issue.mockResolvedValue({ ...active, pin: '582901', replaced_previous: false });
    const user = userEvent.setup();
    setup();
    expect(screen.queryByTestId('pickup-pin')).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Show my pickup PIN' }));
    expect(await screen.findByTestId('pickup-pin')).toHaveTextContent('582 901');
    expect(screen.getByText(/shown only once/)).toBeInTheDocument();
    expect(screen.getByText(/How pickup works/)).toBeInTheDocument();
    expect(screen.queryByText(/previous PIN no longer works/)).not.toBeInTheDocument();
  });

  it('never leaves the PIN in the query cache or the mutation cache', async () => {
    status.mockResolvedValue({ ...base, state: 'not_issued' });
    issue.mockResolvedValue({ ...active, pin: '582901', replaced_previous: false });
    const user = userEvent.setup();
    const { client, unmount } = setup();
    await user.click(await screen.findByRole('button', { name: 'Show my pickup PIN' }));
    expect(await screen.findByTestId('pickup-pin')).toBeInTheDocument();
    expect(cacheDump(client)).not.toContain('582901');
    unmount();
    expect(cacheDump(client)).not.toContain('582901');
    await waitFor(() => expect(client.getMutationCache().getAll()).toHaveLength(0));
  });

  it('shows a new PIN even while verification is locked, and says the old one is replaced', async () => {
    const locked = { ...active, state: 'locked', attempts_remaining: null, locked_until: '2030-01-01T10:00:30Z' };
    status.mockResolvedValue(locked);
    issue.mockResolvedValue({ ...locked, issued_at: '2030-01-01T10:00:10Z', pin: '246810', replaced_previous: true });
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('button', { name: /generate a new one/ }));
    await user.click(await screen.findByRole('button', { name: 'Generate new PIN' }));
    expect(await screen.findByTestId('pickup-pin')).toHaveTextContent('246 810');
    expect(screen.getByText(/previous PIN no longer works/)).toBeInTheDocument();
    expect(screen.getByText(/This PIN will work once the pause ends/)).toBeInTheDocument();
  });

  it('stops showing a PIN that another request replaced', async () => {
    status.mockResolvedValueOnce({ ...base, state: 'not_issued' });
    issue.mockResolvedValue({ ...active, pin: '582901', replaced_previous: false });
    const user = userEvent.setup();
    const { client } = setup();
    await user.click(await screen.findByRole('button', { name: 'Show my pickup PIN' }));
    expect(await screen.findByTestId('pickup-pin')).toBeInTheDocument();
    // another tab generated a newer PIN
    status.mockResolvedValue({ ...active, issued_at: '2030-01-01T10:05:00Z' });
    await client.invalidateQueries({ queryKey: ['pin', 'c'] });
    expect(await screen.findByText(/A newer PIN was generated/)).toBeInTheDocument();
    expect(screen.queryByTestId('pickup-pin')).not.toBeInTheDocument();
  });

  it('does not claim the PIN is usable when the response was lost', async () => {
    status.mockResolvedValue(active);
    issue.mockRejectedValue(networkError());
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('button', { name: /generate a new one/ }));
    await user.click(await screen.findByRole('button', { name: 'Generate new PIN' }));
    expect(await screen.findByText(/could not confirm whether a new PIN was created/)).toBeInTheDocument();
    expect(screen.queryByTestId('pickup-pin')).not.toBeInTheDocument();
    expect(screen.getByText(/cannot be shown again/)).toBeInTheDocument();
  });

  it('disables the generate button while a request is in flight', async () => {
    status.mockResolvedValue({ ...base, state: 'not_issued' });
    let resolve;
    issue.mockReturnValue(new Promise((r) => (resolve = r)));
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('button', { name: 'Show my pickup PIN' }));
    expect(await screen.findByRole('button', { name: 'Generating...' })).toBeDisabled();
    expect(issue).toHaveBeenCalledTimes(1);
    resolve({ ...active, pin: '582901', replaced_previous: false });
    await waitFor(() => expect(screen.getByTestId('pickup-pin')).toBeInTheDocument());
  });

  it('does not display a PIN that was issued earlier', async () => {
    status.mockResolvedValue(active);
    setup();
    expect(await screen.findByText(/cannot be shown again/)).toBeInTheDocument();
    expect(screen.queryByTestId('pickup-pin')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /generate a new one/ })).toBeInTheDocument();
  });

  it('shows the handed over state on a closed claim, with no actions', async () => {
    status.mockResolvedValue({ ...base, state: 'redeemed', redeemed_at: '2030-01-01T00:00:00Z' });
    setup({ claimStatus: 'closed' });
    expect(await screen.findByText(/Item handed over on/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(/How pickup works/)).not.toBeInTheDocument();
  });

  it('renders nothing for a closed claim that was handed over without a PIN', async () => {
    status.mockResolvedValue({ ...base, state: 'unavailable' });
    const { container } = setup({ claimStatus: 'closed' });
    await waitFor(() => expect(status).toHaveBeenCalled());
    await waitFor(() => expect(container.querySelector('section')).toBeNull());
  });
});
