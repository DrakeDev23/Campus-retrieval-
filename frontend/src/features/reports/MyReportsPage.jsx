import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { eyebrow } from '../../components/ui/styles';
import MyLostReportsList from '../lostItems/MyLostReportsList';
import MyReportsList from './MyReportsList';

const REPORT_CHOICES = [
  {
    id: 'found',
    label: 'Found reports',
    description: 'Items you found on campus and submitted for review.',
  },
  {
    id: 'lost',
    label: 'Lost reports',
    description: 'Lost items you reported so staff and students can help.',
  },
];

export default function MyReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawType = searchParams.get('type');
  const selectedType = rawType === 'found' || rawType === 'lost' ? rawType : null;

  const chooseType = (type) => {
    const next = new URLSearchParams(searchParams);
    next.set('type', type);
    setSearchParams(next);
  };

  return (
    <div className="max-w-4xl space-y-6">
      <header>
        <span className={eyebrow}>My reports</span>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Your reports</h1>
        <p className="mt-1 text-sm text-slate-600">Found items you handed in and lost items you reported, in one place.</p>
      </header>

      {!selectedType ? (
        <section className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 space-y-4" aria-labelledby="choose-report-type">
          <div>
            <h2 id="choose-report-type" className="text-lg font-bold text-slate-900">
              Choose which reports to view
            </h2>
            <p className="mt-1 text-sm text-slate-600">Select whether you want to look at your found item reports or your lost item reports.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {REPORT_CHOICES.map((choice) => (
              <button
                key={choice.id}
                type="button"
                onClick={() => chooseType(choice.id)}
                className="text-left rounded-xl border border-slate-200 bg-slate-50/60 p-4 hover:border-blue-500 hover:bg-blue-50/50 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <span className="block text-sm font-bold text-slate-900">{choice.label}</span>
                <span className="mt-1 block text-xs text-slate-600">{choice.description}</span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <>
          <div role="tablist" aria-label="Report type" className="flex gap-2 border-b-2 border-slate-200">
            {REPORT_CHOICES.map((choice) => (
              <button
                key={choice.id}
                type="button"
                role="tab"
                aria-selected={selectedType === choice.id}
                onClick={() => chooseType(choice.id)}
                className={`-mb-0.5 px-4 py-2.5 text-sm font-bold border-b-2 rounded-t-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  selectedType === choice.id
                    ? 'border-blue-700 text-blue-900 bg-blue-50/50'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {choice.label}
              </button>
            ))}
          </div>

          {selectedType === 'found' ? <MyReportsList /> : <MyLostReportsList />}
        </>
      )}
    </div>
  );
}
