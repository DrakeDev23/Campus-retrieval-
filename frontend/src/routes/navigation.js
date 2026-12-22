import { ROLE } from '../constants/enums';
import { FilePlus, FileText, HelpCircle, LayoutDashboard, PackageCheck, Search, Settings, ShieldCheck, Users } from '../components/app/icons';
import { ROUTES } from './paths';

/** `short` puts a link in the mobile bottom navigation (three per role); the others are under "More". */
export const NAVIGATION = Object.freeze({
  [ROLE.STUDENT]: [
    { to: ROUTES.studentHome, label: 'Home', short: 'Home', end: true, icon: LayoutDashboard },
    { to: ROUTES.items, label: 'Found items', short: 'Found', icon: Search },
    { to: ROUTES.lostItems, label: 'Lost items', short: 'Lost', icon: HelpCircle },
    { to: ROUTES.reportNew, label: 'Report a found item', icon: FilePlus },
    { to: ROUTES.myReports, label: 'My reports', icon: FileText },
    { to: ROUTES.settings, label: 'Settings', icon: Settings },
  ],
  [ROLE.ADMINISTRATOR]: [
    { to: ROUTES.adminHome, label: 'Admin portal', short: 'Portal', end: true, icon: ShieldCheck },
    { to: ROUTES.items, label: 'Found items', short: 'Found', icon: PackageCheck },
    { to: ROUTES.adminLostItems, label: 'Lost items', short: 'Lost', icon: HelpCircle },
    { to: ROUTES.adminItemNew, label: 'Record found item', icon: FilePlus },
    { to: ROUTES.adminAdministrators, label: 'Administrators', icon: Users },
    { to: ROUTES.settings, label: 'Settings', icon: Settings },
  ],
});
