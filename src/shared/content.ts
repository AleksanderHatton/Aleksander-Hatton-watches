// Public editorial content: no invented reference specifications or showroom claims.
export const founder = {
  name: 'Leo Aleksander Hatton',
  shortName: 'Leo Hatton',
  portrait: '/media/leo-hatton.jpg',
  jobTitle: 'Founder & CEO',
};

// One source for the customer-facing terms, product markup and Merchant Center feed.
export const ukDelivery = {
  country: 'GB',
  currency: 'GBP',
  price: 0,
  dispatch: { min: 0, max: 2 },
  transit: { min: 1, max: 3 },
} as const;
export const deliverySummary =
  `Free UK delivery. We dispatch in ${ukDelivery.dispatch.min}–${ukDelivery.dispatch.max} working days. ` +
  `Allow another ${ukDelivery.transit.min}–${ukDelivery.transit.max} working days for delivery.`;

export const buyingBrands: Record<string, { name: string; models: string; detail: string }> = {
  'tag-heuer': {
    name: 'TAG Heuer',
    models: 'Aquaracer, Carrera, Formula 1, Link and Monaco',
    detail:
      'The full reference, quartz or mechanical movement, bracelet length and chronograph operation help us assess your TAG Heuer. Photograph the caseback and clasp as well as the dial; mention any replacement bezel, crystal or bracelet parts.',
  },
  longines: {
    name: 'Longines',
    models: 'HydroConquest, Conquest, DolceVita and other Longines collections',
    detail:
      'Longines references can look similar across different case sizes. Include the complete caseback reference, dimensions if known, and photos of the bracelet or strap. Please mention crown, bezel, crystal or timekeeping problems.',
  },
  breitling: {
    name: 'Breitling',
    models: 'Chronomat, Colt, Superocean and other Breitling collections',
    detail:
      'Tell us whether the chronograph starts, stops and resets, and whether all bracelet links and clasp parts are present. Service paperwork and clear caseback photographs are useful; do not open the watch just to submit a valuation.',
  },
  tudor: {
    name: 'Tudor',
    models: 'Black Bay, Pelagos, Prince and vintage Tudor watches',
    detail:
      'For vintage Tudor watches, originality and replacement parts can materially affect an offer. Include what you know about the dial, hands, bracelet and servicing without guessing. Wear and age are assessed from the individual example.',
  },
};
export const guides: Record<string, { title: string; summary: string; sections: [string, string][] }> = {
  'your-first-watch': {
    title: 'First watch guide',
    summary:
      'Picture a normal Tuesday. What are you wearing, where are you going and what would you like to see when you look at your wrist?',
    sections: [
      [
        'Pick a style you’ll wear',
        'A clean dial is easy to read at a glance. A chronograph adds a stopwatch and small dials. A sports watch can bring colour and a more substantial feel. Compare the three models from our homepage below.',
      ],
      [
        'Quartz or automatic?',
        'The movement is the engine inside the watch. Your routine is a good way to choose between the two.',
      ],
      [
        'Find a comfortable size',
        'Case size is the width of the watch, usually measured across the dial without the winding crown. A few millimetres can make a big difference.',
      ],
      [
        'Choose a strap or bracelet',
        'Steel works well for daily wear and can usually be resized by adding or removing links. Leather sits softly under a cuff. Fabric is light and casual. If you like the watch but want a different strap, check that a replacement will fit before you buy.',
      ],
      [
        'Decide what you want to spend',
        'Allow for a strap, a spare link or a service if one is due. A £500 watch with the right fit and a recent service can cost less overall than a £450 example that needs work.',
      ],
      [
        'Compare two listings',
        'Save your favourites with the heart. When you come back, check the reference, the condition and what’s included. Two watches with the same model name can have different sizes or movements.',
      ],
    ],
  },
  'owning-a-watch': {
    title: 'Aftercare',
    summary:
      'Most watches go years between full services. Day to day, a good fit and a quick wipe with a soft cloth go a long way.',
    sections: [
      [
        'When your watch arrives',
        'Check the fit before wearing it out. The watch should stay in place without pinching. A watchmaker can adjust a steel bracelet for you. Keep any spare links, receipts and service records together.',
      ],
      [
        'Will it need a service every year?',
        'Usually, no. Longines recommends a full service every six to eight years for mechanical watches. TAG Heuer recommends five years for a complete service. Your model, how you wear it and its condition all matter.',
      ],
      [
        'What does a service cost?',
        'A battery change, a water-resistance check and a complete service are different jobs. For a full mechanical service, a watchmaker takes the movement apart, cleans and lubricates it, then checks how it runs. Ask for a written estimate before agreeing to work.',
      ],
      [
        'What if it stops?',
        'An automatic can stop after a few days off your wrist. That’s normal once its stored energy runs out. Follow the instructions for your model to wind it and reset the time. On a quartz watch, the battery is often the first thing to check. Have a flat battery replaced promptly.',
      ],
      [
        'Does it need polishing?',
        'Only if the marks bother you. Fine scratches on a clasp are part of everyday wear and don’t affect timekeeping. Polishing removes a little metal, so doing it too often can soften the edges of the case. If you like the original finish, ask the watchmaker to leave it as it is.',
      ],
      [
        'Can I swim with it?',
        'Seals age. If you plan to swim, check that the model is suitable and ask when it last passed a pressure test. An annual water-resistance check may be sensible for regular swimming. It’s a separate check from a full service. Keep leather straps dry.',
      ],
      [
        'When to ask for help',
        'If the glass fogs on the inside, keep the watch dry and contact a watchmaker promptly. A sudden change in timekeeping or repeated stopping after winding is also worth a check. If you’ve just bought it from us, get in touch before arranging work.',
      ],
    ],
  },

  'find-your-watch-reference': {
    title: 'How to find your watch reference',
    summary: 'Identify the model before requesting a valuation or comparing watches.',
    sections: [
      [
        'Reference and serial are different',
        'A model reference identifies a design or variant. A serial identifies an individual watch. Do not substitute one for the other when comparing listings. Avoid publishing a full serial number in public photos.',
      ],
      [
        'Start with the paperwork and caseback',
        'Look at the warranty card, original invoice and visible caseback markings. Placement varies by brand and model. A bracelet code may identify only the bracelet. Do not open the case or remove parts solely to find a reference.',
      ],
      [
        'Keep the complete code',
        'Include letters, dots and suffixes when you can verify them. Similar references may have different movements, case sizes or bracelets. If you are unsure, send clear photographs and say the reference is unknown.',
      ],
    ],
  },
  'pre-owned-watch-condition': {
    title: 'Comparing pre-owned watch condition',
    summary: 'Look beyond a condition label when choosing a pre-owned watch.',
    sections: [
      [
        'Inspect the actual example',
        'Use photographs of the dial, hands, case, crystal, bezel, crown, clasp and caseback. Ask for another angle if reflections obscure a mark. A generic model photograph cannot establish the condition of a particular watch.',
      ],
      [
        'Separate appearance from function',
        'Ask about timekeeping, winding or battery operation, date change and chronograph functions where applicable. A polished case does not establish service history. Only rely on water-resistance claims supported by an appropriate recent test.',
      ],
      [
        'Check what is included',
        'Compare bracelet fit and spare links, box, papers and documented service work. “Box and papers” should describe the supplied items, not imply that a manufacturer warranty remains active. Read the individual listing and ask about anything unclear.',
      ],
    ],
  },
};
export const policies: Record<string, { title: string; paragraphs: string[] }> = {
  shipping: {
    title: 'Delivery',
    paragraphs: [
      deliverySummary,
      'Contact us if you need a particular arrival date or delivery outside the United Kingdom. Do not send a watch to us until we have agreed how it will be received.',
      'We will provide dispatch information for your order. Please ensure your delivery details are correct and contact us promptly about any delivery problem.',
    ],
  },
  returns: {
    title: 'Returns and cancellations',
    paragraphs: [
      'For online purchases, you can normally notify us of cancellation within 14 days of receiving the watch, then have another 14 days to return it. Contact inquiries@ahwatches.com with your order details for return instructions.',
      'For a qualifying cancellation, we refund the purchase and standard outbound delivery charge within 14 days of receiving the returned goods or evidence of return, whichever is earlier. You may inspect the watch as you would in a shop; a lawful deduction may apply for diminished value caused by handling beyond what is necessary.',
      'Your rights if goods are faulty or not as described remain unaffected. Any applicable exception for genuinely personalised or custom-made goods must be explained before purchase.',
    ],
  },
  warranty: {
    title: 'Warranty and inspection information',
    paragraphs: [
      'Any additional warranty, documented service work or inspection findings are stated in the individual watch listing or confirmed in writing before purchase. Do not assume a manufacturer warranty is active merely because papers are supplied.',
      'Please ask about function, service history or pressure testing if the listing does not specify it. Your statutory consumer rights apply independently of any additional warranty.',
    ],
  },
  privacy: {
    title: 'Privacy',
    paragraphs: [
      'When you create an account, your browser checks your chosen password against Pwned Passwords. The service receives the first five characters of a password hash and your network address. Your browser compares the results locally. The check sends no password, full hash, name or email address to that service.',
      'We use the contact details, watch information, photographs and order details you provide to respond to enquiries, assess watches, manage accounts and fulfil purchases. We do not add you to a marketing list just because you submit an enquiry.',
      'When you request a condition report, we record your email address, the watch and the time of the request. A cookie gives this browser access to that report for one hour. We do not subscribe you to marketing or send a sign-in email.',
      'Our hosting, database, payment and email providers process information necessary to deliver these services. Customer valuation photographs are stored privately; catalogue photographs are public. Stripe handles payment information.',
      'Contact inquiries@ahwatches.com about access, correction or deletion of your information. Some records may need to be retained for legal or accounting obligations. Never include payment card details or identity documents in a general enquiry.',
    ],
  },
  terms: {
    title: 'Terms of service',
    paragraphs: [
      'Aleksander Hatton is an independent watch dealer. Brand names identify the watches offered and do not imply an authorised dealership or affiliation.',
      'Photograph-based estimates are provisional. Any final buying offer depends on inspection, authenticity, condition and agreement with the owner. Please disclose known repairs, replacement parts and faults.',
      'Each listing describes an individual pre-owned watch. Availability is checked when starting checkout. We confirm payment from the payment processor; a return to the website alone is not proof that funds have been received. Contact us about any discrepancy.',
    ],
  },
  cookie: {
    title: 'Cookies and storage',
    paragraphs: [
      'Opening a condition report sets an essential cookie for that watch for one hour. The cookie contains a random access code. Your email address stays out of the cookie and the link.',
      'Signing in uses essential browser storage. When you tap a heart, this browser stores the watch ID on your device so you can find it again. Tap the heart again to remove it. Our payment provider may use storage needed for payment and fraud prevention. This version does not load advertising pixels or third-party analytics scripts.',
      'If optional analytics or advertising is added later, the relevant consent choices and this notice must be updated before that tracking is enabled.',
    ],
  },
  photography: {
    title: 'Photography and film',
    paragraphs: [
      'Licensed watch photographs illustrate the homepage, About page and first watch guide. Each inventory listing shows photographs of the individual watch and its condition.',
      'We edited selected photographs into short films and used still frames from those films as preview images. The credits and licences are listed below.',
      'The equipment photographs on the About page illustrate the work behind each listing. They were taken by the photographers credited below.',
    ],
  },
};
