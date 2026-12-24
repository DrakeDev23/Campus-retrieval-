import React from 'react';
import campusBg from '../../assets/uc.png';
import Hero from '../../components/landingPage/Hero';
import StatsSection from '../../components/landingPage/StatsSection';
import HowItWorksSection from '../../components/landingPage/HowItWorksSection';
import FeaturesSection from '../../components/landingPage/FeaturesSection';
import FaqSection from '../../components/landingPage/FaqSection';

export default function HomePage() {
  return (
    <>
      <Hero />

      <section className="relative overflow-hidden isolate pt-8 pb-12 md:pt-12 md:pb-24 px-4 sm:px-6 lg:px-8">
        <img src={campusBg} alt="" className="absolute inset-0 -z-30 h-full w-full object-cover object-center opacity-20 grayscale-[30%]" />
        <div aria-hidden="true" className="absolute inset-0 -z-20 bg-white/80" />
        <div aria-hidden="true" className="absolute inset-0 -z-20 bg-gradient-to-b from-white via-white/60 to-slate-50" />
        <div className="relative z-10 max-w-7xl mx-auto space-y-12 md:space-y-20">
          <StatsSection />
          <HowItWorksSection />
        </div>
      </section>

      <section className="relative overflow-hidden isolate py-10 md:py-16 lg:py-24 px-4 sm:px-6 lg:px-8">
        <img src={campusBg} alt="" className="absolute inset-0 -z-30 h-full w-full object-cover object-center opacity-15 grayscale" />
        <div aria-hidden="true" className="absolute inset-0 -z-20 bg-gradient-to-b from-slate-50 via-white/85 to-white" />
        <div className="relative z-10 max-w-7xl mx-auto space-y-12 md:space-y-20">
          <FeaturesSection />
          <FaqSection />
        </div>
      </section>
    </>
  );
}
