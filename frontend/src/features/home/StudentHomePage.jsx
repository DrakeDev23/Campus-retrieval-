import React from 'react';
import MyClaimsList from '../claims/MyClaimsList';
import QuickActions from './QuickActions';
import WelcomeBanner from './WelcomeBanner';

export default function StudentHomePage() {
  return (
    <div className="space-y-6">
      <WelcomeBanner />
      <QuickActions />
      <MyClaimsList />
    </div>
  );
}
