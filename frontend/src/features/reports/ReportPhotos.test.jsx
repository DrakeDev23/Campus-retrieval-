import React from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';
import { ApiError } from '../../api/errors';

const deletePhoto = vi.fn();
vi.mock('../../api/services/reportsService', () => ({ deleteReportPhoto: (...a) => deletePhoto(...a) }));
vi.mock('../items/PresignedImage', () => ({ default: ({ alt }) => <img alt={alt} /> }));

const { default: ReportPhotos } = await import('./ReportPhotos.jsx');

const report = (photos) => ({ id: 'r1', title: 'Blue bottle', photos });
const photo = (id, isPrimary = false) => ({ id, is_primary: isPrimary });
const refetch = vi.fn();

beforeEach(() => {
  deletePhoto.mockReset().mockResolvedValue(undefined);
  refetch.mockReset();
});

describe('ReportPhotos delete', () => {
  it('asks first, then deletes the chosen photo', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ReportPhotos report={report([photo('p1', true), photo('p2')])} refetchReport={refetch} canDelete />);
    await user.click(screen.getByRole('button', { name: 'Delete photo 2 of 2' }));
    expect(deletePhoto).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/removed from this report and from storage/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete photo' }));
    await waitFor(() => expect(deletePhoto).toHaveBeenCalledWith('r1', 'p2'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('warns that the next photo becomes the main one when the primary is deleted', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ReportPhotos report={report([photo('p1', true), photo('p2')])} refetchReport={refetch} canDelete />);
    await user.click(screen.getByRole('button', { name: 'Delete photo 1 of 2' }));
    expect(screen.getByText(/next photo becomes the main one/)).toBeInTheDocument();
  });

  it('cancel keeps the photo', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ReportPhotos report={report([photo('p1', true)])} refetchReport={refetch} canDelete />);
    await user.click(screen.getByRole('button', { name: 'Delete photo 1 of 1' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(deletePhoto).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the server refusal (report already decided) and keeps the dialog open', async () => {
    deletePhoto.mockRejectedValue(new ApiError({ status: 409, message: 'Only reports pending review can be changed (this one is approved).' }));
    const user = userEvent.setup();
    renderWithProviders(<ReportPhotos report={report([photo('p1', true)])} refetchReport={refetch} canDelete />);
    await user.click(screen.getByRole('button', { name: 'Delete photo 1 of 1' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete photo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/pending review/);
  });

  it('shows no delete button when the report cannot be changed', () => {
    renderWithProviders(<ReportPhotos report={report([photo('p1', true)])} refetchReport={refetch} />);
    expect(screen.getByRole('list', { name: 'Report photos' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull();
  });
});
