import React from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import { linkClass, primaryButton, secondaryButton } from '../../components/ui/styles';
import { HelpCircle, PackageCheck, Search } from '../../components/app/icons';

const CHOICES = [
  {
    key: 'lost',
    title: 'Lost Items Catalog',
    description: 'Browse reports from students who lost something on campus. If you recognise one, contact campus staff or hand in what you find.',
    to: ROUTES.lostItems,
    action: 'Browse Lost Items Catalog',
    Icon: HelpCircle,
    accent: 'border-blue-200 hover:border-blue-300',
  },
  {
    key: 'found',
    title: 'Found Items Catalog',
    description: 'Browse items that were turned in to Campus Security. Open an item to see its details and submit a claim if it belongs to you.',
    to: ROUTES.items,
    action: 'Browse Found Items Catalog',
    Icon: PackageCheck,
    accent: 'border-emerald-200 hover:border-emerald-300',
  },
];

export default function ItemCatalogPage() {
  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <Link to={ROUTES.home} className={linkClass}>
        <span aria-hidden="true">←</span> Back to Home
      </Link>
      <header>
        <span className="text-xs font-bold uppercase tracking-wider text-blue-700">Campus Retrieval</span>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">Browse Item Catalog</h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-slate-600">
          Choose the catalog you want to search: lost items reported by students, or found items turned in to campus staff.
        </p>
      </header>

      <ul className="grid gap-5 md:grid-cols-2">
        {CHOICES.map(({ key, title, description, to, action, Icon, accent }) => (
          <li key={key} className={`flex flex-col rounded-2xl border-2 bg-white p-6 shadow-sm transition ${accent}`}>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <Icon className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">{title}</h2>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">{description}</p>
            <Link to={to} className={`${key === 'found' ? primaryButton : secondaryButton} mt-6 w-full justify-center`}>
              {action}
            </Link>
          </li>
        ))}
      </ul>

      <p className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
        <Search className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
        <span>Anyone can browse the catalogs. Sign in with your university account to claim an item or report a lost or found item.</span>
      </p>
    </div>
  );
}
