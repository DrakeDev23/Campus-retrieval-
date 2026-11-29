import { ROLE } from '../../constants/enums.js';
import { db } from './db.js';


const MOCK_TOKEN_PREFIX = 'mock-token:';
const CLERK_DEV_ROLE_KEY = 'campus-retrieval:mock-clerk-role';

export const mockTokenFor = (userId) => `${MOCK_TOKEN_PREFIX}${userId}`;

export function getClerkDevRole() {
  try {
    const value = window.localStorage.getItem(CLERK_DEV_ROLE_KEY);
    return value === ROLE.ADMINISTRATOR ? ROLE.ADMINISTRATOR : ROLE.STUDENT;
  } catch {
    return ROLE.STUDENT;
  }
}

export function setClerkDevRole(role) {
  window.localStorage.setItem(CLERK_DEV_ROLE_KEY, role);
}

export function resolveUserFromToken(token) {
  if (!token) return null;
  const users = db.tables.users;
  if (token.startsWith(MOCK_TOKEN_PREFIX)) {
    const id = token.slice(MOCK_TOKEN_PREFIX.length);
    return users.find((u) => u.id === id) || null;
  }
  const role = getClerkDevRole();
  return users.find((u) => u.role === role) || null;
}
