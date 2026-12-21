import React from 'react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { renderWithProviders } from '../../test/render.jsx';

function renderWithClient(ui) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return { client, ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>) };
}

const status = vi.fn();
const verify = vi.fn();
vi.mock('../../api/services/pickupPinService', () => ({
  getPickupPinStatus: (...a) => status(...a),
  verifyPickupPin: (...a) => verify(...a),
}));

const { default: VerifyPinForm } = await import('./VerifyPinForm.jsx');
const apiError = (statusCode, details) => Object.assign(new Error('x'), { status: statusCode, details });

beforeEach(() => {
  status.mockReset().mockResolvedValue({ claim_id: 'c', state: 'active', max_attempts: 5, attempts_remaining: 5 });
  verify.mockReset();
});

describe('VerifyPinForm', () => {
  it('only enables submit for six digits and reports success', async () => {
    verify.mockResolvedValue({});
    const onVerified = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<VerifyPinForm claimId="c" onVerified={onVerified} />);
    const submit = screen.getByRole('button', { name: /Verify PIN/ });
    await user.type(screen.getByLabelText(/pickup PIN/), '12345');
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText(/pickup PIN/), '6');
    await user.click(submit);
    expect(verify).toHaveBeenCalledWith('c', '123456');
    await waitFor(() => expect(onVerified).toHaveBeenCalled());
  });

  it('shows remaining attempts for an invalid PIN and clears the field', async () => {
    verify.mockRejectedValue(apiError(400, { reason: 'invalid_pin', attempts_remaining: 4 }));
    const user = userEvent.setup();
    renderWithProviders(<VerifyPinForm claimId="c" onVerified={vi.fn()} />);
    await user.type(screen.getByLabelText(/pickup PIN/), '000000');
    await user.click(screen.getByRole('button', { name: /Verify PIN/ }));
    expect(await screen.findByText(/Incorrect PIN. 4 attempts left/)).toBeInTheDocument();
    expect(screen.getByLabelText(/pickup PIN/)).toHaveValue('');
  });

  it('blocks input during a lockout', async () => {
    verify.mockRejectedValue(
      apiError(429, { reason: 'locked', retry_after_seconds: 30, locked_until: new Date(Date.now() + 30_000).toISOString() }),
    );
    const user = userEvent.setup();
    renderWithProviders(<VerifyPinForm claimId="c" onVerified={vi.fn()} />);
    await user.type(screen.getByLabelText(/pickup PIN/), '000000');
    await user.click(screen.getByRole('button', { name: /Verify PIN/ }));
    expect(await screen.findByText(/Locked for \d+ more second/)).toBeInTheDocument();
    expect(screen.getByLabelText(/pickup PIN/)).toBeDisabled();
    expect(screen.getByRole('button', { name: /Verify PIN/ })).toBeDisabled();
  });

  it('prevents repeated submission while a request is in flight', async () => {
    let resolve;
    verify.mockReturnValue(new Promise((r) => (resolve = r)));
    const user = userEvent.setup();
    renderWithProviders(<VerifyPinForm claimId="c" onVerified={vi.fn()} />);
    await user.type(screen.getByLabelText(/pickup PIN/), '123456');
    await user.click(screen.getByRole('button', { name: /Verify PIN/ }));
    expect(await screen.findByRole('button', { name: 'Verifying...' })).toBeDisabled();
    await user.keyboard('{Enter}');
    expect(verify).toHaveBeenCalledTimes(1);
    resolve({});
  });

  it('says when the student has not generated a PIN and updates once they have', async () => {
    status.mockResolvedValue({ claim_id: 'c', state: 'not_issued', max_attempts: 5 });
    const { client } = renderWithClient(<VerifyPinForm claimId="c" onVerified={vi.fn()} />);
    expect(await screen.findByText(/has not generated a PIN yet/)).toBeInTheDocument();
    status.mockResolvedValue({ claim_id: 'c', state: 'active', max_attempts: 5, attempts_remaining: 5 });
    await client.invalidateQueries({ queryKey: ['pin', 'c'] });
    await waitFor(() => expect(screen.queryByText(/has not generated a PIN yet/)).not.toBeInTheDocument());
    expect(screen.getByText(/Check the student/)).toBeInTheDocument();
  });

  it('unlocks the form and refreshes the server state when the lockout ends', async () => {
    const lockedUntil = new Date(Date.now() + 1200).toISOString();
    status.mockResolvedValue({ claim_id: 'c', state: 'locked', max_attempts: 5, locked_until: lockedUntil });
    renderWithProviders(<VerifyPinForm claimId="c" onVerified={vi.fn()} />);
    expect(await screen.findByText(/Locked for \d+ more second/)).toBeInTheDocument();
    expect(screen.getByLabelText(/pickup PIN/)).toBeDisabled();
    status.mockResolvedValue({ claim_id: 'c', state: 'active', max_attempts: 5, attempts_remaining: 5 });
    await waitFor(() => expect(screen.getByLabelText(/pickup PIN/)).toBeEnabled(), { timeout: 4000 });
    expect(status.mock.calls.length).toBeGreaterThan(1); // it asked the server again instead of trusting stale data
    expect(screen.queryByText(/Locked for/)).not.toBeInTheDocument();
  });
});
