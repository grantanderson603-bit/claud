// Golf cart rules, action items and rental companies.

export const GOLF_CART_ACTION = {
  title: 'Call the front desk BEFORE you rent',
  phone: '843-449-6406',
  tel: '+18434496406',
  why: 'Confirm golf carts are permitted on Island Vista property and exactly where they may park. Many oceanfront properties restrict or ban them, and a cart you cannot park is money set on fire.',
};

export const GOLF_CART_RULES = [
  {
    id: 'license',
    rule: 'Driver must be 21 or older with a valid driver’s license on their person',
    severity: 'high',
    detail: 'Not in the room, not a photo — on you, in the cart.',
  },
  {
    id: 'daylight',
    rule: 'Daylight only',
    severity: 'high',
    detail:
      'Legal from one half hour before sunrise until one half hour after sunset. The app computes today’s legal window from real sunrise/sunset for Myrtle Beach.',
  },
  {
    id: 'highways',
    rule: 'No primary highways',
    severity: 'high',
    detail:
      'Stay off US 17, Kings Hwy, and the main stretches of Ocean Blvd. You may cross them at intersections only.',
  },
  {
    id: 'distance',
    rule: 'Maximum 4 miles from the rental address',
    severity: 'medium',
    detail: 'Measured from 6000 N Ocean Blvd. That is a tight leash — plan routes accordingly.',
  },
  {
    id: 'speed',
    rule: 'Secondary roads posted 35 mph or less only',
    severity: 'medium',
    detail: 'If the posted limit is above 35, the cart does not belong on it.',
  },
];

export const GOLF_CART_RENTALS = [
  {
    id: 'grand-strand',
    name: 'Grand Strand Carts',
    phone: '843-267-7775',
    tel: '+18432677775',
    perk: 'Free delivery on rentals $300+',
  },
  {
    id: 'a-jax',
    name: 'A-Jax Golf Cart Rentals',
    phone: '843-421-1006',
    tel: '+18434211006',
    perk: 'Free delivery and pickup',
  },
  {
    id: 'vacation-cart',
    name: 'Vacation Cart Co.',
    phone: '843-704-1579',
    tel: '+18437041579',
    perk: 'Street-legal carts, delivered',
  },
];

export const GOLF_CART_WARNING =
  'Book 48 hours ahead in peak season. Mid-August on the Grand Strand is peak — same-day availability is unlikely.';
