import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import FaqSection from './FaqSection';
import FeaturesSection from './FeaturesSection';
import Footer from './Footer';
import HowItWorksSection from './HowItWorksSection';
import StatsSection from './StatsSection';

const pages = {
  stats: <StatsSection />,
  howItWorks: <HowItWorksSection />,
  features: <FeaturesSection />,
  footer: (
    <MemoryRouter>
      <Footer />
    </MemoryRouter>
  ),
};

function textOf(element) {
  return render(element).container.textContent; // collapsed FAQ answers are still in the DOM
}

describe('landing page content', () => {
  it('has no invented statistics', () => {
    const text = textOf(<StatsSection />);
    for (const invented of ['1,840', '98.4', '< 24 Hours', '14 Lockers', '%']) expect(text).not.toContain(invented);
  });

  it.each(Object.keys(pages))('%s does not promise features the application does not have', (name) => {
    const text = textOf(pages[name]);
    expect(text).not.toMatch(/locker|sms|text message|cctv|climate|6-stage|ferpa|official university standard|100% free/i);
  });

  it('the FAQ describes the real pickup flow (generated PIN, student ID) and no SMS or lockers', () => {
    const text = textOf(<FaqSection />);
    expect(text).toMatch(/pickup PIN/i);
    expect(text).toMatch(/student ID/i);
    expect(text).not.toMatch(/locker|sms|qr code and 6-digit/i);
    expect(text).not.toMatch(/60 calendar days|donated/i);
  });

  it('how it works ends with a PIN handover at the desk', () => {
    const text = textOf(<HowItWorksSection />);
    expect(text).toMatch(/one-time 6-digit pickup PIN/);
    expect(text).toMatch(/lost-and-found desk/);
  });

  it('shows no phone number, e-mail address, street address or opening hours until the client confirms them', () => {
    const { container } = render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>,
    );
    expect(container.querySelector('a[href^="mailto:"], a[href^="tel:"]')).toBeNull();
    expect(container.textContent).not.toMatch(/\d{7,}|ext\.|@|room \d|hours|mon-fri|dispatch|contacts/i);
    expect(container.textContent).toMatch(/Browse Found Items/); // the navigation links stay
  });
});
