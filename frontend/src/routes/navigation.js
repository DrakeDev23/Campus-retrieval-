import { ROLE } from '../constants/enums';
import { FilePlus, LayoutDashboard, PackageCheck, Search, ShieldCheck, Users } from '../components/app/icons';
import { ROUTES } from './paths';

export const NAVIGATION = Object.freeze({
  [ROLE.STUDENT]: [
    { to: ROUTES.studentHome, label: 'Home', end: true, icon: LayoutDashboard },
    { to: ROUTES.items, label: 'Found items', icon: Search },
    { to: ROUTES.reportNew, label: 'Report an item', icon: FilePlus },
  ],
  [ROLE.ADMINISTRATOR]: [
    { to: ROUTES.adminHome, label: 'Admin portal', end: true, icon: ShieldCheck },
    { to: ROUTES.items, label: 'Items', icon: PackageCheck },
    { to: ROUTES.adminItemNew, label: 'Record found item', icon: FilePlus },
    { to: ROUTES.adminAdministrators, label: 'Administrators', icon: Users },
  ],
});
