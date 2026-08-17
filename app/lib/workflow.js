/**
 * The documented process, as data.
 *
 * Two source documents define how a sales order actually runs here, and this
 * file is the single transcription of both. Nothing else in the app may
 * restate a stage, a check point or an SLA — the stepper, the detail panels,
 * the dispatch desk, the reports and the blockers all read from here.
 *
 *   · Sales_Order_Processing_Flow.pdf — the eleven-stage order flow, the nine
 *     verification check points, the correction loop, and the validity /
 *     appointment collision rule.
 *   · Dispatch_Working.xlsx — the Dispatch department's nineteen workings,
 *     their check points, the two response SLAs, and the release order.
 *
 * The PDF's stage order is authoritative and differs from what the app used to
 * assume: the proforma invoice and the delivery challan come BEFORE the tax
 * invoice, and the appointment is taken AFTER material dispatch, not before.
 */

/* ------------------------------------------------------- verification --- */

/**
 * The nine check points, in the order both documents list them. A PO cannot
 * be verified until each is either passed or explicitly flagged — a flag is
 * what sends the PO back to the buyer for correction.
 */
export const CHECKPOINTS = [
  { k: 'productName', label: 'Product name' },
  { k: 'weight',      label: 'Gram / weight' },
  { k: 'mrp',         label: 'MRP' },
  { k: 'margin',      label: 'Margin' },
  { k: 'packSize',    label: 'Pack size' },
  { k: 'barcode',     label: 'Barcode' },
  { k: 'quantity',    label: 'Quantity' },
  { k: 'rate',        label: 'Rate' },
  { k: 'validity',    label: 'PO validity / expiry date' },
];

export const CHECK_STATE = { OK: 'ok', FLAG: 'flag' };

/**
 * "GT : Initiate PI directly after verification. MT : Follow all check points
 * properly." General Trade is exempted from the full sheet — it still records
 * the read, but only the four commercial points gate the PI.
 */
export const GT_CHECKPOINTS = ['productName', 'quantity', 'rate', 'validity'];

export const checkpointsFor = (formatName) =>
  formatName === 'General Trade'
    ? CHECKPOINTS.filter((c) => GT_CHECKPOINTS.includes(c.k))
    : CHECKPOINTS;

/* ------------------------------------------------------------- the SLAs -- */

/** Both are wall-clock minutes from PO receipt, and both come from the sheet. */
export const SLA = {
  acknowledge: { minutes: 5, label: 'Validate the PO', note: 'Response time to validate is within 5 minutes.' },
  pi:          { minutes: 20, label: 'Raise the PI', note: 'Prepare within 20 minutes with accurate detailing.' },
};

export const RECEIPT_CHANNELS = ['Email', 'WhatsApp', 'Portal', 'Phone'];

/* ------------------------------------------------------- the eleven ----- */

/**
 * The lifecycle. `n` is the stage number in the PDF; `delivery` carries no
 * number because the PDF folds the customer's delivery confirmation into the
 * GRN stage while the dispatch sheet makes it a working of its own.
 *
 * `conditional` stages only appear once something has forced them: a failed
 * check point, or an appointment that lands past PO expiry.
 */
