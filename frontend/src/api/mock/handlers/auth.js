import { ok } from '../http.js';
import { anyRole } from '../util.js';
import { toUserProfile } from './users.js';

export const authRoutes = [{ method: 'GET', path: '/auth/me', roles: anyRole, handler: ({ user }) => ok(toUserProfile(user)) }];
