import React from 'react';
import MyClaimsList from '../claims/MyClaimsList';
import MyReportsList from '../reports/MyReportsList';
import ProfileCard from './ProfileCard';
import QuickActions from './QuickActions';
import WelcomeBanner from './WelcomeBanner';

export default function StudentHomePage() {
  return (
    <div className="space-y-6">
      <WelcomeBanner />
      <QuickActions />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 space-y-6">
          <MyClaimsList />
          <MyReportsList />
        </div>
        <div className="lg:col-span-1">
          <ProfileCard />
        </div>
      </div>
    </div>
  );
}
