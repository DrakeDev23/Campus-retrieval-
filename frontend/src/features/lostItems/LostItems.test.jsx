import React from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render.jsx';

const session = vi.hoisted(() => ({ current: null }));
vi.mock('../../auth/CurrentUserProvider', () => ({ useCurrentUser: () => session.current }));

const api = vi.hoisted(() => ({
  listLostItems: vi.fn(),
  listMyLostItems: vi.fn(),
  getLostItem: vi.fn(),
  createLostItem: vi.fn(),
  closeLostItem: vi.fn(),
  setLostItemStatus: vi.fn(),
  updateLostItem: vi.fn(),
  replaceLostItemPhoto: vi.fn(),
  removeLostItemPhoto: vi.fn(),
  listLostItemMessages: vi.fn(),
  sendLostItemMessage: vi.fn(),
}));
vi.mock('../../api/services/lostItemsService', () => api);
vi.mock('../../api/services/itemsService', () => ({ listItems: () => Promise.resolve({ items: [{ id: 'f1', title: 'Found navy bag', category: 'bags', location_found_or_lost: 'Library' }], total: 1 }) }));

const { default: LostItemsPage } = await import('./LostItemsPage.jsx');
const { default: LostItemFormPage } = await import('./LostItemFormPage.jsx');
const { default: LostItemDetailPage } = await import('./LostItemDetailPage.jsx');
const { default: AdminLostItemPage } = await import('./AdminLostItemPage.jsx');
const { default: AdminLostItemsPage } = await import('./AdminLostItemsPage.jsx');

const report = (over = {}) => ({
  id: 'l1',
  title: 'Navy backpack',
  category: 'bags',
  description: 'With a red zipper pull',
  last_known_location: 'University Library',
  date_lost: '2026-01-10',
  status: 'open',
  created_at: '2026-01-11T00:00:00Z',
  updated_at: '2026-01-11T00:00:00Z',
  is_mine: false,
  photo: null,
  ...over,
});

const student = { user: { id: 'me' }, role: 'student', isStudent: true, isAdmin: false };
const admin = { user: { id: 'adm' }, role: 'administrator', isStudent: false, isAdmin: true };

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  api.listLostItemMessages.mockResolvedValue([]);
  session.current = student;
});

describe('LostItemsPage', () => {
  it('has Report Lost Item as the primary action and View Details, never Claim Item, on cards', async () => {
    api.listLostItems.mockResolvedValue({ items: [report(), report({ id: 'l2', title: 'Blue umbrella', is_mine: true })], total: 2, page: 1, page_size: 12 });
    renderWithProviders(<LostItemsPage />, { route: '/lost-items' });
    expect(await screen.findByText('Navy backpack')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Report Lost Item' })).toHaveAttribute('href', '/lost-items/new');
    const details = screen.getAllByRole('link', { name: /view details/i });
    expect(details).toHaveLength(2);
    expect(details[0]).toHaveAttribute('href', '/lost-items/l1');
    expect(screen.queryByText(/claim/i, { selector: 'a, button' })).toBeNull();
    expect(screen.getByText('Your report')).toBeInTheDocument();
  });

  it('shows an empty state with a way to report', async () => {
    api.listLostItems.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 12 });
    renderWithProviders(<LostItemsPage />, { route: '/lost-items' });
    expect(await screen.findByText('No lost items right now')).toBeInTheDocument();
  });

  it('shows an error state that can retry', async () => {
    api.listLostItems.mockRejectedValueOnce(Object.assign(new Error('boom'), { status: 500 })).mockResolvedValue({ items: [], total: 0, page: 1, page_size: 12 });
    renderWithProviders(<LostItemsPage />, { route: '/lost-items' });
    const retry = await screen.findByRole('button', { name: /try again|retry/i });
    await userEvent.setup().click(retry);
    expect(await screen.findByText('No lost items right now')).toBeInTheDocument();
  });

  it('lists the student\'s own reports with their status on the My reports tab', async () => {
    api.listMyLostItems.mockResolvedValue({ items: [report({ is_mine: true, status: 'potential_match' })], total: 1, page: 1, page_size: 6 });
    renderWithProviders(<LostItemsPage />, { route: '/lost-items?tab=mine' });
    expect(await screen.findByText('Navy backpack')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Status: Potential match' })).toBeInTheDocument();
    expect(api.listLostItems).not.toHaveBeenCalled();
  });

  it('lets anonymous visitors browse the public reports without the personal tab or auth-only calls', async () => {
    session.current = { user: null, role: null, isStudent: false, isAdmin: false };
    api.listLostItems.mockResolvedValue({ items: [report()], total: 1, page: 1, page_size: 6 });
    renderWithProviders(<LostItemsPage />, { route: '/lost-items?tab=mine' });
    expect(await screen.findByText('Navy backpack')).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(api.listLostItems).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 6 }), expect.any(Object));
    expect(api.listMyLostItems).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Back to catalog' })).toHaveAttribute('href', '/catalog');
  });

  it('paginates after 6 lost items', async () => {
    const user = userEvent.setup();
    api.listLostItems
      .mockResolvedValueOnce({
        items: [1, 2, 3, 4, 5, 6].map((i) => report({ id: `l${i}`, title: `Lost item ${i}` })),
        total: 7,
        page: 1,
        page_size: 6,
      })
      .mockResolvedValueOnce({
        items: [report({ id: 'l7', title: 'Lost item 7' })],
        total: 7,
        page: 2,
        page_size: 6,
      });
    renderWithProviders(<LostItemsPage />, { route: '/lost-items' });
    expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Lost item 7')).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(api.listLostItems).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, pageSize: 6 }), expect.any(Object));
  });
});

