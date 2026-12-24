import React, { useState } from 'react';

export default function FaqSection() {
  const [openFaqIndex, setOpenFaqIndex] = useState(0);

  const faqItems = [
    {
      q: 'How do I show that a listed item belongs to me?',
      a: 'When you submit a claim, describe details only the owner would know, such as a serial number, a mark or what is on the lock screen. Details that identify the item are not shown in the public listing. Staff review your claim and may message you for more information. At pickup you also show your student ID.',
    },
    {
      q: 'Who can sign in and use the system?',
      a: 'Students sign in with their campus account and need their student ID (6 to 10 digits) to register. Campus lost-and-found staff have administrator accounts that are set up by invitation.',
    },
    {
      q: 'How do I hand in an item I found?',
      a: 'Sign in and submit a found-item report with a description, the place where you found it and photos if you can. Staff review the report and publish approved items in the catalog. Ask the lost-and-found desk where to bring the item itself.',
    },
    {
      q: 'Can I see photos and details of every item?',
      a: 'Not always. Photos and personal numbers (for example an ID number) of ID, wallet and document items are hidden from other students to protect the owner. Staff can see everything.',
    },
    {
      q: 'How does pickup work?',
      a: 'When staff approve your claim, open the claim page and generate your 6-digit pickup PIN. It is shown once, works once and expires after a limited time, and you can generate a new one if you lose it. Bring the PIN and your student ID to the lost-and-found desk, where staff enter it to confirm the handover. Several wrong PINs in a row pause verification for 30 seconds.',
    },
  ];

  return (
    <div id="faq" className="scroll-mt-20 md:scroll-mt-24">
      <div className="text-center max-w-3xl mx-auto">
        <h2 className="text-2xl sm:text-4xl font-extrabold text-[#0f172a] tracking-tight">
          Frequently Asked Questions
        </h2>
        <p className="mt-2 sm:mt-3 text-base sm:text-lg text-slate-600 max-w-2xl mx-auto leading-relaxed">
          Answers to common questions about reports, claims and pickup.
        </p>
      </div>

      <div className="space-y-3 sm:space-y-4 max-w-3xl mx-auto mt-6 sm:mt-10">
        {faqItems.map((item, index) => {
          const isOpen = openFaqIndex === index;
          return (
            <div
              key={item.q}
              className="bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-sm transition hover:shadow-md hover:border-blue-200 overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setOpenFaqIndex(isOpen ? null : index)}
                aria-expanded={isOpen}
                className="w-full flex items-center justify-between p-4 sm:p-5 text-left text-base font-bold text-[#0f172a] focus-visible:ring-2 ring-blue-500 focus:outline-none transition-colors"
              >
                <span className="pr-4">{item.q}</span>
                <svg
                  className={`w-5 h-5 text-slate-500 shrink-0 transition-transform duration-200 ${
                    isOpen ? 'rotate-180 text-blue-600' : ''
                  }`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                </svg>
              </button>
              <div
                className={`grid transition-all duration-200 ease-in-out ${
                  isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <p className="px-4 sm:px-5 pb-4 sm:pb-5 pt-3 sm:pt-0 text-sm text-slate-600 leading-relaxed border-t border-slate-100 mt-1">
                    {item.a}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
