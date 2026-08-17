import React, { useState } from 'react';
import { Card, SectionHeader, Badge, PhoneLink, Eyebrow, ChipRow } from '../components/ui.jsx';
import { SPA_SECTIONS, SPA_POLICIES, SPA_CONTACT, estimateSpaTotal } from '../data/spa.js';

const money = (n) => `$${Math.round(n)}`;

export default function Spa() {
  const [section, setSection] = useState('massage');
  const [showReal, setShowReal] = useState(true);
  const active = SPA_SECTIONS.find((s) => s.id === section);

  return (
    <div className="space-y-5">
      <Card className="card-pad">
        <Eyebrow>Island Vista Spa</Eyebrow>
        <h2 className="mt-1 font-display text-[22px] font-semibold leading-tight text-navy-900">
          Book by phone — 24 hours ahead
        </h2>
        <p className="mt-1.5 text-[14px] leading-relaxed text-navy-800/75">
          Cancelling inside 24 hours costs 50% of the service. A no-show is billed in full.
        </p>
        <PhoneLink
          tel={SPA_CONTACT.tel}
          number={SPA_CONTACT.phone}
          label={`Call the spa · ${SPA_CONTACT.phone}`}
          block
          className="mt-3"
        />
      </Card>

      <div className="flex items-center justify-between rounded-2xl border border-sand-200 bg-white px-4 py-3">
        <div>
          <p className="text-[14.5px] font-semibold text-navy-900">Show real total</p>
          <p className="text-[12.5px] text-navy-800/60">+20% gratuity, +3.5% card fee</p>
        </div>
        <button
          role="switch"
          aria-checked={showReal}
          onClick={() => setShowReal((v) => !v)}
          className={`h-8 w-14 rounded-full p-1 transition-colors ${showReal ? 'bg-sea-600' : 'bg-sand-300'}`}
        >
          <span
            className={`block h-6 w-6 rounded-full bg-white shadow transition-transform ${
              showReal ? 'translate-x-6' : ''
            }`}
          />
        </button>
      </div>

      <ChipRow>
        {SPA_SECTIONS.map((s) => (
          <button
            key={s.id}
            onClick={() => setSection(s.id)}
            className={`chip ${
              section === s.id
                ? 'border-navy-800 bg-navy-800 text-white'
                : 'border-sand-300 bg-white text-navy-800'
            }`}
          >
            {s.title}
          </button>
        ))}
      </ChipRow>

      <SectionHeader title={active.title} subtitle={active.note} />

      <div className="space-y-3">
        {active.items.map((item) => (
          <Card key={item.name} className="card-pad">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-[16.5px] font-semibold leading-snug text-navy-900">{item.name}</h3>
              {item.badge && <Badge tone="gold">{item.badge}</Badge>}
            </div>
            {item.desc && (
              <p className="mt-1.5 text-[14px] leading-relaxed text-navy-800/75">{item.desc}</p>
            )}
            {item.perk && (
              <p className="mt-1.5 text-[13px] font-semibold text-sea-700">✦ {item.perk}</p>
            )}

            <ul className="mt-3 divide-y divide-sand-200 border-t border-sand-200">
              {item.options.map((opt) => {
                const est = showReal ? estimateSpaTotal(opt.price) : null;
                return (
                  <li key={opt.label} className="flex items-baseline justify-between gap-3 py-2">
                    <span className="text-[14.5px] text-navy-800/85">{opt.label}</span>
                    <span className="text-right">
                      {opt.price == null ? (
                        <span className="text-[14px] font-medium text-navy-800/60">Varies</span>
                      ) : (
                        <>
                          <span className="font-display text-[18px] font-semibold tabular-nums text-navy-900">
                            {money(opt.price)}
                          </span>
                          {est && (
                            <span className="ml-2 text-[12.5px] font-semibold tabular-nums text-coral-600">
                              ≈ {money(est.total)} all-in
                            </span>
                          )}
                        </>
                      )}
                    </span>
                  </li>
                );
              })}
              {item.addOns?.map((opt) => (
                <li key={opt.label} className="flex items-baseline justify-between gap-3 py-2">
                  <span className="text-[14px] text-navy-800/60">{opt.label}</span>
                  <span className="text-[15px] font-semibold tabular-nums text-navy-800/70">
                    +{money(opt.price)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      <section>
        <SectionHeader title="The fine print" />
        <Card className="card-pad">
          <ul className="space-y-1.5">
            {SPA_POLICIES.map((p) => (
              <li key={p} className="flex gap-2 text-[13.5px] leading-relaxed text-navy-800/80">
                <span className="text-dune-500">•</span>
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </Card>
      </section>
    </div>
  );
}