describe('LostItemFormPage', () => {
  it('blocks submission and shows field errors when required fields are empty', async () => {
    renderWithProviders(<LostItemFormPage />, { route: '/lost-items/new' });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Submit report' }));
    expect(await screen.findByText('Enter a short name for the item.')).toBeInTheDocument();
    expect(screen.getByText('Choose a category.')).toBeInTheDocument();
    expect(api.createLostItem).not.toHaveBeenCalled();
  });

  it('submits a valid report and goes to its page', async () => {
    api.createLostItem.mockResolvedValue(report({ is_mine: true }));
    api.getLostItem.mockResolvedValue(report({ is_mine: true }));
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/lost-items/new" element={<LostItemFormPage />} />
        <Route path="/lost-items/:lostItemId" element={<LostItemDetailPage />} />
      </Routes>,
      { route: '/lost-items/new' },
    );
    await user.type(screen.getByLabelText(/item name/i), 'Navy backpack');
    await user.selectOptions(screen.getByLabelText(/category/i), 'bags');
    await user.type(screen.getByLabelText(/^description/i), 'With a red zipper pull');
    await user.type(screen.getByLabelText(/last known location/i), 'University Library');
    await user.click(screen.getByRole('button', { name: 'Submit report' }));
    await waitFor(() => expect(api.createLostItem).toHaveBeenCalled());
    expect(api.createLostItem.mock.calls[0][0]).toMatchObject({
      title: 'Navy backpack',
      category: 'bags',
      lastKnownLocation: 'University Library',
      identifyingDetails: '',
    });
    expect(await screen.findByText(/Lost item reported/)).toBeInTheDocument();
  });

  it('shows server-side field errors', async () => {
    api.createLostItem.mockRejectedValue(Object.assign(new Error('Invalid'), { status: 422, details: { fields: [{ field: 'title', message: 'must be at most 255 characters' }] } }));
    const user = userEvent.setup();
    renderWithProviders(<LostItemFormPage />, { route: '/lost-items/new' });
    await user.type(screen.getByLabelText(/item name/i), 'x');
    await user.selectOptions(screen.getByLabelText(/category/i), 'bags');
    await user.type(screen.getByLabelText(/^description/i), 'd');
    await user.type(screen.getByLabelText(/last known location/i), 'l');
    await user.click(screen.getByRole('button', { name: 'Submit report' }));
    expect(await screen.findByText('must be at most 255 characters')).toBeInTheDocument();
  });

  it('shows a server-side date error on the date field', async () => {
    api.createLostItem.mockRejectedValue(
      Object.assign(new Error('date_lost cannot be in the future'), {
        status: 422,
        details: { fields: [{ field: 'date_lost', message: 'date_lost cannot be in the future' }] },
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<LostItemFormPage />, { route: '/lost-items/new' });
    await user.type(screen.getByLabelText(/item name/i), 'Navy backpack');
    await user.selectOptions(screen.getByLabelText(/category/i), 'bags');
    await user.type(screen.getByLabelText(/^description/i), 'd');
    await user.type(screen.getByLabelText(/last known location/i), 'l');
    await user.click(screen.getByRole('button', { name: 'Submit report' }));
    expect(await screen.findByText('date_lost cannot be in the future')).toBeInTheDocument();
    expect(screen.getByLabelText(/date lost/i)).toHaveAttribute('aria-invalid', 'true');
  });
});

const renderDetail = (Page, route) =>
  renderWithProviders(
    <Routes>
      <Route path="/lost-items/:lostItemId" element={<Page />} />
      <Route path="/admin/lost-items/:lostItemId" element={<Page />} />
      <Route path="/admin/lost-items" element={<p>admin list</p>} />
    </Routes>,
    { route },
  );

describe('LostItemDetailPage', () => {
  it('offers no claim and no edit controls on another student\'s report, only the found-item route', async () => {
    api.getLostItem.mockResolvedValue(report());
    renderDetail(LostItemDetailPage, '/lost-items/l1');
    expect(await screen.findByRole('heading', { name: 'Navy backpack' })).toBeInTheDocument();
    expect(screen.queryByText(/claim/i, { selector: 'a, button' })).toBeNull();
    expect(screen.queryByRole('button', { name: /edit details|close report/i })).toBeNull();
    expect(screen.queryByText(/identifying details/i)).toBeNull();
    expect(screen.getByRole('link', { name: 'Report a found item' })).toHaveAttribute('href', '/reports/new?type=found');
    expect(api.listLostItemMessages).not.toHaveBeenCalled();
  });

  it('lets the owner edit and close an open report and shows private details', async () => {
    api.getLostItem.mockResolvedValue(report({ is_mine: true, identifying_details: 'Fox keychain' }));
    renderDetail(LostItemDetailPage, '/lost-items/l1');
    expect(await screen.findByText('Fox keychain')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit details' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close report' })).toBeInTheDocument();
  });

  it('makes a recovered report read-only for the owner', async () => {
    api.getLostItem.mockResolvedValue(report({ is_mine: true, status: 'recovered' }));
    renderDetail(LostItemDetailPage, '/lost-items/l1');
    expect(await screen.findByRole('heading', { name: 'Navy backpack' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit details|close report|upload photo/i })).toBeNull();
    expect(await screen.findByText('This report is closed, so new messages cannot be sent.')).toBeInTheDocument();
  });

  it('keeps a potential-match report uneditable and tells the owner what happens next', async () => {
    api.getLostItem.mockResolvedValue(report({ is_mine: true, status: 'potential_match' }));
    renderDetail(LostItemDetailPage, '/lost-items/l1');
    expect(await screen.findByText(/Nothing is decided until staff verify/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit details' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close report' })).toBeInTheDocument();
  });

  it('shows public report details to anonymous visitors and invites them to hand in a found item', async () => {
    session.current = { user: null, role: null, isStudent: false, isAdmin: false };
    api.getLostItem.mockResolvedValue(report());
    renderDetail(LostItemDetailPage, '/lost-items/l1');
    expect(await screen.findByText('Navy backpack')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Report a found item' })).toHaveAttribute('href', '/reports/new?type=found');
    expect(screen.queryByText('Your report')).toBeNull();
  });

  it('shows a not-found state for a report that is not visible', async () => {
    api.getLostItem.mockRejectedValue(Object.assign(new Error('nf'), { status: 404 }));
    renderDetail(LostItemDetailPage, '/lost-items/zzz');
    expect(await screen.findByText('Report not found')).toBeInTheDocument();
  });

  it('sends administrators to the admin page', async () => {
    session.current = admin;
    api.getLostItem.mockResolvedValue(report({ reporter_id: 'u1', reporter: { email: 'a@b.c' } }));
    renderWithProviders(
      <Routes>
        <Route path="/lost-items/:lostItemId" element={<LostItemDetailPage />} />
        <Route path="/admin/lost-items/:lostItemId" element={<p>admin page</p>} />
      </Routes>,
      { route: '/lost-items/l1' },
    );
    expect(await screen.findByText('admin page')).toBeInTheDocument();
  });
});

