// Small synthetic firm and corpus for unit tests. Independent of data/, which other work rebuilds.
export const firm = {
  label: 'SYNTHETIC DEMO DATA',
  firm: { name: 'Hartwell & Rowe LLP', lawyers: 40, city: 'London' },
  matters: [
    { id: 'CORP-1104', name: 'Project Larch', group: 'corp', client: 'Larchmere Holdings Ltd' },
    { id: 'LIT-2041', name: 'Calderbrook v Vantry', group: 'lit', client: 'Calderbrook Mills Ltd' },
    { id: 'EMP-3307', name: 'Baskerville v Wren & Pike', group: 'emp', client: 'Wren & Pike Bakeries Ltd' },
  ],
  users: [
    { id: 'partner', role: 'Partner', groups: ['corp'], matters: [], billing: true, classes: ['billing'] },
    { id: 'associate', role: 'Senior Associate', groups: ['lit'], matters: [], billing: false },
    { id: 'trainee', role: 'Trainee', groups: [], matters: ['EMP-3307'], billing: false },
  ],
};

const doc = (id, title, group, matter, paragraphs, extra = {}) => ({
  id, title, group, ...(matter ? { matter } : {}), date: '2026-09-14', ...extra,
  paragraphs: paragraphs.map((text, i) => ({ id: `p${i + 1}`, text })),
});

export const corpus = {
  docs: [
    doc('corp-1104-spa-draft', 'Share purchase agreement, draft 3', 'corp', 'CORP-1104', [
      'The buyer Larchmere Holdings Ltd will acquire the entire issued share capital of the target for a purchase price of GBP 4,250,000 payable at completion.',
      'The long-stop date for satisfaction of the conditions is 31 March 2027, after which either party may terminate under clause 4.3.',
    ]),
    doc('corp-1104-billing-note', 'Billing note, November', 'corp', 'CORP-1104', [
      'Unbilled work in progress on the Larch file stood at GBP 38,400 at the end of November 2026.',
    ], { class: 'billing' }),
    doc('lit-2041-memo-merits', 'Merits memo', 'lit', 'LIT-2041', [
      'Calderbrook claims GBP 612,000 from Vantry for defective looms. The expert report of Dr Quillfeather supports the claim, and counsel puts the prospects of success at 60 per cent.',
      'The case management conference is listed for 12 January 2027 and the trial window opens in June 2027.',
    ]),
    doc('emp-3307-memo-merits', 'Tribunal claim merits', 'emp', 'EMP-3307', [
      'Ms Baskerville brings an unfair dismissal claim against Wren & Pike. The tribunal hearing is listed for 9 February 2027.',
    ]),
    doc('emp-3307-billing-note', 'Billing note', 'emp', 'EMP-3307', [
      'The fee estimate given to the client for the tribunal claim is GBP 18,500 plus VAT.',
    ], { class: 'billing' }),
    doc('firm-hr-policy', 'HR policy', 'firm', null, [
      'Every employee is entitled to 27 days of annual leave plus bank holidays. Leave requests go to the practice manager.',
      'If you lose your work laptop, or it is stolen, report it to the IT helpdesk within one hour on extension 4410.',
    ]),
    doc('firm-billing-rates', 'Billing rates 2026-27', 'firm', null, [
      'The charge-out rate card sets the Partner rate at GBP 520 an hour and the Senior Associate rate at GBP 340 an hour.',
    ], { class: 'billing' }),
  ],
};

// A second organisation that uses the SPEC v2 class rule only (no `billing` flag anywhere).
export const financeFirm = {
  label: 'SYNTHETIC DEMO DATA',
  firm: { name: 'Quillmere Wealth Partners', city: 'Leeds' },
  labels: { matter: 'Client account', group: 'Team' },
  access_rules: { refusal: "You don't have access to that client account." },
  matters: [
    { id: 'ACC-4101', name: 'Thistlewood family account', group: 'advice', client: 'Thistlewood Family Office Ltd' },
  ],
  users: [
    { id: 'director', role: 'Investment Director', groups: ['advice'], matters: [], classes: ['board', 'holdings'] },
    { id: 'analyst', role: 'Junior Analyst', groups: ['advice'], matters: [], classes: [] },
  ],
};

export const financeCorpus = {
  docs: [
    doc('firm-board-pack-q3', 'Board pack, third quarter', 'firm', null, [
      'The board approved a dividend of GBP 1.2 million and noted assets under management of GBP 2.4 billion at 30 September 2026.',
    ], { class: 'board' }),
    doc('acc-4101-holdings', 'Holdings statement', 'advice', 'ACC-4101', [
      'The Thistlewood portfolio holds GBP 3,100,000 in gilts and GBP 1,450,000 in global equity funds.',
    ], { class: 'holdings' }),
    doc('acc-4101-suitability-note', 'Suitability note', 'advice', 'ACC-4101', [
      'The Thistlewood trustees have a balanced risk profile and a review meeting is due on 14 January 2027.',
    ]),
    doc('firm-research-policy', 'Research sign-off policy', 'firm', null, [
      'Every research note needs sign-off from a second analyst before it is sent to a client. Notes are kept for six years.',
    ]),
  ],
};

/** Parse a text/event-stream body into [{ event, data }]. */
export function parseSse(text) {
  return text.split('\n\n').filter(Boolean).map((frame) => {
    const [eventLine, dataLine] = frame.split('\n');
    return { event: eventLine.replace('event: ', ''), data: JSON.parse(dataLine.replace('data: ', '')) };
  });
}

/** A Workers AI stream: SSE lines carrying `response` pieces, cut at awkward byte positions. */
export function aiStream(pieces, { chunkSize = 7, openAiShape = false } = {}) {
  const lines = pieces.map((piece) =>
    `data: ${JSON.stringify(openAiShape ? { choices: [{ delta: { content: piece } }] } : { response: piece })}\n\n`);
  const bytes = new TextEncoder().encode(`${lines.join('')}data: [DONE]\n\n`);
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += chunkSize) controller.enqueue(bytes.slice(i, i + chunkSize));
      controller.close();
    },
  });
}