export const STAGES = [
  { key: 'received', n: 1, label: 'PO received', short: 'Received',
    owner: 'Dispatch', dateOf: (po) => po.poDate,
    detail: 'Received from the customer on email or WhatsApp.' },

  { key: 'verified', n: 2, label: 'PO verification', short: 'Verified',
    owner: 'Dispatch', dateOf: (po) => po.verifiedDate,
    detail: 'All nine check points read against the document.' },

  { key: 'correction', n: 2, label: 'Sent for correction', short: 'Correction',
    owner: 'Dispatch', conditional: true, dateOf: (po) => lastCorrection(po)?.sentAt ?? null,
    detail: 'A check point failed — the buyer must reissue the PO.' },

  { key: 'pi', n: 3, label: 'Proforma invoice', short: 'PI',
    owner: 'Dispatch', dateOf: (po) => po.piDate,
    detail: 'Raised against the verified PO, within 20 minutes.' },

  { key: 'challan', n: 4, label: 'Delivery challan / readiness', short: 'Challan',
    owner: 'Sales', dateOf: (po) => po.challanDate,
    detail: 'Ready and pending quantity, with the pending SKU list.' },

  { key: 'invoice', n: 5, label: 'Tax invoice + e-way bill', short: 'Invoice',
    owner: 'Sales', dateOf: (po) => po.invoiceDate,
    detail: 'Tax invoice with the PO attached, then the e-way bill.' },

  { key: 'dispatch', n: 6, label: 'Material dispatch', short: 'Dispatch',
    owner: 'Dispatch', dateOf: (po) => po.dispatchDate,
    detail: 'Transporter, LR number, LR date and number of packages.' },

  { key: 'appointment', n: 7, label: 'Appointment', short: 'Appointment',
    owner: 'Dispatch', dateOf: (po) => po.appointmentDate,
    detail: "Taken in the customer's required format, after dispatch." },

  { key: 'validity', n: 8, label: 'Validity & appointment update', short: 'Extension',
    owner: 'Sales', conditional: true, dateOf: (po) => lastExtension(po)?.receivedAt ?? null,
    detail: 'The PO expires before the appointment — extend it.' },

  { key: 'delivery', n: null, label: 'Delivery confirmation', short: 'Delivered',
    owner: 'Dispatch', dateOf: (po) => po.deliveryDate,
    detail: 'Confirmed by the customer on email.' },

  { key: 'grn', n: 9, label: 'GRN', short: 'GRN',
    owner: 'Sales', dateOf: (po) => po.grnDate,
    detail: 'PO → invoice → received → accepted → rejected, with remarks.' },

  { key: 'advice', n: 10, label: 'Payment advice', short: 'Advice',
    owner: 'Finance', dateOf: (po) => po.paymentAdviceDate,
    detail: 'Matched against the PO and the invoice.' },

  { key: 'payment', n: 11, label: 'Order closed', short: 'Closed',
    owner: 'Finance', dateOf: (po) => po.paymentReceivedDate,
    detail: 'Payment received and every document completed.' },
];

export const STAGE_BY_KEY = new Map(STAGES.map((s) => [s.key, s]));

/** The stages a PO walks when nothing goes wrong. */
export const MAIN_STAGES = STAGES.filter((s) => !s.conditional);

export const lastCorrection = (po) => (po.corrections?.length ? po.corrections[po.corrections.length - 1] : null);
export const lastExtension = (po) => (po.validityHistory?.length ? po.validityHistory[po.validityHistory.length - 1] : null);

/** A correction is open once it is sent and until the corrected PO is back. */
export const openCorrection = (po) => {
  const c = lastCorrection(po);
  return c && !c.receivedAt ? c : null;
};

export const openExtension = (po) => {
  const e = lastExtension(po);
  return e && !e.receivedAt ? e : null;
};

/* ---------------------------------------------------- the dispatch sheet -- */

/**
 * The nineteen workings, verbatim in intent, from Dispatch_Working.xlsx.
 * `stage` anchors each to the order flow so the desk can group them; `checks`
 * are the sheet's own check points, which become the tick list on the PO.
 */
