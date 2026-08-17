/**
 * Organisation masters — formats, platforms, brands and the rest.
 *
 * Every one of these is DATA, not code. A new quick-commerce platform next
 * month is a row the user adds, not a deploy. Nothing in the app may hardcode
 * a platform name or branch on one.
 *
 * Records are archived, never deleted: a PO from 2024 must still resolve the
 * platform it was raised against, even after that platform is retired.
 */

export const uid = (p = 'id') => `${p}_${Math.random().toString(36).slice(2, 9)}`;

/** The entity types the Masters screen manages, and how each is shaped. */
export const ENTITIES = {
  formats: {
    label: 'Format',
    plural: 'Formats',
    hint: 'The business channel a PO arrives through.',
    fields: [{ k: 'name', label: 'Format name', required: true }],
  },
  platforms: {
    label: 'Platform',
    plural: 'Platforms / Customers',
    hint: 'The marketplace, chain or customer that raises the PO. Belongs to a format.',
    fields: [
      { k: 'name', label: 'Platform name', required: true },
      { k: 'formatId', label: 'Format', required: true, ref: 'formats' },
      { k: 'paymentTermDays', label: 'Default payment terms (days)', type: 'number' },
      // The dispatch sheet releases loads in a fixed customer order. Keeping it
      // as a number means a change of priority is an edit, not a deploy.
      { k: 'releasePriority', label: 'Loading release order', type: 'number',
        hint: 'Lower loads first. Blank means last.' },
      { k: 'appointmentFormat', label: 'Appointment booked via',
        hint: 'Portal, email or phone — the customer\'s required format.' },
    ],
  },
  brands: {
    label: 'Brand',
    plural: 'Brands',
    hint: 'Your brand the PO is raised against.',
    fields: [{ k: 'name', label: 'Brand name', required: true }],
  },
  distributors: {
    label: 'Distributor',
    plural: 'Distributors',
    hint: 'The billing entity, with its vendor code at the platform.',
    fields: [
      { k: 'name', label: 'Distributor name', required: true },
      { k: 'vendorCode', label: 'Vendor code', mono: true },
      // "Maan, Logus (GT/MT) — direct invoice will be generated. Delivery
      // challan will not be generated."
      { k: 'directInvoice', label: 'Bills direct (no delivery challan)', type: 'bool' },
    ],
  },
  locations: {
    label: 'Location',
    plural: 'Locations',
    hint: 'Region or state a DC sits in.',
    fields: [
      { k: 'name', label: 'Location', required: true },
      // "Advance payment (other-state parties excluding Gujarat & Maharashtra)
      // is essential for further process." Which states are exempt is data.
      { k: 'advanceExempt', label: 'Exempt from advance payment', type: 'bool' },
    ],
  },
  warehouses: {
    label: 'Warehouse',
    plural: 'Warehouses',
    hint: 'Where material dispatches from.',
    fields: [
      { k: 'name', label: 'Warehouse', required: true },
      { k: 'locationId', label: 'Location', ref: 'locations' },
    ],
  },
  transporters: {
    label: 'Transporter',
    plural: 'Transporters',
    hint: 'Who moves the material.',
    fields: [
      { k: 'name', label: 'Transporter', required: true },
      { k: 'approved', label: 'Approved for quotations', type: 'bool' },
      // The LR is requested in the vendor group — except where the transporter
      // issues it unprompted.
      { k: 'lrOnRequest', label: 'LR needs a group request', type: 'bool' },
    ],
  },
  logistics: {
    label: 'Logistics partner',
    plural: 'Logistics partners',
    hint: 'Aggregator or 3PL, when one is involved.',
    fields: [{ k: 'name', label: 'Logistics partner', required: true }],
  },
  people: {
    label: 'Person',
    plural: 'People',
    hint: 'Salespeople and the team who execute POs, and who signs off dispatch.',
    fields: [
      { k: 'name', label: 'Name', required: true },
      { k: 'role', label: 'Role', options: ['Sales', 'Dispatch', 'Operations', 'QC', 'Finance', 'Management'] },
    ],
  },
  vehicleTypes: {
    label: 'Vehicle category',
    plural: 'Vehicle categories',
    hint: 'Quotations are collected per category, with a loading capacity.',
    fields: [
      { k: 'name', label: 'Category', required: true },
      { k: 'capacityKg', label: 'Loading capacity (kg)', type: 'number' },
    ],
  },
  paymentTerms: {
    label: 'Payment term',
    plural: 'Payment terms',
    hint: 'Days from invoice to expected payment.',
    fields: [
      { k: 'name', label: 'Label', required: true },
      { k: 'days', label: 'Days', type: 'number', required: true },
    ],
  },
};

