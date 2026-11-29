import { ROLE } from '../../../constants/enums.js';
import { ok } from '../http.js';

const toUserProfile = (u) => ({
  id: u.id,
  clerk_user_id: u.clerk_user_id,
  email: u.email,
  role: u.role,
  is_active: u.is_active,
  created_at: u.created_at,
  updated_at: u.updated_at,
});

const anyRole = [ROLE.STUDENT, ROLE.ADMINISTRATOR];

export const authRoutes = [
  { method: 'GET', path: '/auth/me', roles: anyRole, handler: ({ user }) => ok(toUserProfile(user)) },
  { method: 'GET', path: '/users/me', roles: anyRole, handler: ({ user }) => ok(toUserProfile(user)) },
];