export const SOP = [
  { id: 'receive', stage: 'received', label: 'Receive & validate the PO',
    sla: 'acknowledge',
    work: 'Receive the PO from the customer on email or WhatsApp and validate it within 5 minutes.',
    checks: ['All nine check points read', 'GT goes straight to PI after verification'] },

  { id: 'pi', stage: 'pi', label: 'Create the proforma invoice', sla: 'pi',
    work: 'Create the PI from the verified PO within 20 minutes, with accurate detailing.',
    checks: ['Every check point carried onto the PI'] },

  { id: 'advance', stage: 'pi', label: 'Advance payment',
    work: 'Advance payment is essential before any further step for parties outside Gujarat and Maharashtra.',
    checks: ['Advance received and referenced'], conditional: 'advance' },

  { id: 'email_pi', stage: 'challan', label: 'Email PI & PO to dispatch',
    work: 'Email the PI and the PO to the dispatch team for material planning.',
    checks: [] },

  { id: 'print', stage: 'challan', label: 'Print PI & PO',
    work: 'The dispatch team prints the PI and the PO.',
    checks: ['PI and PO are the same', 'Signature and date on both'] },

  { id: 'quote', stage: 'challan', label: 'Collect vehicle quotations',
    work: 'Collect transport quotations from approved vendors; the request goes to the vendor group.',
    checks: ['Pick-up point', 'Drop point', 'Vehicle category', 'Timing', 'Loading capacity', 'Weight', 'CBM'] },

  { id: 'negotiate', stage: 'challan', label: 'Negotiate the rate',
    work: 'Negotiate with the vendor where possible before finalising.', checks: [] },

  { id: 'confirm_vehicle', stage: 'challan', label: 'Finalise the vehicle',
    work: 'Confirm the finalised vehicle in the vendor group.', checks: [] },

  { id: 'segregate', stage: 'challan', label: 'Segregate material from FG',
    work: 'Segregate the material from the finished-goods area against the PI.',
    checks: ['Signed by the person who segregated', 'Signed by the person who verified against the PI'] },

  { id: 'labels', stage: 'challan', label: 'Print final labels',
    work: 'Print the packaging labels in the prescribed sequence.',
    checks: ['Trade (MT / GT)', 'Customer', 'Drop point — city (state)', 'PO number', 'Number of boxes', 'Dispatch date'] },

  { id: 'scan_sales', stage: 'challan', label: 'Scan PO & PI to sales',
    work: 'Email the PO and PI scans to sales for system entry and stock adjustment; the delivery challan number comes back and goes on the PI.',
    checks: ['Delivery challan number written on the PI'],
    note: 'Direct-invoice distributors raise no delivery challan.' },

  { id: 'load_plan', stage: 'invoice', label: 'Plan the loading',
    work: 'Plan vehicle loading against the verified PI.',
    checks: ['Product code', 'Product name', 'Quantity', 'Party name', 'Drop point', 'Number of boxes',
             'Verifier signed the PO and the PI', 'Segregator signed the PI'] },

  { id: 'qc_vehicle', stage: 'invoice', label: 'QC vehicle inspection',
    work: 'QC inspects the vehicle when it reaches the unit.',
    checks: ['Vehicle photo on arrival', 'Driver name', 'Driving licence', 'Contact number shared with sales'] },

  { id: 'load', stage: 'invoice', label: 'Load the vehicle',
    work: 'Begin loading against the PI, in the priority release order.', checks: [] },

  { id: 'pi_final', stage: 'invoice', label: 'PI scan → tax invoice → e-way bill',
    work: 'Submit the loaded PI scan to sales; the tax invoice is generated and shared for confirmation, and the e-way bill follows that confirmation.',
    checks: ['Two signatures on the PI', 'Tax invoice confirmed', 'E-way bill generated after confirmation'] },

  { id: 'docs_driver', stage: 'dispatch', label: 'Hand documents to the driver',
    work: 'Give the tax invoice and the e-way bill to the vehicle driver.', checks: [] },

  { id: 'lr', stage: 'dispatch', label: 'Request the LR',
    work: 'Message the transporter group for the LR.', checks: ['LR number received', 'LR date recorded'],
    note: 'Not required for transporters that issue their own LR without a request.' },

  { id: 'records', stage: 'dispatch', label: 'Update the daily register',
    work: 'Maintain the dispatch data and records daily with accurate information.', checks: [] },

  { id: 'confirm_delivery', stage: 'delivery', label: 'Confirm delivery with the customer',
    work: 'Take written confirmation from the customer that the material was delivered.',
    checks: ['PO quantity', 'Invoice quantity', 'Received quantity', 'Remarks'] },
];

export const SOP_BY_ID = new Map(SOP.map((s) => [s.id, s]));

export const sopForStage = (stageKey) => SOP.filter((s) => s.stage === stageKey);

/** The label print sequence, straight from the sheet. */
export const LABEL_SEQUENCE = [
  'Trade — MT (Modern Trade) or GT (General Trade)',
  'Customer',
  'Drop point — City (State)',
  'PO number',
  'Number of boxes',
  'Dispatch date',
];

/** The vehicle quotation fields the sheet requires before a rate is accepted. */
export const QUOTE_FIELDS = [
  { k: 'vendor', label: 'Vendor', required: true },
  { k: 'pickup', label: 'Pick-up point' },
  { k: 'drop', label: 'Drop point' },
  { k: 'vehicleType', label: 'Vehicle category' },
  { k: 'timing', label: 'Timing' },
  { k: 'capacityKg', label: 'Loading capacity (kg)', type: 'number' },
  { k: 'weightKg', label: 'Weight (kg)', type: 'number' },
  { k: 'cbm', label: 'CBM', type: 'number' },
  { k: 'rate', label: 'Quoted rate (₹)', type: 'number', required: true },
];

/* ------------------------------------------------------ SOP completion --- */

export const sopState = (po, id) => po.sop?.[id] ?? null;
export const sopDone = (po, id) => Boolean(po.sop?.[id]?.done);

/**
 * How far through the sheet a PO is. Conditional workings drop out when they
 * do not apply, so a Gujarat PO is not permanently 95% complete because it
 * never needed an advance.
 */
export function sopProgress(po, { advanceRequired = false } = {}) {
  const applicable = SOP.filter((s) => s.conditional !== 'advance' || advanceRequired);
  const done = applicable.filter((s) => sopDone(po, s.id)).length;
  return { done, total: applicable.length, pct: applicable.length ? (done / applicable.length) * 100 : 0 };
}
