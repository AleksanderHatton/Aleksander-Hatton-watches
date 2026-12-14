// Public editorial content: no invented reference specifications or showroom claims.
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
    title: 'Your first watch',
    summary: 'Start with what you wear most days, how the watch will fit and what you want to spend.',
    sections: [
      [
        'Set a budget you can live with',
        'Leave room for a shorter strap, a spare bracelet link or the next service. A £500 watch that fits you today can be the better buy than a £450 one that needs work. Ask what was last done and when.',
      ],
      [
        'Check the fit',
        'Wrap a strip of paper around your wrist where you wear a watch. Mark where it meets, then measure the strip with a ruler. Ask us to compare that number with the fitted bracelet and any spare links.',
      ],
      [
        'Look beyond case width',
        'The case size is usually its width across the dial, excluding the crown. Two 39 mm watches can feel very different. The distance between the ends of the lugs tells you how far the watch reaches across your wrist. Thickness matters too if you wear a shirt cuff.',
      ],
      [
        'Quartz or automatic?',
        'Most quartz watches run on a battery. They suit someone who wants to put the watch on and go. An automatic uses a spring wound by the movement of your wrist. If you leave it off for a few days, you may need to wind and reset it.',
      ],
      [
        'Read the condition notes',
        'Zoom in on the glass, bezel, case edges and clasp. A light scratch on a clasp is different from a chip in the glass. If you plan to swim with the watch, ask for a recent pressure test before relying on its original depth rating.',
      ],
      [
        'Find out what comes with it',
        'Papers usually means the original guarantee card or booklet. Check whether spare links, service receipts and the box are included. Save two or three watches using the heart and compare their photos, condition and prices.',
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
      'Delivery arrangements and any charges are confirmed before payment. Contact us if you need a particular arrival date or delivery outside the United Kingdom. Do not send a watch to us until we have agreed how it will be received.',
      'We will provide dispatch information for your order. Please ensure your delivery details are correct and contact us promptly about any delivery problem.',
    ],
  },
  returns: {
    title: 'Returns and cancellations',
    paragraphs: [
      'For online purchases, you can normally notify us of cancellation within 14 days of receiving the watch, then have another 14 days to return it. Contact inquiries@ahwatches.com with your order details for return instructions.',
      'For a qualifying cancellation, we refund the purchase and standard outbound delivery charge within 14 days of receiving the returned goods or evidence of return, whichever is earlier. You may inspect the watch as you would in a shop; a lawful deduction may apply for diminished value caused by handling beyond what is necessary.',
      'Your rights if goods are faulty or not as described remain unaffected. Sourcing an ordinary watch for you does not by itself remove cancellation rights. Any applicable exception for genuinely personalised or custom-made goods must be explained before purchase.',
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
      'We use the contact details, watch information, photographs and order details you provide to respond to enquiries, assess watches, manage accounts and fulfil purchases. We do not add you to a marketing list just because you submit an enquiry.',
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
      'Signing in uses essential browser storage. When you tap a heart, this browser stores the watch ID on your device so you can find it again. Tap the heart again to remove it. Our payment provider may use storage needed for payment and fraud prevention. This version does not load advertising pixels or third-party analytics scripts.',
      'If optional analytics or advertising is added later, the relevant consent choices and this notice must be updated before that tracking is enabled.',
    ],
  },
};
