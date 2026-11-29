import { ROLE } from '../../constants/enums.js';


const STORAGE_KEY = 'campus-retrieval:mock-db:v1';

const SEED_TIME = '2026-11-05T10:00:00Z';

function seed() {
  return {
    users: [
      {
        id: '2f4b1d8a-6f8b-449d-b0ae-fd6d2d2f8d53',
        clerk_user_id: 'user_mock_student_a',
        email: 'student.a@campus.edu',
        role: ROLE.STUDENT,
        is_active: true,
        created_at: SEED_TIME,
        updated_at: SEED_TIME,
      },
      {
        id: '8c1e5f3a-2d47-4b9e-9a61-3f0b7c2d9e14',
        clerk_user_id: 'user_mock_student_b',
        email: 'student.b@campus.edu',
        role: ROLE.STUDENT,
        is_active: true,
        created_at: SEED_TIME,
        updated_at: SEED_TIME,
      },
      {
        id: 'b7d93c20-5e1a-4f6b-8d2c-91a4e6f0c3b8',
        clerk_user_id: 'user_mock_admin',
        email: 'security.desk@campus.edu',
        role: ROLE.ADMINISTRATOR,
        is_active: true,
        created_at: SEED_TIME,
        updated_at: SEED_TIME,
      },
    ],
  };
}

function hasStorage() {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage);
  } catch {
    return false;
  }
}

function load() {
  if (hasStorage()) {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) return { ...seed(), ...JSON.parse(stored) };
    } catch {
    }
  }
  return seed();
}

let state = load();

export const db = {
  get tables() {
    return state;
  },
  persist() {
    if (hasStorage()) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  },
};

export function resetMockDb() {
  state = seed();
  if (hasStorage()) window.localStorage.removeItem(STORAGE_KEY);
}

export function listMockAccounts() {
  return state.users.map(({ id, email, role }) => ({ id, email, role }));
}