describe('AdminLostItemPage', () => {
  const adminReport = (over = {}) =>
    report({ reporter_id: 'u1', reporter: { first_name: 'Alice', email: 'alice@campus.edu', student_id: '2024' }, identifying_details: 'Fox keychain', matched_item: null, status_note: null, ...over });

  it('shows reporter details and identifying details to the admin', async () => {
    session.current = admin;
    api.getLostItem.mockResolvedValue(adminReport());
    renderDetail(AdminLostItemPage, '/admin/lost-items/l1');
    expect(await screen.findByText('alice@campus.edu', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Fox keychain')).toBeInTheDocument();
  });

  it('needs a note before recovered and a chosen item before potential match', async () => {
    session.current = admin;
    api.getLostItem.mockResolvedValue(adminReport());
    renderDetail(AdminLostItemPage, '/admin/lost-items/l1');
    const recovered = await screen.findByRole('button', { name: 'Mark as recovered' });
    expect(recovered).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mark as potential match' })).toBeDisabled();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/note \(required/i), 'ID checked');
    expect(recovered).toBeEnabled();
    await user.click(await screen.findByRole('radio', { name: /found navy bag/i }));
    expect(screen.getByRole('button', { name: 'Mark as potential match' })).toBeEnabled();
  });

  it('marks a potential match with the chosen found item and no claim', async () => {
    session.current = admin;
    api.getLostItem.mockResolvedValue(adminReport());
    const updated = adminReport({ status: 'potential_match', matched_item: { id: 'f1', title: 'Found navy bag', item_status: 'active' } });
    api.setLostItemStatus.mockImplementation(async () => {
      api.getLostItem.mockResolvedValue(updated); // what the refetch after the change returns
      return updated;
    });
    renderDetail(AdminLostItemPage, '/admin/lost-items/l1');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('radio', { name: /found navy bag/i }));
    await user.click(screen.getByRole('button', { name: 'Mark as potential match' }));
    await waitFor(() => expect(api.setLostItemStatus).toHaveBeenCalledWith('l1', { status: 'potential_match', matchedItemId: 'f1', note: undefined }));
    expect(await screen.findByText(/Marked as a potential match/)).toBeInTheDocument();
    expect(await screen.findByText(/does not claim or reserve it/)).toBeInTheDocument();
  });

  it('confirms before recovering', async () => {
    session.current = admin;
    api.getLostItem.mockResolvedValue(adminReport());
    api.setLostItemStatus.mockResolvedValue(adminReport({ status: 'recovered' }));
    renderDetail(AdminLostItemPage, '/admin/lost-items/l1');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/note \(required/i), 'ID checked');
    await user.click(screen.getByRole('button', { name: 'Mark as recovered' }));
    expect(api.setLostItemStatus).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Mark recovered' }));
    await waitFor(() => expect(api.setLostItemStatus).toHaveBeenCalledWith('l1', { status: 'recovered', matchedItemId: undefined, note: 'ID checked' }));
  });

  it('is read-only once recovered or closed', async () => {
    session.current = admin;
    api.getLostItem.mockResolvedValue(adminReport({ status: 'closed' }));
    renderDetail(AdminLostItemPage, '/admin/lost-items/l1');
    expect(await screen.findByText(/final and read-only/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /mark as/i })).toBeNull();
  });

  it('does not let an admin act on their own report', async () => {
    session.current = admin;
    api.getLostItem.mockResolvedValue(adminReport({ reporter_id: 'adm' }));
    renderDetail(AdminLostItemPage, '/admin/lost-items/l1');
    expect(await screen.findByText(/cannot change the status of your own report/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /mark as/i })).toBeNull();
  });
});

describe('AdminLostItemsPage', () => {
  it('lists all reports with reporter and status and supports an empty filtered state', async () => {
    session.current = admin;
    api.listLostItems.mockResolvedValueOnce({
      items: [{ ...report(), reporter: { first_name: 'Alice', email: 'alice@campus.edu' } }],
      total: 1,
      page: 1,
      page_size: 15,
    });
    renderWithProviders(<AdminLostItemsPage />, { route: '/admin/lost-items' });
    expect(await screen.findByText('Navy backpack')).toBeInTheDocument();
    expect(screen.getByText(/alice@campus.edu/)).toBeInTheDocument();
    expect(screen.getByLabelText('Status')).toBeInTheDocument();
  });
});
