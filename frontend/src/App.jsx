import React from 'react';
import { Route, Routes } from 'react-router-dom';
import { ROLE } from './constants/enums';
import { ROUTES } from './routes/paths';
import { RequireAuth, RequireRole, RoleHomeRedirect } from './auth/guards';
import PublicLayout from './components/app/PublicLayout';
import AppLayout from './components/app/AppLayout';
import HomePage from './features/home/HomePage';
import HowItWorksPage from './pages/HowItWorksPage';
import NotFoundPage from './pages/NotFoundPage';
import SignInPage from './features/auth/SignInPage';
import SignUpPage from './features/auth/SignUpPage';
import AdminLoginPage from './features/auth/AdminLoginPage';
import AdminInvitePage from './features/auth/AdminInvitePage';
import AdministratorsPage from './features/admin/AdministratorsPage';
import StudentHomePage from './features/home/StudentHomePage';
import AdminHomePage from './features/admin/AdminHomePage';
import ItemSearchPage from './features/items/ItemSearchPage';
import ItemDetailPage from './features/items/ItemDetailPage';
import ClaimItemPage from './features/claims/ClaimItemPage';
import ClaimDetailPage from './features/claims/ClaimDetailPage';
import ClaimChatPage from './features/messages/ClaimChatPage';
import MessagesPage from './features/messages/MessagesPage';
import SettingsPage from './features/settings/SettingsPage';
import ReportFormPage from './features/reports/ReportFormPage';
import ReportDetailPage from './features/reports/ReportDetailPage';
import MyReportsPage from './features/reports/MyReportsPage';
import ItemCreatePage from './features/admin/ItemCreatePage';
import AdminItemPage from './features/admin/AdminItemPage';
import AdminItemClaimsPage from './features/admin/AdminItemClaimsPage';
import LostItemsPage from './features/lostItems/LostItemsPage';
import LostItemFormPage from './features/lostItems/LostItemFormPage';
import LostItemDetailPage from './features/lostItems/LostItemDetailPage';
import AdminLostItemsPage from './features/lostItems/AdminLostItemsPage';
import AdminLostItemPage from './features/lostItems/AdminLostItemPage';

export default function App() {
  return (
    <Routes>
      <Route path={`${ROUTES.signIn}/*`} element={<SignInPage />} />
      <Route path={`${ROUTES.signUp}/*`} element={<SignUpPage />} />
      <Route path={ROUTES.adminLogin} element={<AdminLoginPage />} />
      <Route path={ROUTES.adminAcceptInvite} element={<AdminInvitePage />} />

      <Route element={<RequireAuth />}>
        <Route path={ROUTES.appHome} element={<RoleHomeRedirect />} />
        <Route element={<AppLayout />}>
          <Route path={ROUTES.items} element={<ItemSearchPage />} />
          <Route path={ROUTES.itemDetail} element={<ItemDetailPage />} />
          <Route path={ROUTES.reportNew} element={<ReportFormPage />} />
          <Route path={ROUTES.reportDetail} element={<ReportDetailPage />} />
          <Route path={ROUTES.lostItemDetail} element={<LostItemDetailPage />} />
          <Route path={ROUTES.claimDetail} element={<ClaimDetailPage />} />
          <Route path={ROUTES.messages} element={<MessagesPage />} />
          <Route path={ROUTES.messageThread} element={<ClaimChatPage />} />
          <Route path={ROUTES.settings} element={<SettingsPage />} />
          <Route element={<RequireRole roles={[ROLE.STUDENT]} />}>
            <Route path={ROUTES.studentHome} element={<StudentHomePage />} />
            <Route path={ROUTES.lostItems} element={<LostItemsPage />} />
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
  );
}
