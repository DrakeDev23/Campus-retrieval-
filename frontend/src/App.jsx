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
import StudentHomePage from './features/home/StudentHomePage';
import AdminHomePage from './features/admin/AdminHomePage';

export default function App() {
  return (
    <Routes>
      <Route path={`${ROUTES.signIn}/*`} element={<SignInPage />} />
      <Route path={`${ROUTES.signUp}/*`} element={<SignUpPage />} />

      <Route element={<RequireAuth />}>
        <Route path={ROUTES.appHome} element={<RoleHomeRedirect />} />
        <Route element={<AppLayout />}>
          <Route element={<RequireRole roles={[ROLE.STUDENT]} />}>
            <Route path={ROUTES.studentHome} element={<StudentHomePage />} />
          </Route>
          <Route element={<RequireRole roles={[ROLE.ADMINISTRATOR]} />}>
            <Route path={ROUTES.adminHome} element={<AdminHomePage />} />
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
