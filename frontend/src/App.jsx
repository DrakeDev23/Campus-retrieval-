import React, { Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { ROLE } from './constants/enums';
import { ROUTES } from './routes/paths';
import { RequireAuth, RequireRole, RoleHomeRedirect } from './auth/guards';
import PublicLayout from './components/app/PublicLayout';
import CatalogLayout from './components/app/CatalogLayout';
import AppLayout from './components/app/AppLayout';
import HomePage from './features/home/HomePage';
import { lazyPage } from './routes/lazyPage';
import PageLoader from './components/feedback/PageLoader';

// The landing page and the shells load at once; every other page is its own file, fetched when it is first opened.
const HowItWorksPage = lazyPage(() => import('./pages/HowItWorksPage'));
const NotFoundPage = lazyPage(() => import('./pages/NotFoundPage'));
const SignInPage = lazyPage(() => import('./features/auth/SignInPage'));
const SignUpPage = lazyPage(() => import('./features/auth/SignUpPage'));
const AdminLoginPage = lazyPage(() => import('./features/auth/AdminLoginPage'));
const AdminInvitePage = lazyPage(() => import('./features/auth/AdminInvitePage'));
const AdministratorsPage = lazyPage(() => import('./features/admin/AdministratorsPage'));
const StudentHomePage = lazyPage(() => import('./features/home/StudentHomePage'));
const AdminHomePage = lazyPage(() => import('./features/admin/AdminHomePage'));
const ItemCatalogPage = lazyPage(() => import('./features/items/ItemCatalogPage'));
const ItemSearchPage = lazyPage(() => import('./features/items/ItemSearchPage'));
const ItemDetailPage = lazyPage(() => import('./features/items/ItemDetailPage'));
const ClaimItemPage = lazyPage(() => import('./features/claims/ClaimItemPage'));
const ClaimDetailPage = lazyPage(() => import('./features/claims/ClaimDetailPage'));
const ClaimChatPage = lazyPage(() => import('./features/messages/ClaimChatPage'));
const MessagesPage = lazyPage(() => import('./features/messages/MessagesPage'));
const SettingsPage = lazyPage(() => import('./features/settings/SettingsPage'));
const ReportFormPage = lazyPage(() => import('./features/reports/ReportFormPage'));
const ReportDetailPage = lazyPage(() => import('./features/reports/ReportDetailPage'));
const MyReportsPage = lazyPage(() => import('./features/reports/MyReportsPage'));
const ItemCreatePage = lazyPage(() => import('./features/admin/ItemCreatePage'));
const AdminItemPage = lazyPage(() => import('./features/admin/AdminItemPage'));
const AdminItemClaimsPage = lazyPage(() => import('./features/admin/AdminItemClaimsPage'));
const LostItemsPage = lazyPage(() => import('./features/lostItems/LostItemsPage'));
const LostItemFormPage = lazyPage(() => import('./features/lostItems/LostItemFormPage'));
const LostItemDetailPage = lazyPage(() => import('./features/lostItems/LostItemDetailPage'));
const AdminLostItemsPage = lazyPage(() => import('./features/lostItems/AdminLostItemsPage'));
const AdminLostItemPage = lazyPage(() => import('./features/lostItems/AdminLostItemPage'));

export default function App() {
  return (
    <Suspense fallback={<PageLoader />}>
    <Routes>
      <Route path={`${ROUTES.signIn}/*`} element={<SignInPage />} />
      <Route path={`${ROUTES.signUp}/*`} element={<SignUpPage />} />
      <Route path={ROUTES.adminLogin} element={<AdminLoginPage />} />
      <Route path={ROUTES.adminAcceptInvite} element={<AdminInvitePage />} />

      <Route element={<CatalogLayout />}>
        <Route path={ROUTES.catalog} element={<ItemCatalogPage />} />
        <Route path={ROUTES.items} element={<ItemSearchPage />} />
        <Route path={ROUTES.itemDetail} element={<ItemDetailPage />} />
        <Route path={ROUTES.lostItems} element={<LostItemsPage />} />
        <Route path={ROUTES.lostItemDetail} element={<LostItemDetailPage />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route path={ROUTES.appHome} element={<RoleHomeRedirect />} />
        <Route element={<AppLayout />}>
          <Route path={ROUTES.reportNew} element={<ReportFormPage />} />
          <Route path={ROUTES.reportDetail} element={<ReportDetailPage />} />
          <Route path={ROUTES.claimDetail} element={<ClaimDetailPage />} />
          <Route path={ROUTES.messages} element={<MessagesPage />} />
          <Route path={ROUTES.messageThread} element={<ClaimChatPage />} />
          <Route path={ROUTES.settings} element={<SettingsPage />} />
          <Route element={<RequireRole roles={[ROLE.STUDENT]} />}>
            <Route path={ROUTES.studentHome} element={<StudentHomePage />} />
            <Route path={ROUTES.lostItemNew} element={<LostItemFormPage />} />
            <Route path={ROUTES.myReports} element={<MyReportsPage />} />
            <Route path={ROUTES.claimItem} element={<ClaimItemPage />} />
          </Route>
          <Route element={<RequireRole roles={[ROLE.ADMINISTRATOR]} />}>
            <Route path={ROUTES.adminHome} element={<AdminHomePage />} />
            <Route path={ROUTES.adminLostItems} element={<AdminLostItemsPage />} />
            <Route path={ROUTES.adminLostItem} element={<AdminLostItemPage />} />
            <Route path={ROUTES.adminItemNew} element={<ItemCreatePage />} />
            <Route path={ROUTES.adminAdministrators} element={<AdministratorsPage />} />
            <Route path={ROUTES.adminItem} element={<AdminItemPage />} />
            <Route path={ROUTES.adminItemClaims} element={<AdminItemClaimsPage />} />
          </Route>
        </Route>
      </Route>

      <Route element={<PublicLayout />}>
        <Route path={ROUTES.home} element={<HomePage />} />
        <Route path={ROUTES.howItWorks} element={<HowItWorksPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
    </Suspense>
  );
}