/* ------------------------------------------------------------ seed org --- */

const F = {
  quick: 'fmt_quick',
  modern: 'fmt_modern',
  govt: 'fmt_govt',
  general: 'fmt_general',
  horeca: 'fmt_horeca',
};

export function seedOrg() {
  const formats = [
    { id: F.quick, name: 'Quick Commerce', active: true },
    { id: F.modern, name: 'Modern Trade', active: true },
    { id: F.govt, name: 'Government Supply', active: true },
    { id: F.general, name: 'General Trade', active: true },
    { id: F.horeca, name: 'HoReCa', active: true },
  ];

  /**
   * `releasePriority` is the dispatch sheet's loading order — Walmart,
   * Reliance, Trent, Zepto, Swiggy, Innovative, Blinkit — carried as numbers on
   * the records so the order is edited, never coded. Star Bazaar is Trent's
   * hypermarket and BigBasket is Innovative Retail Concepts; the sheet names the
   * groups, the board names the customers.
   */
  const platforms = [
    // Quick commerce
    { id: 'plt_zepto', name: 'Zepto', formatId: F.quick, paymentTermDays: 30, releasePriority: 4, appointmentFormat: 'Portal', active: true },
    { id: 'plt_blinkit', name: 'Blinkit', formatId: F.quick, paymentTermDays: 30, releasePriority: 7, appointmentFormat: 'Portal', active: true },
    { id: 'plt_swiggy', name: 'Swiggy Instamart', formatId: F.quick, paymentTermDays: 30, releasePriority: 5, appointmentFormat: 'Portal', active: true },
    { id: 'plt_bigbasket', name: 'BigBasket', formatId: F.quick, paymentTermDays: 45, releasePriority: 6, appointmentFormat: 'Portal', active: true },
    { id: 'plt_amazon', name: 'Amazon', formatId: F.quick, paymentTermDays: 45, appointmentFormat: 'Portal', active: true },
    { id: 'plt_flipkart', name: 'Flipkart', formatId: F.quick, paymentTermDays: 45, appointmentFormat: 'Portal', active: true },
    { id: 'plt_scootsy', name: 'Scootsy', formatId: F.quick, paymentTermDays: 30, appointmentFormat: 'Email', active: true },
    // Modern trade
    { id: 'plt_walmart', name: 'Walmart Best Price', formatId: F.modern, paymentTermDays: 45, releasePriority: 1, appointmentFormat: 'Portal', active: true },
    { id: 'plt_reliance', name: 'Reliance Retail', formatId: F.modern, paymentTermDays: 60, releasePriority: 2, appointmentFormat: 'Portal', active: true },
    { id: 'plt_star', name: 'Star Bazaar', formatId: F.modern, paymentTermDays: 60, releasePriority: 3, appointmentFormat: 'Email', active: true },
    { id: 'plt_dmart', name: 'DMart', formatId: F.modern, paymentTermDays: 45, appointmentFormat: 'Email', active: true },
    // Government
    { id: 'plt_gem', name: 'GeM Portal', formatId: F.govt, paymentTermDays: 60, appointmentFormat: 'Portal', active: true },
    // General trade
    { id: 'plt_gt_west', name: 'GT — West Zone', formatId: F.general, paymentTermDays: 30, appointmentFormat: 'Phone', active: true },
    // HoReCa
    { id: 'plt_taj', name: 'Taj Hotels', formatId: F.horeca, paymentTermDays: 45, appointmentFormat: 'Email', active: true },
  ];

  const brands = [
    { id: 'brd_charliee', name: 'Charliee', active: true },
    { id: 'brd_tentreats', name: 'Ten Treats', active: true },
  ];

  const distributors = [
    // Logus and Maan bill direct — no delivery challan is raised for them.
    { id: 'dst_logus', name: 'Logus Sales Corporation', vendorCode: '731629', directInvoice: true, active: true },
    { id: 'dst_maan', name: 'Maan Enterprise', vendorCode: '509114', directInvoice: true, active: true },
    { id: 'dst_shree', name: 'Shree Enterprises', vendorCode: '448210', directInvoice: false, active: true },
  ];

  // Home states are exempt from the advance-payment rule; everywhere else pays
  // up front before the order moves.
  const locations = [
    { id: 'loc_gj', name: 'Gujarat', advanceExempt: true, active: true },
    { id: 'loc_mh', name: 'Maharashtra', advanceExempt: true, active: true },
    { id: 'loc_ka', name: 'Karnataka', advanceExempt: false, active: true },
    { id: 'loc_tg', name: 'Telangana', advanceExempt: false, active: true },
    { id: 'loc_hr', name: 'Haryana', advanceExempt: false, active: true },
    { id: 'loc_dl', name: 'Delhi NCR', advanceExempt: false, active: true },
  ];

  const warehouses = [
    { id: 'wh_ahm', name: 'Ahmedabad Plant', locationId: 'loc_gj', active: true },
    { id: 'wh_bhiwandi', name: 'Bhiwandi Depot', locationId: 'loc_mh', active: true },
  ];

  const transporters = [
    { id: 'trn_vrl', name: 'VRL Logistics', approved: true, lrOnRequest: true, active: true },
    { id: 'trn_gati', name: 'Gati', approved: true, lrOnRequest: true, active: true },
    { id: 'trn_safe', name: 'Safexpress', approved: true, lrOnRequest: true, active: true },
    // SBS is the sheet's one exception — its LR does not need a group request.
    { id: 'trn_sbs', name: 'SBS Transport', approved: true, lrOnRequest: false, active: true },
  ];

  const logistics = [
    { id: 'lgp_delhivery', name: 'Delhivery', active: true },
    { id: 'lgp_bluedart', name: 'Blue Dart', active: true },
  ];

  const people = [
    { id: 'per_priya', name: 'Priya Shah', role: 'Dispatch', active: true },
    { id: 'per_amit', name: 'Amit Patel', role: 'Sales', active: true },
    { id: 'per_ravi', name: 'Ravi Kumar', role: 'Dispatch', active: true },
    { id: 'per_krupa', name: 'Krupa Mehta', role: 'Sales', active: true },
    { id: 'per_jignesh', name: 'Jignesh Rana', role: 'QC', active: true },
    { id: 'per_neha', name: 'Neha Joshi', role: 'Finance', active: true },
  ];

  const vehicleTypes = [
    { id: 'veh_tata407', name: 'Tata 407', capacityKg: 2500, active: true },
    { id: 'veh_eicher14', name: 'Eicher 14 ft', capacityKg: 4000, active: true },
    { id: 'veh_eicher17', name: 'Eicher 17 ft', capacityKg: 7000, active: true },
    { id: 'veh_19ft', name: '19 ft container', capacityKg: 9000, active: true },
    { id: 'veh_32ft', name: '32 ft container', capacityKg: 16000, active: true },
  ];

  const paymentTerms = [
    { id: 'pt_30', name: '30 days', days: 30, active: true },
    { id: 'pt_45', name: '45 days', days: 45, active: true },
    { id: 'pt_60', name: '60 days', days: 60, active: true },
    { id: 'pt_90', name: '90 days', days: 90, active: true },
  ];

  return {
    formats, platforms, brands, distributors, locations,
    warehouses, transporters, logistics, people, vehicleTypes, paymentTerms,
  };
}

