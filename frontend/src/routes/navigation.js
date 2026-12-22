import { ROLE } from '../constants/enums';
import { FilePlus, FileText, HelpCircle, LayoutDashboard, MessageSquare, PackageCheck, Search, Settings, ShieldCheck, Users } from '../components/app/icons';
import { ROUTES } from './paths';

export const NAVIGATION = Object.freeze({
  [ROLE.STUDENT]: [
    { to: ROUTES.studentHome, label: 'Home', end: true, icon: LayoutDashboard },
    { to: ROUTES.items, label: 'Found items', icon: Search },
    { to: ROUTES.lostItems, label: 'Lost items', icon: HelpCircle },
    { to: ROUTES.messages, label: 'Messages', icon: MessageSquare, unreadBadge: true },
    { to: ROUTES.reportNew, label: 'Report a found item', icon: FilePlus },
    { to: ROUTES.myReports, label: 'My reports', icon: FileText },
    { to: ROUTES.settings, label: 'Settings', icon: Settings },
  ],
  [ROLE.ADMINISTRATOR]: [
    { to: ROUTES.adminHome, label: 'Admin portal', end: true, icon: ShieldCheck },
    { to: ROUTES.items, label: 'Found items', icon: PackageCheck },
    { to: ROUTES.adminLostItems, label: 'Lost items', icon: HelpCircle },
    { to: ROUTES.messages, label: 'Messages', icon: MessageSquare, unreadBadge: true },
    { to: ROUTES.adminItemNew, label: 'Record found item', icon: FilePlus },
    { to: ROUTES.adminAdministrators, label: 'Administrators', icon: Users },
    { to: ROUTES.settings, label: 'Settings', icon: Settings },
  ],
});
