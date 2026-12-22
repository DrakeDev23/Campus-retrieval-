import { ROLE } from '../../constants/enums';

/** Colours and name of each role's portal, shared by the sidebar and the mobile navigation. */
export const ACCENT = Object.freeze({
  [ROLE.STUDENT]: { solid: 'bg-blue-600', hover: 'hover:bg-blue-700', text: 'text-blue-600', portal: 'Student Portal', active: 'text-blue-700', tint: 'bg-blue-50' },
  [ROLE.ADMINISTRATOR]: { solid: 'bg-amber-600', hover: 'hover:bg-amber-700', text: 'text-amber-600', portal: 'Admin Portal', active: 'text-amber-800', tint: 'bg-amber-50' },
});
