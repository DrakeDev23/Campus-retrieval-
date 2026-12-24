import React from 'react';

export default function StatsSection() {
  // Descriptions of what the application does. No figures: nothing here is a measured result.
  const stats = [
    {
      badge: 'Reviewed',
      value: 'Staff-checked listings',
      title: 'Found items are reviewed first',
      description: 'A found-item report appears in the catalog only after campus staff approve it.',
    },
    {
      badge: 'Private',
      value: 'Sensitive details hidden',
      title: 'ID, wallet and document items',
      description: 'Photos and personal numbers on these items are hidden from other students.',
    },
    {
      badge: 'Claims',
      value: 'Track every claim',
      title: 'Status and private messages',
      description: 'Follow each claim from submission to handover and message staff from your account.',
    },
    {
      badge: 'Pickup',
      value: 'One-time PIN',
      title: 'Handover with a pickup PIN',
      description: 'Approved claimants generate a 6-digit PIN. Staff check it, and your student ID, at the desk.',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
      {stats.map((stat) => (
        <div
          key={stat.badge}
          className="bg-white/90 backdrop-blur-sm rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm hover:shadow-md transition duration-200"
        >
          <div className="mb-3 sm:mb-4">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-600 bg-blue-50 border border-blue-100 px-2.5 py-1 rounded-md">
              {stat.badge}
            </span>
          </div>
          <div className="text-xl sm:text-3xl font-extrabold text-[#0f172a] tracking-tight">
            {stat.value}
          </div>
          <div className="mt-1 text-sm font-semibold text-slate-700">
            {stat.title}
          </div>
          <p className="mt-1 text-sm sm:text-xs text-slate-600 sm:text-slate-500">
            {stat.description}
          </p>
        </div>
      ))}
    </div>
  );
}