/* --------------------------------------------------------------- lookup --- */

/**
 * Resolve an id to its record. Archived records still resolve — historical POs
 * must keep rendering the platform they were raised against.
 */
export const byId = (org, type, id) => (org[type] ?? []).find((r) => r.id === id) ?? null;

export const nameOf = (org, type, id) => byId(org, type, id)?.name ?? '—';

/** Only active records are offered when creating something new. */
export const activeOf = (org, type) => (org[type] ?? []).filter((r) => r.active !== false);

export const platformsForFormat = (org, formatId) =>
  activeOf(org, 'platforms').filter((p) => !formatId || p.formatId === formatId);

/** A record is in use if any PO references it — archive rather than delete. */
export function usageCount(pos, type, id) {
  const key = {
    formats: 'formatId', platforms: 'platformId', brands: 'brandId',
    distributors: 'distributorId', locations: 'locationId', warehouses: 'warehouseId',
    transporters: 'transporterId', logistics: 'logisticsId',
  }[type];
  if (!key) {
    if (type === 'people')
      return pos.filter((p) =>
        p.assignedTo === id || p.salesperson === id ||
        p.segregatedBy === id || p.verifiedBy === id || p.qcBy === id).length;
    if (type === 'paymentTerms') return pos.filter((p) => p.paymentTermId === id).length;
    if (type === 'vehicleTypes')
      return pos.filter((p) => (p.freight?.quotes ?? []).some((q) => q.vehicleType === id)).length;
    return 0;
  }
  return pos.filter((p) => p[key] === id).length;
}

/**
 * The dispatch sheet's release order. Platforms without a priority load last,
 * in name order, so an unranked platform is never silently first.
 */
export const releaseRank = (org, platformId) => {
  const p = byId(org, 'platforms', platformId);
  const n = Number(p?.releasePriority);
  return Number.isFinite(n) && n > 0 ? n : 999;
};

export const approvedTransporters = (org) =>
  activeOf(org, 'transporters').filter((t) => t.approved !== false);
