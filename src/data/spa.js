// Island Vista Spa menu — transcribed from the in-room spa card.

export const SPA_CONTACT = {
  phone: '843-808-1008',
  tel: '+18438081008',
};

export const SPA_POLICIES = [
  'An additional 20% gratuity is added to all services.',
  'Services are rendered to guests 16 years and up. Minors require parental consent.',
  'Cancellation: call the spa at least 24 hours ahead, or you are charged 50% of the service price. Rescheduling is free.',
  'No-show or not present within 15 minutes of your service time: billed 100%.',
  'A 3.5% processing fee applies to credit card charges.',
  'Spa team associates may refuse service at their discretion.',
];

export const SPA_SECTIONS = [
  {
    id: 'massage',
    title: 'Massage Services',
    note: 'All massages include aromatherapy and are available in the oceanfront cabana.',
    items: [
      {
        name: 'Swedish',
        desc: 'Traditional Swedish technique, light to medium pressure, for circulation and relaxation.',
        options: [
          { label: '50 min', price: 120 },
          { label: '80 min', price: 170 },
        ],
        addOns: [{ label: 'Add stretching', price: 20 }],
      },
      {
        name: 'Combination',
        badge: 'Signature',
        desc: 'Slightly firmer. Swedish plus deep pressure to ease knots and tension.',
        options: [
          { label: '50 min', price: 130 },
          { label: '80 min', price: 180 },
        ],
        addOns: [{ label: 'Add stretching', price: 20 }],
      },
      {
        name: 'Deep Tissue',
        desc: 'Firmest deep pressure — stubborn knots, aches and trigger points.',
        options: [
          { label: '50 min', price: 140 },
          { label: '80 min', price: 190 },
        ],
        addOns: [{ label: 'Add stretching', price: 20 }],
      },
      {
        name: 'Lava Shells',
        desc: 'Hot stone benefits using self-heating Tiger Clam shells from the South Pacific.',
        options: [
          { label: '60 min', price: 145 },
          { label: '90 min', price: 195 },
        ],
      },
      {
        name: 'Lomi Lomi',
        desc: 'Traditional Hawaiian massage — continuous head-to-toe flowing strokes.',
        perk: 'Free beach sarong included',
        options: [
          { label: '60 min', price: 150 },
          { label: '90 min', price: 200 },
        ],
      },
      {
        name: 'Pre-natal',
        desc: 'Performed in sideline position. Must be past the first trimester.',
        options: [{ label: 'Session', price: 130 }],
      },
      {
        name: 'Couples or a Pair',
        desc: 'Two people, two therapists, any combination of massage or spa services. 50/60 min or 80/90 min.',
        options: [{ label: 'Priced individually by service', price: null }],
      },
      {
        name: 'The Cabana',
        desc: 'Any massage or spa service in the oceanfront cabana, weather, seasonal temperature and availability permitting.',
        options: [{ label: 'Service price', price: null }],
      },
    ],
  },
  {
    id: 'spa-services',
    title: 'Spa Services',
    note: 'Performed in guest suites. Not recommended in the cabana — a 10% service charge applies if done there.',
    items: [
      {
        name: 'Body Glow',
        desc: 'Salt scrub with seasonal scents and essential oils, warm towel removal, rich body butter finish.',
        options: [{ label: '50 min', price: 100 }],
        addOns: [{ label: 'Added to another service', price: 50 }],
      },
      {
        name: 'Foot Indulgence',
        desc: 'Warm towel foot soak, peppermint salt scrub, foot mask with heated booties, healing hands & feet massage, hand mask with heated mitts.',
        options: [{ label: '50 min', price: 100 }],
      },
      {
        name: 'Spa Facial',
        desc: 'Six-step facial massage with 100% organic ingredients. Includes neck and shoulder massage plus hand & foot masks.',
        options: [{ label: '50 min', price: 120 }],
      },
      {
        name: "Nate's Package",
        desc: 'Scalp, neck and shoulder massage with Foot Indulgence. A non-body-massage pick-me-up.',
        options: [{ label: '60 min', price: 120 }],
      },
      {
        name: "Paige's Perfect Package",
        desc: 'Swedish massage with Spa Facial. Massage may be upgraded.',
        options: [{ label: '90 min', price: 220 }],
      },
      {
        name: "Helena's Perfect Package",
        desc: 'Swedish massage plus any two spa services, with scalp massage or eye mask. Massage may be upgraded.',
        options: [{ label: '2.5 hr', price: 300 }],
      },
    ],
  },
  {
    id: 'add-ons',
    title: 'Additional Indulgences',
    note: 'Only available with a scheduled spa or massage service.',
    items: [
      { name: 'Back, Neck & Shoulders Massage', options: [{ label: '30 min', price: 50 }] },
      {
        name: 'Hot Stone Therapy',
        desc: 'Back, neck and shoulders only.',
        options: [{ label: 'Add-on', price: 25 }],
      },
      {
        name: 'Reflexology',
        desc: 'Pressure point massage to the feet and hands.',
        options: [
          { label: '10 min', price: 25 },
          { label: '20 min', price: 50 },
          { label: '50 min full session', price: 75 },
        ],
      },
      {
        name: 'Hand & Foot Masks',
        desc: 'Hydrating green tea and mint masks, includes heated mitts and booties.',
        options: [
          { label: 'Hands', price: 25 },
          { label: 'Feet', price: 25 },
          { label: 'Both', price: 40 },
        ],
      },
      {
        name: 'Healing Hands & Feet Massage',
        options: [
          { label: '10 min hands', price: 20 },
          { label: '10 min feet', price: 20 },
          { label: '20 min both', price: 35 },
        ],
      },
      {
        name: 'Scalp Massage',
        options: [
          { label: '10 min', price: 25 },
          { label: 'With frangipani warm oil', price: 35 },
        ],
      },
      {
        name: 'Collagen Masks',
        desc: 'Hydrating collagen masks that reduce fine lines and wrinkles while firming the skin.',
        options: [
          { label: 'Lips', price: 25 },
          { label: 'Eyes', price: 25 },
          { label: 'Both', price: 40 },
          { label: 'Full face', price: 40 },
        ],
      },
      {
        name: 'CBD Oil',
        desc: 'Medical grade CBD oil added to any massage.',
        options: [{ label: 'Add-on', price: 25 }],
      },
    ],
  },
];

// 20% gratuity + 3.5% card fee, so the sticker price is never the real price.
export function estimateSpaTotal(basePrice, { card = true } = {}) {
  if (!basePrice) return null;
  const gratuity = basePrice * 0.2;
  const subtotal = basePrice + gratuity;
  const fee = card ? subtotal * 0.035 : 0;
  return {
    base: basePrice,
    gratuity,
    fee,
    total: subtotal + fee,
  };
}
