import { ROLE } from '../constants/enums';
import { ROUTES } from './paths';

export const NAVIGATION = Object.freeze({
  [ROLE.STUDENT]: [{ to: ROUTES.studentHome, label: 'Home', end: true }],
  [ROLE.ADMINISTRATOR]: [{ to: ROUTES.adminHome, label: 'Admin portal', end: true }],
});
