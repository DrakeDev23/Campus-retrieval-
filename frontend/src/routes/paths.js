export const ROUTES = Object.freeze({
  home: '/',
  howItWorks: '/how-it-works',
  signIn: '/login',
  signUp: '/register',
  appHome: '/app',
  studentHome: '/dashboard',
  adminHome: '/admin',
  adminLogin: '/admin/login',
  adminAcceptInvite: '/admin/accept-invite',
  adminAdministrators: '/admin/administrators',
  items: '/browse-found-items',
  itemDetail: '/browse-found-items/:itemId',
  claimItem: '/browse-found-items/:itemId/claim',
  reportNew: '/reports/new',
  reportDetail: '/reports/:reportId',
  claimDetail: '/claims/:claimId',
  adminItemNew: '/admin/items/new',
  adminItem: '/admin/items/:itemId',
  adminItemClaims: '/admin/items/:itemId/claims',
});

export const ADMIN_TAB = Object.freeze({
  REPORTS: 'reports',
  CLAIMS: 'claims',
  HANDOVER: 'handover',
  CATALOG: 'catalog',
  USERS: 'users',
});

const enc = encodeURIComponent;

export const itemDetailPath = (itemId) => `${ROUTES.items}/${enc(itemId)}`;
export const claimItemPath = (itemId) => `${itemDetailPath(itemId)}/claim`;
export const reportNewPath = (type) => (type ? `${ROUTES.reportNew}?${new URLSearchParams({ type })}` : ROUTES.reportNew);
export const reportDetailPath = (reportId) => `/reports/${enc(reportId)}`;
export const claimDetailPath = (claimId) => `/claims/${enc(claimId)}`;
export const adminTabPath = (tab) => `${ROUTES.adminHome}?${new URLSearchParams({ tab })}`;
export const adminItemPath = (itemId) => `/admin/items/${enc(itemId)}`;
export const adminItemClaimsPath = (itemId) => `${adminItemPath(itemId)}/claims`;
