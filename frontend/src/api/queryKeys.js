

export const queryKeys = {
  currentUser: ['auth', 'me'],
  admin: {
    administrators: ['admin', 'administrators'],
  },
  users: {
    all: ['users'],
    me: ['users', 'me'],
    list: (params) => ['users', 'list', params],
    myReports: (params) => ['users', 'me', 'reports', params],
    myClaims: (params) => ['users', 'me', 'claims', params],
  },
  items: {
    all: ['items'],
    list: (params) => ['items', 'list', params],
    detail: (itemId) => ['items', 'detail', itemId],
    photos: (itemId) => ['items', 'photos', itemId],
  },
  reports: {
    all: ['reports'],
    list: (params) => ['reports', 'list', params],
    detail: (reportId) => ['reports', 'detail', reportId],
  },
  lostItems: {
    all: ['lost-items'],
    list: (params) => ['lost-items', 'list', params],
    mine: (params) => ['lost-items', 'mine', params],
    detail: (id) => ['lost-items', 'detail', id],
    messages: (id) => ['lost-items', 'messages', id],
  },
  claims: {
    all: ['claims'],
    detail: (claimId) => ['claims', 'detail', claimId],
    history: (claimId) => ['claims', 'history', claimId],
    forItem: (itemId) => ['claims', 'item', itemId],
  },
  messages: {
    all: ['messages'],
    thread: (claimId) => ['messages', claimId],
  },
  notifications: ['notifications'],
  conversations: {
    all: ['conversations'],
    list: (params) => ['conversations', 'list', params],
  },
  features: ['features'],
  handover: {
    all: ['handover'],
    claim: (claimId) => ['handover', claimId],
  },
  pin: {
    all: ['pin'],
    claim: (claimId) => ['pin', claimId],
  },
};
