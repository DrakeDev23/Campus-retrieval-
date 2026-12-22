import React from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';
import { ApiError } from '../../api/errors';

const scan = vi.fn();
const confirm = vi.fn();
vi.mock('../../api/services/handoverService', () => ({
  scanHandover: (...a) => scan(...a),
  confirmHandover: (...a) => confirm(...a),
}));
vi.mock('./QrCameraScanner', () => ({
  default: ({ onCode, onError }) => (
    <div>
      <button type="button" onClick={() => onCode('CLF2.from-camera.1.sig')}>
        fake camera reads a code
      </button>
      <button type="button" onClick={() => onError(new Error('denied'))}>
        fake camera fails
      </button>
    </div>
  ),
}));

const { default: ScanHandover } = await import('./ScanHandover.jsx');

const TOKEN = 'CLF2.abcdefghijklmnop.1893456000.c2lnbmF0dXJl';
const result = {
  token_id: 't1',
  claim_id: 'claim-1',
  claim_status: 'approved',
  expires_at: '2030-01-01T00:00:00Z',
  item: { id: 'i1', title: 'Dell laptop', category: 'electronics', location_found_or_lost: 'canteen' },
  claimant: { id: 'u1', first_name: 'Del', last_name: 'Noval', email: 'del@campus.edu', student_id: '2024000111' },
};
const apiError = (status, message) => new ApiError({ status, message, details: { reason: 'refused' } });

function mediaDevices(available) {
  Object.defineProperty(navigator, 'mediaDevices', { value: available ? { getUserMedia: vi.fn() } : undefined, configurable: true });
}

beforeEach(() => {
  scan.mockReset();
  confirm.mockReset();
  mediaDevices(true);
});

describe('ScanHandover', () => {
  it('scanning only looks the claim up: nothing is released until the ID check and confirmation', async () => {
    scan.mockResolvedValue(result);
    confirm.mockResolvedValue({ item_status: 'resolved' });
    const onDone = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<ScanHandover onDone={onDone} />);

    // a handheld scanner types the code into the focused field and presses Enter
    expect(screen.getByLabelText('QR code')).toHaveFocus();
    await user.type(screen.getByLabelText('QR code'), `${TOKEN}{Enter}`);
    expect(scan).toHaveBeenCalledWith(TOKEN);

    const review = await screen.findByLabelText('Review claim before handover');
    expect(within(review).getByText('Dell laptop')).toBeInTheDocument();
    expect(within(review).getByText('Del Noval')).toBeInTheDocument();
    expect(within(review).getByText('2024000111')).toBeInTheDocument();
    expect(within(review).getByText(/Nothing has been released yet/)).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByText(TOKEN)).toBeNull(); // the code is never displayed

    const button = screen.getByRole('button', { name: 'Confirm handover' });
    expect(button).toBeDisabled(); // needs the physical ID check
    await user.click(button);
    expect(confirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole('checkbox', { name: /checked the student's physical ID/ }));
    expect(button).toBeEnabled();
    await user.click(button);
    expect(confirm).toHaveBeenCalledWith('claim-1', { token: TOKEN, idVerified: true });
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('Dell laptop'));
    expect(await screen.findByLabelText('QR code')).toBeInTheDocument(); // ready for the next student
  });

  it('shows "Not on file" when the claimant has no student ID', async () => {
    scan.mockResolvedValue({ ...result, claimant: { ...result.claimant, student_id: null } });
    const user = userEvent.setup();
    renderWithProviders(<ScanHandover onDone={vi.fn()} />);
    await user.type(screen.getByLabelText('QR code'), `${TOKEN}{Enter}`);
    expect(await screen.findByText('Not on file')).toBeInTheDocument();
  });

  it.each([
    [410, 'This QR code has expired. Staff must send a new one.'],
    [409, 'This QR code was replaced or cancelled. Ask the student for the newest one.'],
    [400, 'This QR code is not valid.'],
  ])('rejects a %s code with a clear message and no review panel', async (status, message) => {
    scan.mockRejectedValue(apiError(status, message));
    const user = userEvent.setup();
    renderWithProviders(<ScanHandover onDone={vi.fn()} />);
    await user.type(screen.getByLabelText('QR code'), `${TOKEN}{Enter}`);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByLabelText('Review claim before handover')).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('cancel returns to scanning without confirming', async () => {
    scan.mockResolvedValue(result);
    const user = userEvent.setup();
    renderWithProviders(<ScanHandover onDone={vi.fn()} />);
    await user.type(screen.getByLabelText('QR code'), `${TOKEN}{Enter}`);
    await screen.findByLabelText('Review claim before handover');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByLabelText('QR code')).toHaveValue('');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('a code rejected at confirmation (already used) shows the reason and does not complete', async () => {
    scan.mockResolvedValue(result);
    confirm.mockRejectedValue(apiError(409, 'This QR code was already used. The item was handed over.'));
    const onDone = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<ScanHandover onDone={onDone} />);
    await user.type(screen.getByLabelText('QR code'), `${TOKEN}{Enter}`);
    await user.click(await screen.findByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Confirm handover' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already used');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('reads a code from the camera and looks it up the same way', async () => {
    scan.mockResolvedValue(result);
    const user = userEvent.setup();
    renderWithProviders(<ScanHandover onDone={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Scan with camera' }));
    await user.click(await screen.findByRole('button', { name: 'fake camera reads a code' }));
    expect(scan).toHaveBeenCalledWith('CLF2.from-camera.1.sig');
    expect(await screen.findByLabelText('Review claim before handover')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'fake camera reads a code' })).toBeNull(); // camera stops after a read
  });

  it('explains a camera failure and keeps the handheld option', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ScanHandover onDone={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Scan with camera' }));
    await user.click(await screen.findByRole('button', { name: 'fake camera fails' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/camera could not be started/i);
    expect(screen.getByLabelText('QR code')).toBeInTheDocument();
  });

  it('without a camera or HTTPS it offers only the scanner and paste', () => {
    mediaDevices(false);
    renderWithProviders(<ScanHandover onDone={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Scan with camera' })).toBeNull();
    expect(screen.getByText(/needs a secure \(HTTPS\) connection/)).toBeInTheDocument();
    expect(screen.getByLabelText('QR code')).toBeInTheDocument();
  });
});
