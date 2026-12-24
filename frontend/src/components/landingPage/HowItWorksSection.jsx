import React from 'react';

export default function HowItWorksSection() {
  const steps = [
    {
      step: '01',
      title: 'Report or Search',
      desc: 'Sign in with your campus account. Report a lost or found item, with photos if you have them, or search the catalog of found items.',
      footer: 'Step 1 • Sign in',
    },
    {
      step: '02',
      title: 'Staff Review',
      desc: 'Campus staff review every found-item report. Approved reports become listings in the catalog. Details of ID, wallet and document items stay hidden.',
      footer: 'Step 2 • Reviewed by staff',
    },
    {
      step: '03',
      title: 'Submit a Claim',
      desc: 'Find your item and describe how you can show it is yours, with details only the owner would know. Staff review your claim and may message you for more.',
      footer: 'Step 3 • Ownership check',
    },
    {
      step: '04',
      title: 'Pick Up with a PIN',
      desc: 'Once your claim is approved, generate your one-time 6-digit pickup PIN on the claim page. Bring it and your student ID to the lost-and-found desk, where staff enter it to hand over the item.',
      footer: 'Step 4 • Handover',
    },
  ];

  return (
    <div id="how-it-works" className="scroll-mt-20 md:scroll-mt-24">
      <div className="text-center max-w-3xl mx-auto">
        <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-semibold text-slate-600 border border-slate-200 mb-4">
          <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
          How the Process Works
        </div>

        <h2 className="text-2xl sm:text-4xl font-extrabold text-[#0f172a] tracking-tight">
          How Item Retrieval Works
        </h2>

        <p className="mt-2 sm:mt-3 text-base sm:text-lg text-slate-600 max-w-2xl mx-auto leading-relaxed">
          From the first report to the handover at the desk, in four steps.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6 mt-6 sm:mt-12">
        {steps.map((item) => (
          <div
            key={item.step}
            className="bg-white/90 backdrop-blur-sm rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm hover:shadow-md transition duration-200 flex flex-col justify-between"
          >
            <div className="flex gap-4 sm:block">
              <div className="shrink-0 w-10 h-10 rounded-xl bg-blue-100/80 text-blue-700 font-extrabold text-sm flex items-center justify-center sm:mb-4">
                {item.step}
              </div>
              <div>
                <h3 className="text-base font-bold text-[#0f172a]">
                  {item.title}
                </h3>
                <p className="mt-1 sm:mt-2 text-sm text-slate-600 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            </div>
            <div className="hidden sm:block mt-6 pt-4 border-t border-slate-100 text-xs font-medium text-slate-400">
              {item.footer}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
