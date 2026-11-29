import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Search, ChevronRight } from '../components/dashboard/icons';
import Sidebar from '../components/dashboard/Sidebar';
import Header from '../components/dashboard/Header';
import AdminFoundItemsView from '../components/admin/AdminFoundItemsView';
import BrowseFoundItemsPage from './BrowseFoundItemsPage';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { getAllClaims, getAdminFoundItems } from '../services/adminService';
import { getUnreadCounts } from '../services/messagesService';
import { getNotifications, markNotificationRead } from '../services/notificationsService';

export default function AdminDashboard({ defaultTab }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { user } = useCurrentUser();

  const { data: messageUnreadCounts } = useQuery({
    queryKey: ['messages', 'unread', user?.role],
    queryFn: () => getUnreadCounts(user),
    refetchInterval: 10000,
    enabled: Boolean(user?.role === 'admin'),
  });

  const { data: adminNotifs = [] } = useQuery({
    queryKey: ['notifications', 'admin'],
    queryFn: () => getNotifications(user),
    enabled: Boolean(user?.role === 'admin'),
  });

  const tabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    defaultTab || (tabParam === 'catalog' ? 'admin-browse' : (tabParam === 'items' ? 'admin-items' : 'admin-claims'))
  );
  const [sidebarOpen, setSidebarOpen] = useState(true);

  useEffect(() => {
    if (defaultTab) {
      setActiveTab(defaultTab);
    } else if (tabParam === 'catalog' && activeTab !== 'admin-browse') {
      setActiveTab('admin-browse');
    } else if (tabParam === 'items' && activeTab !== 'admin-items') {
      setActiveTab('admin-items');
    } else if ((!tabParam || tabParam === 'claims') && activeTab !== 'admin-claims' && activeTab !== 'admin-browse' && activeTab !== 'admin-items') {
      setActiveTab('admin-claims');
    }
  }, [defaultTab, tabParam]);

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    if (tabId === 'admin-browse') {
      setSearchParams({ tab: 'catalog' });
    } else if (tabId === 'admin-items') {
      setSearchParams({ tab: 'items' });
    } else {
      setSearchParams({});
    }
  };

  const [claimStatusFilter, setClaimStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');

  const { data: claims = [], isLoading: claimsLoading } = useQuery({
    queryKey: ['claims', 'admin'],
    queryFn: () => getAllClaims(user),
    enabled: Boolean(user?.role === 'admin'),
  });

  const { data: foundItems = [], isLoading: itemsLoading } = useQuery({
    queryKey: ['adminFoundItems'],
    queryFn: () => getAdminFoundItems(user),
    enabled: Boolean(user?.role === 'admin'),
  });

  const filteredClaims = claims
    .filter((claim) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        claim.itemName.toLowerCase().includes(q) ||
        claim.referenceNo.toLowerCase().includes(q) ||
        (claim.claimantName || '').toLowerCase().includes(q) ||
        (claim.claimantId || '').toLowerCase().includes(q);

      if (!matchesSearch) return false;

      if (claimStatusFilter === 'all') return true;
      if (claimStatusFilter === 'in-verification') return claim.currentStage < 5 && claim.status !== 'Rejected' && claim.status !== 'Needs More Info';
      if (claimStatusFilter === 'ready') return claim.currentStage === 5;
      if (claimStatusFilter === 'retrieved') return claim.currentStage === 6;
      if (claimStatusFilter === 'rejected') return claim.status === 'Rejected';
      if (claimStatusFilter === 'needs-info') return claim.status === 'Needs More Info';
      return true;
    })
    .sort((a, b) => {
      const dateA = new Date(a.dateSubmitted || 0).getTime();
      const dateB = new Date(b.dateSubmitted || 0).getTime();
      return sortOrder === 'newest' ? dateB - dateA : dateA - dateB;
    });

  const totalCount = claims.length;
  const inVerificationCount = claims.filter((c) => c.currentStage < 5 && c.status !== 'Rejected' && c.status !== 'Needs More Info').length;
  const readyCount = claims.filter((c) => c.currentStage === 5).length;
  const retrievedCount = claims.filter((c) => c.currentStage === 6).length;
  const rejectedCount = claims.filter((c) => c.status === 'Rejected').length;
  const needsInfoCount = claims.filter((c) => c.status === 'Needs More Info').length;

  /* ── Stat card definitions (layout-only, same data bindings) ── */
  const statCards = [
    {
      label: 'Total Claims',
      value: totalCount,
      wrapperClass: 'bg-blue-600 border-blue-700',
      valueClass: 'text-white',
      labelClass: 'text-blue-100',
    },
    {
      label: 'In Verification',
      value: inVerificationCount,
      wrapperClass: 'bg-white border-slate-200',
      valueClass: 'text-[#0F172A]',
      labelClass: 'text-slate-500',
    },
    {
      label: 'Ready for Pickup',
      value: readyCount,
      wrapperClass: 'bg-white border-slate-200',
      valueClass: 'text-[#0F172A]',
      labelClass: 'text-slate-500',
    },
    {
      label: 'Successfully Retrieved',
      value: retrievedCount,
      wrapperClass: 'bg-white border-slate-200',
      valueClass: 'text-[#0F172A]',
      labelClass: 'text-slate-500',
    },
    {
      label: 'Needs More Info',
      value: needsInfoCount,
      wrapperClass: 'bg-white border-slate-200',
      valueClass: 'text-[#0F172A]',
      labelClass: 'text-slate-500',
    },
    {
      label: 'Rejected',
      value: rejectedCount,
      wrapperClass: 'bg-white border-slate-200',
      valueClass: 'text-[#0F172A]',
      labelClass: 'text-slate-500',
    },
  ];

  const PAGE_TITLES = {
    'admin-claims': 'Claims Verification',
    'admin-items': 'Found Items Custody',
    'admin-browse': 'Browse Public Catalog',
  };

  return (
    <div className="min-h-screen bg-[#F0F4F8] flex">
      <Sidebar
        isOpen={sidebarOpen}
        onToggle={() => setSidebarOpen(!sidebarOpen)}
        onOpen={() => setSidebarOpen(true)}
        onClose={() => setSidebarOpen(false)}
        activeTab={activeTab}
        onSelectTab={handleTabChange}
        profile={{
          fullName: user?.fullName || 'Officer R. Santos',
          studentId: user?.studentId || 'ADMIN-SEC-402',
          badge: 'Security Desk Administrator',
        }}
        messageUnreadCount={messageUnreadCounts?.total || 0}
        mode="admin"
      />

      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-300 ease-in-out ${
          sidebarOpen ? 'lg:pl-72' : 'lg:pl-20'
        }`}
      >
        <Header
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
          notifications={adminNotifs}
          unreadCount={adminNotifs.filter((n) => n.unread).length}
          onSelectNotification={(notif) => {
            if (notif.deepLink) {
              navigate(notif.deepLink);
            }
            markNotificationRead(notif.id);
            queryClient.invalidateQueries({ queryKey: ['notifications'] });
          }}
          semester="Admin Security Hub • Terminal #01"
          mode="admin"
          pageTitle={PAGE_TITLES[activeTab] || 'Admin Dashboard'}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {activeTab === 'admin-claims' && (
            <div className="space-y-6">

              {/* ── Page heading ── */}
              <div>
                <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 mb-2">
                  <span>Security Officer Verification Terminal</span>
                </div>
                <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight leading-tight">
                  Claims Verification
                </h1>
                <p className="text-xs text-slate-500 mt-1 max-w-xl leading-relaxed">
                  Review claimant evidence, advance stages, request clarification, and issue contactless retrieval passes.
                </p>
              </div>

              {/* ── Stat cards row ── */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {statCards.map((card) => (
                  <div
                    key={card.label}
                    className={`rounded-2xl border ${card.wrapperClass} px-4 py-4 flex flex-col gap-2 shadow-sm`}
                  >
                    <span className={`text-[10px] font-bold uppercase tracking-wider ${card.labelClass}`}>
                      {card.label}
                    </span>
                    <span className={`text-3xl font-extrabold leading-none ${card.valueClass}`}>
                      {card.value}
                    </span>
                  </div>
                ))}
              </div>

              {/* ── Filter + search bar ── */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-5 py-4">
                <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { id: 'all', label: 'All', count: totalCount },
                      { id: 'in-verification', label: 'In Verification', count: inVerificationCount },
                      { id: 'ready', label: 'Ready for Pickup', count: readyCount },
                      { id: 'needs-info', label: 'Needs More Info', count: needsInfoCount },
                      { id: 'rejected', label: 'Rejected', count: rejectedCount },
                      { id: 'retrieved', label: 'Retrieved', count: retrievedCount },
                    ].map((tab) => {
                      const isActive = claimStatusFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setClaimStatusFilter(tab.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                            isActive
                              ? 'bg-blue-600 text-white font-bold shadow-sm'
                              : 'bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-600'
                          }`}
                        >
                          <span>{tab.label}</span>
                          <span
                            className={`px-1.5 rounded-full text-[10px] font-mono font-bold ${
                              isActive ? 'bg-white/25 text-white' : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="relative w-56">
                      <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Search item, ref, student..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition"
                      />
                    </div>
                    <select
                      value={sortOrder}
                      onChange={(e) => setSortOrder(e.target.value)}
                      className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition"
                    >
                      <option value="newest">Newest First</option>
                      <option value="oldest">Oldest First</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* ── Claims table ── */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#EFF6FF] border-b border-blue-100 text-[#334155] font-semibold uppercase tracking-wider text-[11px]">
                        <th className="py-3.5 px-5">Claim Ref &amp; Item</th>
                        <th className="py-3.5 px-4">Claimant Student</th>
                        <th className="py-3.5 px-4">Date Filed</th>
                        <th className="py-3.5 px-4">Custody Station</th>
                        <th className="py-3.5 px-4">Status &amp; Stage</th>
                        <th className="py-3.5 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {claimsLoading ? (
                        <>
                          {[...Array(5)].map((_, i) => (
                            <tr key={i} className="animate-pulse">
                              <td className="py-4 px-5">
                                <div className="h-2.5 w-20 bg-blue-100 rounded mb-2" />
                                <div className="h-3.5 w-36 bg-slate-200 rounded mb-1.5" />
                                <div className="h-2 w-24 bg-slate-100 rounded" />
                              </td>
                              <td className="py-4 px-4">
                                <div className="h-3.5 w-28 bg-slate-200 rounded mb-1.5" />
                                <div className="h-2 w-20 bg-slate-100 rounded" />
                              </td>
                              <td className="py-4 px-4"><div className="h-3 w-24 bg-slate-200 rounded" /></td>
                              <td className="py-4 px-4"><div className="h-3 w-28 bg-slate-200 rounded" /></td>
                              <td className="py-4 px-4">
                                <div className="h-5 w-24 bg-blue-100 rounded-full mb-2" />
                                <div className="h-2 w-16 bg-slate-100 rounded" />
                              </td>
                              <td className="py-4 px-5 text-right"><div className="h-7 w-16 bg-blue-100 rounded-xl ml-auto" /></td>
                            </tr>
                          ))}
                        </>
                      ) : filteredClaims.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-20 text-center">
                            <div className="flex flex-col items-center gap-3">
                              <div className="w-16 h-16 rounded-2xl bg-[#EFF6FF] border border-blue-100 flex items-center justify-center shadow-sm">
                                <ShieldCheck className="w-8 h-8 text-blue-300" />
                              </div>
                              <div>
                                <p className="text-sm font-bold text-[#334155]">No claims found</p>
                                <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto leading-relaxed">
                                  {claimStatusFilter === 'all'
                                    ? 'No student claims have been submitted yet. They will appear here once students file ownership claims.'
                                    : `No claims match the selected filter. Try switching to a different status or clearing your search.`}
                                </p>
                              </div>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        filteredClaims.map((claim, idx) => (
                          <tr
                            key={claim.id}
                            className={`hover:bg-[#EFF6FF] transition-colors ${idx % 2 !== 0 ? 'bg-slate-50/50' : 'bg-white'}`}
                          >
                            <td className="py-4 px-5">
                              <span className="font-mono font-bold text-blue-600 text-[11px] block tracking-wide">
                                {claim.referenceNo}
                              </span>
                              <span className="font-bold text-[#0F172A] text-xs block mt-0.5">
                                {claim.itemName}
                              </span>
                              <span className="text-[11px] text-slate-400 block mt-0.5">{claim.category}</span>
                            </td>

                            <td className="py-4 px-4">
                              <p className="font-bold text-[#334155] text-xs">{claim.claimantName || 'Student'}</p>
                              <p className="text-[11px] font-mono text-slate-400 mt-0.5">ID: {claim.claimantId}</p>
                            </td>

                            <td className="py-4 px-4 text-slate-600 font-medium text-xs">{claim.dateSubmitted}</td>

                            <td className="py-4 px-4 text-[#334155] font-semibold text-xs">{claim.custodyLocation}</td>

                            <td className="py-4 px-4">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border inline-block ${claim.statusBadge}`}>
                                  {claim.status}
                                </span>
                                {claim.hasStudentReply && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 inline-block animate-pulse">
                                    Student Replied
                                  </span>
                                )}
                                {messageUnreadCounts?.byClaim?.[claim.id] > 0 && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-600 text-white inline-block">
                                    {messageUnreadCounts.byClaim[claim.id]} unread
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-slate-400 font-medium block mt-1.5">
                                Stage {claim.currentStage} of 6
                              </span>
                            </td>

                            <td className="py-4 px-5 text-right">
                              <button
                                type="button"
                                onClick={() => navigate(`/admin/claims/${claim.id}`)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-xs shadow-sm transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1"
                              >
                                <span>Review</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Table footer with result count */}
                {!claimsLoading && filteredClaims.length > 0 && (
                  <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between">
                    <span className="text-[11px] text-slate-500 font-medium">
                      Showing <span className="font-bold text-slate-700">{filteredClaims.length}</span> of{' '}
                      <span className="font-bold text-slate-700">{totalCount}</span> claims
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono">
                      AY 2026–2027 • 1st Semester
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'admin-items' && (
            <AdminFoundItemsView items={foundItems} claims={claims} />
          )}

          {activeTab === 'admin-browse' && (
            <BrowseFoundItemsPage inDashboard />
          )}
        </main>
      </div>
    </div>
  );
}
