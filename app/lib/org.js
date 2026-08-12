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
    ],
  },
  locations: {
    label: 'Location',
    plural: 'Locations',
    hint: 'Region or state a DC sits in.',
    fields: [{ k: 'name', label: 'Location', required: true }],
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
    fields: [{ k: 'name', label: 'Transporter', required: true }],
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
    hint: 'Salespeople and the team who execute POs.',
    fields: [
      { k: 'name', label: 'Name', required: true },
      { k: 'role', label: 'Role', options: ['Sales', 'Operations', 'Finance', 'Management'] },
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

  const platforms = [
    // Quick commerce
    { id: 'plt_zepto', name: 'Zepto', formatId: F.quick, paymentTermDays: 30, active: true },
    { id: 'plt_blinkit', name: 'Blinkit', formatId: F.quick, paymentTermDays: 30, active: true },
    { id: 'plt_swiggy', name: 'Swiggy Instamart', formatId: F.quick, paymentTermDays: 30, active: true },
    { id: 'plt_bigbasket', name: 'BigBasket', formatId: F.quick, paymentTermDays: 45, active: true },
    { id: 'plt_amazon', name: 'Amazon', formatId: F.quick, paymentTermDays: 45, active: true },
    { id: 'plt_flipkart', name: 'Flipkart', formatId: F.quick, paymentTermDays: 45, active: true },
    { id: 'plt_scootsy', name: 'Scootsy', formatId: F.quick, paymentTermDays: 30, active: true },
    // Modern trade
    { id: 'plt_dmart', name: 'DMart', formatId: F.modern, paymentTermDays: 45, active: true },
    { id: 'plt_star', name: 'Star Bazaar', formatId: F.modern, paymentTermDays: 60, active: true },
    { id: 'plt_reliance', name: 'Reliance Retail', formatId: F.modern, paymentTermDays: 60, active: true },
    // Government
    { id: 'plt_gem', name: 'GeM Portal', formatId: F.govt, paymentTermDays: 60, active: true },
    // General trade
    { id: 'plt_gt_west', name: 'GT — West Zone', formatId: F.general, paymentTermDays: 30, active: true },
    // HoReCa
    { id: 'plt_taj', name: 'Taj Hotels', formatId: F.horeca, paymentTermDays: 45, active: true },
  ];

  const brands = [
    { id: 'brd_charliee', name: 'Charliee', active: true },
    { id: 'brd_tentreats', name: 'Ten Treats', active: true },
  ];

  const distributors = [
    { id: 'dst_logus', name: 'Logus Sales Corporation', vendorCode: '731629', active: true },
    { id: 'dst_shree', name: 'Shree Enterprises', vendorCode: '448210', active: true },
  ];

  const locations = [
    { id: 'loc_gj', name: 'Gujarat', active: true },
    { id: 'loc_mh', name: 'Maharashtra', active: true },
    { id: 'loc_ka', name: 'Karnataka', active: true },
    { id: 'loc_tg', name: 'Telangana', active: true },
    { id: 'loc_hr', name: 'Haryana', active: true },
    { id: 'loc_dl', name: 'Delhi NCR', active: true },
  ];

  const warehouses = [
    { id: 'wh_ahm', name: 'Ahmedabad Plant', locationId: 'loc_gj', active: true },
    { id: 'wh_bhiwandi', name: 'Bhiwandi Depot', locationId: 'loc_mh', active: true },
  ];

  const transporters = [
    { id: 'trn_vrl', name: 'VRL Logistics', active: true },
    { id: 'trn_gati', name: 'Gati', active: true },
    { id: 'trn_safe', name: 'Safexpress', active: true },
  ];

  const logistics = [
    { id: 'lgp_delhivery', name: 'Delhivery', active: true },
    { id: 'lgp_bluedart', name: 'Blue Dart', active: true },
  ];

  const people = [
    { id: 'per_priya', name: 'Priya Shah', role: 'Operations', active: true },
    { id: 'per_amit', name: 'Amit Patel', role: 'Sales', active: true },
    { id: 'per_ravi', name: 'Ravi Kumar', role: 'Operations', active: true },
    { id: 'per_neha', name: 'Neha Joshi', role: 'Finance', active: true },
  ];

  const paymentTerms = [
    { id: 'pt_30', name: '30 days', days: 30, active: true },
    { id: 'pt_45', name: '45 days', days: 45, active: true },
    { id: 'pt_60', name: '60 days', days: 60, active: true },
    { id: 'pt_90', name: '90 days', days: 90, active: true },
  ];

  return {
    formats, platforms, brands, distributors, locations,
    warehouses, transporters, logistics, people, paymentTerms,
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
    if (type === 'people') return pos.filter((p) => p.assignedTo === id || p.salesperson === id).length;
    if (type === 'paymentTerms') return pos.filter((p) => p.paymentTermId === id).length;
    return 0;
  }
  return pos.filter((p) => p[key] === id).length;
}
