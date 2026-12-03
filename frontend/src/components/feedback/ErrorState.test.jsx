import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, NETWORK_ERROR_STATUS } from '../../api/errors.js';
import ErrorState from './ErrorState.jsx';

describe('ErrorState', () => {
  it('announces the problem as an alert and offers retry for transient errors', async () => {
    const retry = vi.fn();
    render(<ErrorState error={new ApiError({ status: 429 })} onRetry={retry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Too many requests');
    await userEvent.setup().click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(retry).toHaveBeenCalled();
  });

  it('does not offer retry for 403 and 404', () => {
    for (const status of [403, 404]) {
      const { unmount } = render(<ErrorState error={new ApiError({ status })} onRetry={() => {}} />);
      expect(screen.queryByRole('button')).toBeNull();
      unmount();
    }
  });

  it('shows the server message for conflicts and a connection message offline', () => {
    const { unmount } = render(<ErrorState error={new ApiError({ status: 409, message: 'Already claimed.' })} />);
    expect(screen.getByText('Already claimed.')).toBeInTheDocument();
    unmount();
    render(<ErrorState error={new ApiError({ status: NETWORK_ERROR_STATUS })} />);
    expect(screen.getByText('Connection problem')).toBeInTheDocument();
  });
});
