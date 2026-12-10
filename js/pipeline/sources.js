// One module per public source. Each returns lead objects in the shared shape.
// Every source here is a government open-data API that needs no key or login.
import { socrata, arcgis, titleCase, phone, email, zip5, isoDate, daysAgoIso, clean } from './util.js';

// Houston metro counties. Texas Comptroller county codes are alphabetical.
export const COUNTIES = { '020': 'Brazoria', '079': 'Fort Bend', '084': 'Galveston', '101': 'Harris', '170': 'Montgomery' };
const COUNTY_CODES = Object.keys(COUNTIES).map((c) => `'${c}'`).join(',');

function addr(...parts) { return parts.map((p) => titleCase(p)).filter(Boolean).join(', '); }

/* ------------------------------------------------------------------ *
 * 1. Texas Comptroller: Active Sales Tax Permit Holders
 *    New permits for trades that buy door hardware in volume.
 * ------------------------------------------------------------------ */
const NAICS = {
  '561622': ['Locksmith', 'Locksmith', 40],
  '238350': ['Finish carpentry contractor', 'Builder or remodeler', 36],
  '236115': ['Single-family home builder', 'Builder or remodeler', 36],
  '236117': ['For-sale home builder', 'Builder or remodeler', 36],
  '236116': ['Multifamily builder', 'Builder or remodeler', 34],
  '236118': ['Residential remodeler', 'Builder or remodeler', 34],
  '531311': ['Residential property manager', 'Property manager', 36],
  '531110': ['Residential landlord', 'Property manager', 32],
  '531312': ['Commercial property manager', 'Property manager', 24],
  '561621': ['Security systems installer', 'Security installer', 28],
  '236220': ['Commercial builder', 'Builder or remodeler', 26],
  '531130': ['Self-storage operator', 'Facility operator', 26],
  '721110': ['Hotel or motel', 'Facility operator', 22],
  '444130': ['Hardware store', 'Reseller', 24],
  '444140': ['Hardware store', 'Reseller', 24],
  '444110': ['Home center', 'Reseller', 22],
  '423710': ['Hardware wholesaler', 'Reseller', 22]
};

export async function salesTaxPermits({ days }) {
  const since = daysAgoIso(days);
  const codes = Object.keys(NAICS).map((c) => `'${c}'`).join(',');
  const rows = await socrata('data.texas.gov', 'jrea-zgmq', {
    $where: `outlet_county_code in (${COUNTY_CODES}) AND outlet_permit_issue_date >= '${since}T00:00:00' AND outlet_naics_code in (${codes})`,
    $order: 'outlet_permit_issue_date DESC'
  });
  return rows.map((r) => {
    const n = NAICS[r.outlet_naics_code];
    const outletName = titleCase(r.outlet_name || r.taxpayer_name);
    const legal = titleCase(r.taxpayer_name);
    return {
      id: `stp-${r.taxpayer_number}-${r.outlet_number}`,
      source: 'tx-sales-tax',
      leadType: n[1],
      subType: n[0],
      date: isoDate(r.outlet_permit_issue_date),
      dateLabel: 'Sales tax permit issued',
      name: outletName,
      address: titleCase(r.outlet_address), city: titleCase(r.outlet_city), state: r.outlet_state || 'TX', zip: zip5(r.outlet_zip_code),
      county: COUNTIES[r.outlet_county_code] || '',
      mailing: addr(r.taxpayer_address, r.taxpayer_city) + (r.taxpayer_state ? ', ' + r.taxpayer_state : '') + ' ' + zip5(r.taxpayer_zip_code),
      fitBase: n[2],
      recordUrl: `https://data.texas.gov/resource/jrea-zgmq.json?taxpayer_number=${r.taxpayer_number}&outlet_number=${r.outlet_number}`,
      details: clean({
        'Legal name': legal !== outletName ? legal : '',
        'Industry (NAICS)': `${r.outlet_naics_code} ${n[0]}`,
        'First sales date': isoDate(r.outlet_first_sales_date),
        'Organization type': ORG[r.taxpayer_organization_type] || r.taxpayer_organization_type,
        'Inside city limits': r.outlet_inside_outside_city_limits_indicator === 'Y' ? 'Yes' : r.outlet_inside_outside_city_limits_indicator === 'N' ? 'No' : '',
        'Taxpayer number': r.taxpayer_number,
        'Outlet number': r.outlet_number
      })
    };
  });
}
const ORG = { CT: 'Texas corporation', CL: 'Texas LLC', CF: 'Foreign corporation', CI: 'Foreign LLC', IS: 'Sole proprietor', PB: 'Partnership', PL: 'Limited partnership', PF: 'Foreign limited partnership', CN: 'Texas nonprofit', CP: 'Professional corporation', PV: 'General partnership', CM: 'Foreign nonprofit', TR: 'Trust', ES: 'Estate' };

/* ------------------------------------------------------------------ *
 * 2. Texas Comptroller: Active Franchise Taxpayers
 *    Newly chartered entities whose names put them in housing trades.
 *    This file has no industry code, so matching is by name keyword.
 * ------------------------------------------------------------------ */
const NAME_RULES = [
  [/LOCKSMITH|LOCK (AND|&) KEY|LOCK ?SMITH/, 'Locksmith', 'Locksmith', 40],
  [/PROPERTY MANAGEMENT|PROPERTY MGMT/, 'Property management company', 'Property manager', 34],
  [/REMODEL|RENOVATION|HANDYMAN|RESTORATION|CARPENTRY/, 'Remodeler or handyman', 'Builder or remodeler', 32],
  [/\bDOORS?\b/, 'Door company', 'Builder or remodeler', 32],
  [/RENTALS?\b|APARTMENTS?|LEASING|\bHOUSING\b/, 'Rental housing operator', 'Property manager', 30],
  [/HOME ?BUILDERS?|\bBUILDERS?\b|CUSTOM HOMES/, 'Home builder', 'Builder or remodeler', 30],
  [/CONSTRUCTION|CONTRACTING|CONTRACTORS?\b/, 'Construction company', 'Builder or remodeler', 26],
  [/\bHOMES\b|HOME BUYERS|HOMEBUYERS/, 'Home investor or builder', 'Real estate investor', 24],
  [/PROPERTIES|REALTY|REAL ESTATE|\bESTATES\b/, 'Real estate holding company', 'Real estate investor', 22]
];
const NAME_SQL = ['LOCKSMITH', 'LOCK %KEY', 'PROPERTY MANAGEMENT', 'PROPERTY MGMT', 'REMODEL', 'RENOVATION', 'HANDYMAN', 'RESTORATION', 'CARPENTRY', 'DOOR', 'RENTAL', 'APARTMENT', 'LEASING', 'HOUSING', 'BUILDER', 'CUSTOM HOMES', 'CONSTRUCTION', 'CONTRACTING', 'CONTRACTOR', 'HOMES', 'HOME BUYERS', 'PROPERTIES', 'REALTY', 'REAL ESTATE'];
// Words that match a keyword but are plainly a different business.
const NAME_EXCLUDE = /CAR RENTAL|AUTO RENTAL|PARTY RENTAL|EQUIPMENT RENTAL|TRAILER RENTAL|EVENT RENTAL|DUMPSTER|GARAGE DOOR|OUTDOOR|INDOOR|NEXT ?DOOR|DOORDASH|ROAD CONSTRUCTION|PIPELINE|NURSING HOME|FUNERAL HOME|MOBILE HOMES?|HOME HEALTH|HOME CARE|GROUP HOME/;

export async function franchiseTax({ days }) {
  const since = daysAgoIso(Math.min(days, 45));
  const today = daysAgoIso(0);
  const like = NAME_SQL.map((k) => `upper(taxpayer_name) like '%${k}%'`).join(' OR ');
  const rows = await socrata('data.texas.gov', '9cir-efmm', {
    $where: `taxpayer_county_code in (${COUNTY_CODES}) AND sos_charter_date >= '${since}T00:00:00' AND sos_charter_date <= '${today}T23:59:59' AND (${like})`,
    $order: 'sos_charter_date DESC'
  });
  const out = [];
  for (const r of rows) {
    const upper = String(r.taxpayer_name || '').toUpperCase();
    if (NAME_EXCLUDE.test(upper)) continue;
    const rule = NAME_RULES.find((x) => x[0].test(upper));
    if (!rule) continue;
    out.push({
      id: `ftx-${r.taxpayer_number}`,
      taxpayerNumber: r.taxpayer_number,
      source: 'tx-franchise',
      leadType: rule[2],
      subType: rule[1],
      date: isoDate(r.sos_charter_date),
      dateLabel: 'Entity chartered',
      name: titleCase(r.taxpayer_name),
      address: titleCase(r.taxpayer_address), city: titleCase(r.taxpayer_city), state: r.taxpayer_state || 'TX', zip: zip5(r.taxpayer_zip),
      county: COUNTIES[r.taxpayer_county_code] || '',
      mailing: '',
      fitBase: rule[3],
      recordUrl: `https://data.texas.gov/resource/9cir-efmm.json?taxpayer_number=${r.taxpayer_number}`,
      details: clean({
        'Matched on': 'Name keyword (this file carries no industry code)',
        'Organization type': ORG[r.taxpayer_organizational_type] || r.taxpayer_organizational_type,
        'Tax responsibility began': isoDate(r.responsibility_beginning_date),
        'Right to transact business': r.right_to_transact_business_code === 'A' ? 'Active' : r.right_to_transact_business_code,
        'Secretary of State file number': r.secretary_of_state_sos_or_coa_file_number,
        'Taxpayer number': r.taxpayer_number
      })
    });
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * 3. HUD: Multifamily Properties - Assisted
 *    Apartment communities with the management agent's phone and email.
 *    Only property and management fields are read; resident statistics
 *    in the same layer are deliberately left out.
 * ------------------------------------------------------------------ */
const HUD_LAYER = 'https://services.arcgis.com/VTyQ9soqVukalItT/arcgis/rest/services/Multifamily_Properties_Assisted/FeatureServer/0';
const HUD_FIELDS = ['PROPERTY_ID', 'PROPERTY_NAME_TEXT', 'ADDRESS_LINE1_TEXT', 'STD_CITY', 'STD_ST', 'STD_ZIP5', 'CNTY_NM2KX', 'TOTAL_UNIT_COUNT', 'TOTAL_ASSISTED_UNIT_COUNT', 'PROPERTY_ON_SITE_PHONE_NUMBER', 'PROPERTY_CATEGORY_NAME', 'CLIENT_GROUP_TYPE', 'REAC_LAST_INSPECTION_SCORE', 'REAC_LAST_INSPECTION_DATE', 'REAC_LAST_INSPCT_RELEASE_DATE', 'MGMT_AGENT_ORG_NAME', 'MGMT_CONTACT_FULL_NAME', 'MGMT_CONTACT_INDV_TITLE_TEXT', 'MGMT_CONTACT_ADDRESS_LINE1', 'MGMT_CONTACT_ADDRESS_LINE2', 'MGMT_CONTACT_CITY_NAME', 'MGMT_CONTACT_STATE_CODE', 'MGMT_CONTACT_ZIP_CODE', 'MGMT_CONTACT_MAIN_PHN_NBR', 'MGMT_CONTACT_EMAIL_TEXT', 'PCT_MOVEIN', 'PCT_OCCUPIED', 'OCCUPANCY_DATE', 'LAST_UPDT_DTTM', 'IS_UNDER_MANAGEMENT_IND'];

export async function hudMultifamily() {
  const names = Object.values(COUNTIES).map((c) => `'${c}'`).join(',');
  const rows = await arcgis(HUD_LAYER, { where: `STD_ST='TX' AND CNTY_NM2KX IN (${names})`, outFields: HUD_FIELDS.join(','), orderByFields: 'PROPERTY_ID' });
  return rows.map((r) => {
    const inspected = isoDate(r.REAC_LAST_INSPECTION_DATE);
    const updated = isoDate(r.LAST_UPDT_DTTM);
    const scoreNum = parseInt(String(r.REAC_LAST_INSPECTION_SCORE || ''), 10);
    const built = isoDate(r.OCCUPANCY_DATE);
    return {
      id: `hud-${r.PROPERTY_ID}`,
      source: 'hud-multifamily',
      leadType: 'Apartment community',
      subType: titleCase(r.CLIENT_GROUP_TYPE || '') ? `${titleCase(r.CLIENT_GROUP_TYPE)} housing` : 'Multifamily housing',
      date: inspected || updated,
      dateLabel: inspected ? 'Last HUD inspection' : 'Record updated',
      name: titleCase(r.PROPERTY_NAME_TEXT),
      org: titleCase(r.MGMT_AGENT_ORG_NAME),
      contactName: titleCase(r.MGMT_CONTACT_FULL_NAME),
      contactTitle: titleCase(r.MGMT_CONTACT_INDV_TITLE_TEXT),
      phone: phone(r.MGMT_CONTACT_MAIN_PHN_NBR),
      phone2: phone(r.PROPERTY_ON_SITE_PHONE_NUMBER),
      email: email(r.MGMT_CONTACT_EMAIL_TEXT),
      address: titleCase(r.ADDRESS_LINE1_TEXT), city: titleCase(r.STD_CITY), state: 'TX', zip: zip5(r.STD_ZIP5),
      county: titleCase(r.CNTY_NM2KX),
      mailing: [addr(r.MGMT_CONTACT_ADDRESS_LINE1, r.MGMT_CONTACT_ADDRESS_LINE2, r.MGMT_CONTACT_CITY_NAME), [r.MGMT_CONTACT_STATE_CODE, zip5(r.MGMT_CONTACT_ZIP_CODE)].filter(Boolean).join(' ')].filter(Boolean).join(', '),
      units: r.TOTAL_UNIT_COUNT || 0,
      inspectionScore: Number.isFinite(scoreNum) ? scoreNum : null,
      moveInPct: typeof r.PCT_MOVEIN === 'number' && r.PCT_MOVEIN >= 0 ? r.PCT_MOVEIN : null,
      fitBase: 30,
      recordUrl: `${HUD_LAYER}/query?where=PROPERTY_ID%3D%27${r.PROPERTY_ID}%27&outFields=${HUD_FIELDS.slice(0, 12).join(',')}&f=html`,
      details: clean({
        'Units': r.TOTAL_UNIT_COUNT,
        'Assisted units': r.TOTAL_ASSISTED_UNIT_COUNT,
        'Property category': r.PROPERTY_CATEGORY_NAME,
        'Resident group': titleCase(r.CLIENT_GROUP_TYPE),
        'Last inspection score': r.REAC_LAST_INSPECTION_SCORE,
        'Inspection released': isoDate(r.REAC_LAST_INSPCT_RELEASE_DATE),
        'Households moved in, past year': typeof r.PCT_MOVEIN === 'number' && r.PCT_MOVEIN >= 0 ? `${r.PCT_MOVEIN}%` : '',
        'Occupancy': typeof r.PCT_OCCUPIED === 'number' && r.PCT_OCCUPIED >= 0 ? `${r.PCT_OCCUPIED}%` : '',
        'First occupied': built && built > '1900-01-01' ? built.slice(0, 4) : '',
        'HUD record updated': updated,
        'HUD property ID': r.PROPERTY_ID
      })
    };
  });
}

/* ------------------------------------------------------------------ *
 * 4. City of Austin: Issued Construction Permits
 *    Second market. Shows the contractor-contact case: this feed carries
 *    the contractor's company, contact name and phone.
 * ------------------------------------------------------------------ */
export async function austinPermits({ days }) {
  const since = daysAgoIso(Math.min(days, 30));
  const rows = await socrata('data.austintexas.gov', '3syk-w9eu', {
    $select: 'permit_number,permit_class_mapped,permit_class,work_class,description,issue_date,applieddate,status_current,original_address1,original_city,original_zip,total_job_valuation,total_new_add_sqft,remodel_repair_sqft,housing_units,number_of_floors,contractor_trade,contractor_company_name,contractor_full_name,contractor_phone,contractor_address1,contractor_address2,contractor_city,contractor_zip,applicant_full_name,applicant_org,applicant_phone,link',
    $where: `permittype='BP' AND issue_date >= '${since}T00:00:00' AND work_class in ('New','Remodel','Addition and Remodel','Addition') AND contractor_company_name is not null`,
    $order: 'issue_date DESC'
  }, 1500);
  return rows.map((r) => {
    const residential = /resid/i.test(r.permit_class_mapped || '');
    const isNew = r.work_class === 'New';
    const value = Number(r.total_job_valuation) || 0;
    const sqft = Number(r.total_new_add_sqft) || Number(r.remodel_repair_sqft) || 0;
    const company = titleCase(String(r.contractor_company_name || '').replace(/\*+[^*]*\*+/g, '').trim());
    const person = titleCase(r.contractor_full_name || '');
    return {
      id: `atx-${String(r.permit_number).replace(/\s+/g, '-')}`,
      source: 'austin-permits',
      leadType: 'Permit project',
      subType: `${residential ? 'Residential' : 'Commercial'} ${isNew ? 'new construction' : 'remodel'}`,
      date: isoDate(r.issue_date),
      dateLabel: 'Building permit issued',
      name: company || person,
      contactName: person && person !== company ? person : '',
      contactTitle: titleCase(r.contractor_trade || ''),
      phone: phone(r.contractor_phone),
      address: titleCase(r.original_address1), city: titleCase(r.original_city || 'Austin'), state: 'TX', zip: zip5(r.original_zip),
      county: 'Travis',
      mailing: [titleCase([r.contractor_address1, r.contractor_address2].filter(Boolean).join(' ')), titleCase(r.contractor_city), zip5(r.contractor_zip)].filter(Boolean).join(', '),
      valuation: value,
      sqft,
      units: Number(r.housing_units) || 0,
      residential, isNew,
      description: String(r.description || '').replace(/\s+/g, ' ').trim().slice(0, 400),
      fitBase: residential ? (isNew ? 36 : 32) : (isNew ? 28 : 26),
      recordUrl: (r.link && r.link.url) || '',
      details: clean({
        'Work description': String(r.description || '').replace(/\s+/g, ' ').trim().slice(0, 400),
        'Permit class': r.permit_class,
        'Work class': r.work_class,
        'Job valuation': value > 1 ? '$' + Math.round(value).toLocaleString('en-US') : '',
        'Area': sqft ? sqft.toLocaleString('en-US') + ' sq ft' : '',
        'Housing units': Number(r.housing_units) > 0 ? r.housing_units : '',
        'Floors': r.number_of_floors,
        'Applied': isoDate(r.applieddate),
        'Permit status': r.status_current,
        'Applicant': [titleCase(r.applicant_full_name), titleCase(String(r.applicant_org || '').replace(/\*+[^*]*\*+/g, '').trim())].filter(Boolean).join(', '),
        'Applicant phone': phone(r.applicant_phone),
        'Permit number': r.permit_number
      })
    };
  });
}

/* ------------------------------------------------------------------ *
 * 5 and 6. County appraisal districts: recent deed transfers
 *    Fort Bend CAD and Brazoria CAD publish their parcel rolls, with the
 *    latest deed date, as open ArcGIS layers.
 *
 *    Private individuals: the owner's name is NOT kept unless the caller
 *    passes includeNames. The lead is the property and its mailing
 *    address, which is all direct mail needs. Companies keep their names.
 * ------------------------------------------------------------------ */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ENTITY = /\b(LLC|L L C|LP|L P|LLP|LTD|INC|CORP|CORPORATION|COMPANY|HOMES|HOMEBUILDERS|BUILDERS|PROPERTIES|HOLDINGS|INVESTMENTS?|PARTNERS|PARTNERSHIP|BANK|ASSOCIATION|ASSOC|CHURCH|FUND|VENTURES|CAPITAL|DEVELOPMENT|DEVELOPERS|CONSTRUCTION|GROUP|REALTY|ENTERPRISES|SERVICES|RENTALS?|BORROWER|OWNER|RESIDENTIAL|MORTGAGE|COMMUNITIES|CITY OF|COUNTY|DISTRICT|AUTHORITY|STATE OF|UNITED STATES|SECRETARY OF|MUD|HOA)\b/;
const BUILDER = /\b(HOMES|HOMEBUILDERS|BUILDERS|HORTON|LENNAR|PERRY|MERITAGE|PULTE|KB HOME|TAYLOR MORRISON|TOLL|ASHTON WOODS|HIGHLAND|DAVID WEEKLEY|WESTIN|CHESMAR|BEAZER|CENTURY COMMUNITIES|LONG LAKE|ANGLIA|CASTLEROCK|DEVELOPMENT|DEVELOPERS|CONSTRUCTION)\b/;
const PUBLIC_BODY = /\b(CITY OF|COUNTY|DISTRICT|AUTHORITY|STATE OF|UNITED STATES|SECRETARY OF|MUD|HOA|ASSOCIATION|ASSOC|CHURCH|BANK|MORTGAGE)\b/;

function monthsInWindow(days) {
  const out = [];
  const now = new Date();
  const start = new Date(now.getTime() - days * 86400000);
  const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
  while (d <= now) { out.push([d.getUTCFullYear(), d.getUTCMonth()]); d.setUTCMonth(d.getUTCMonth() + 1); }
  return out;
}
const sameAddress = (a, b) => {
  const n = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(' ').filter(Boolean);
  const x = n(a), y = n(b);
  return x.length > 1 && y.length > 1 && x[0] === y[0] && x[1] === y[1];
};

function deedLead(src, r, { includeNames }) {
  const upper = String(r.owner || '').toUpperCase();
  if (PUBLIC_BODY.test(upper)) return null;
  const isEntity = ENTITY.test(upper);
  const isBuilder = isEntity && BUILDER.test(upper);
  const ownerOcc = !isEntity && sameAddress(r.mailStreet, r.street);
  const newBuild = r.yearBuilt >= new Date().getFullYear() - 1;
  let leadType, subType, fit;
  if (isBuilder) { leadType = 'Builder or remodeler'; subType = 'Home builder acquiring property'; fit = 28; }
  else if (isEntity) { leadType = 'Real estate investor'; subType = 'Company buying residential property'; fit = 30; }
  else if (ownerOcc) { leadType = 'New homeowner'; subType = newBuild ? 'Owner-occupied, new construction' : 'Owner-occupied resale'; fit = newBuild ? 30 : 38; }
  else { leadType = 'New homeowner'; subType = 'Absentee owner'; fit = 28; }
  const age = r.yearBuilt > 1800 ? new Date().getFullYear() - r.yearBuilt : null;
  const showName = isEntity || includeNames;
  const mailing = [titleCase(String(r.mailStreet || '').toUpperCase()), titleCase(String(r.mailCity || '').toUpperCase()), [r.mailState, zip5(r.mailZip)].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return {
    id: `${src.prefix}-${r.propId}`,
    source: src.key,
    leadType, subType,
    date: r.date,
    dateLabel: 'Deed recorded',
    name: showName ? titleCase(r.owner) : 'New homeowner',
    nameWithheld: !showName,
    isEntity,
    ownerKey: isEntity ? upper.replace(/[^A-Z0-9]/g, '') : '',
    address: titleCase(String(r.street || '').toUpperCase()), city: titleCase(String(r.city || '').toUpperCase()), state: 'TX', zip: zip5(r.zip),
    county: src.county,
    mailing,
    homeValue: r.value || 0,
    fitBase: fit,
    fitNote: !isEntity && age != null && age >= 20 ? `built ${r.yearBuilt}, hardware likely original` : '',
    recordUrl: src.recordUrl(r.propId),
    details: clean({
      'Owner type': isEntity ? 'Company' : 'Individual (name withheld)',
      'Occupancy': isEntity ? '' : ownerOcc ? 'Owner-occupied (mail goes to the property)' : 'Absentee (mail goes elsewhere)',
      'Appraised value': r.value ? '$' + Math.round(r.value).toLocaleString('en-US') : '',
      'Improvement value': r.impValue ? '$' + Math.round(r.impValue).toLocaleString('en-US') : '',
      'Year built': r.yearBuilt > 1800 ? r.yearBuilt : '',
      'Living area': r.sqft ? Math.round(r.sqft).toLocaleString('en-US') + ' sq ft' : '',
      'Deed instrument': r.instrument,
      'Appraisal district account': r.propId
    })
  };
}

// One lead per company, however many properties it took title to.
function rollUpOwners(leads) {
  const out = [];
  const groups = new Map();
  for (const l of leads) {
    if (!l.ownerKey) { out.push(l); continue; }
    if (!groups.has(l.ownerKey)) groups.set(l.ownerKey, []);
    groups.get(l.ownerKey).push(l);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => (a.date < b.date ? 1 : -1));
    const top = list[0];
    if (list.length > 1) {
      top.units = list.length;
      top.dateLabel = 'Latest deed recorded';
      top.homeValue = 0;
      top.id += '-g';
      top.projects = list.slice(0, 8).map((p) => ({ date: p.date, address: `${p.address}, ${p.city} ${p.zip}`.trim(), kind: 'Deed recorded', value: Number(String(p.details['Appraised value'] || '').replace(/[^0-9]/g, '')) || 0, url: p.recordUrl }));
      top.details = { 'Properties acquired in window': list.length, 'Owner type': 'Company', 'Latest property': `${top.address}, ${top.city} ${top.zip}`.trim(), ...Object.fromEntries(Object.entries(top.details).filter(([k]) => /Appraised|Year built|Deed instrument/.test(k))) };
    }
    out.push(top);
  }
  out.forEach((l) => { delete l.ownerKey; });
  return out;
}

export async function fortBendDeeds({ days, includeNames = false }) {
  const window = Math.min(days, 60);
  const since = daysAgoIso(window), today = daysAgoIso(0);
  const like = monthsInWindow(window).map(([y, m]) => `DEEDDATE LIKE '${MONTHS[m]} % ${y}%'`).join(' OR ');
  const rows = await arcgis('https://services2.arcgis.com/D4saGHECICkCeoJm/arcgis/rest/services/FBCAD_Public_Data/FeatureServer/0', {
    where: `(${like}) AND Building_SPTB_Code LIKE 'A%'`,
    outFields: 'PROPNUMBER,OWNERNAME,OADDR1,OWNERCITY,OWNERSTATE,OWNERZIP,SITUS,TOTALVALUE,IMPVALUE,DEEDDATE,INSTRUNUM,YEARBUILT,TOTSQFTLVG'
  }, 6000);
  const src = { key: 'fortbend-deeds', prefix: 'fb', county: 'Fort Bend', recordUrl: (id) => `https://esearch.fbcad.org/Property/View/${encodeURIComponent(id)}` };
  const leads = [];
  for (const r of rows) {
    const m = String(r.DEEDDATE || '').match(/^([A-Za-z]{3})\s+(\d{1,2})\s+(\d{4})/);
    if (!m) continue;
    const date = `${m[3]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    if (date < since || date > today) continue;
    const situs = String(r.SITUS || '').split(',').map((s) => s.trim());
    if (!situs[0] || !/^\d/.test(situs[0])) continue;
    const lead = deedLead(src, {
      propId: r.PROPNUMBER, owner: r.OWNERNAME, date,
      street: situs[0], city: situs[1] || '', zip: (String(r.SITUS).match(/(\d{5})\s*$/) || [])[1] || '',
      mailStreet: r.OADDR1, mailCity: r.OWNERCITY, mailState: r.OWNERSTATE, mailZip: r.OWNERZIP,
      value: Number(r.TOTALVALUE) || 0, impValue: Number(r.IMPVALUE) || 0,
      yearBuilt: Number(r.YEARBUILT) || 0, sqft: Number(r.TOTSQFTLVG) || 0, instrument: r.INSTRUNUM
    }, { includeNames });
    if (lead) leads.push(lead);
  }
  return rollUpOwners(leads);
}

export async function brazoriaDeeds({ days, includeNames = false }) {
  const window = Math.min(days, 75); // this roll runs five to six weeks behind
  const since = daysAgoIso(window), today = daysAgoIso(0);
  const like = monthsInWindow(window).map(([y, m]) => `Deed_Date LIKE '${String(m + 1).padStart(2, '0')}/%/${y}'`).join(' OR ');
  const rows = await arcgis('https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/BrazoriaCADWebService/FeatureServer/0', {
    where: `(${like}) AND imprv_val > 60000 AND imprv_val < 3000000`,
    outFields: 'prop_id,file_as_name,addr_line1,addr_line2,addr_city,addr_state,zip,situs_num,situs_street,situs_city,situs_zip,market,imprv_val,Deed_Date'
  }, 6000);
  const src = { key: 'brazoria-deeds', prefix: 'bz', county: 'Brazoria', recordUrl: (id) => `https://esearch.brazoriacad.org/Property/View/${encodeURIComponent(id)}` };
  const leads = [];
  for (const r of rows) {
    const date = isoDate(r.Deed_Date);
    if (!date || date < since || date > today) continue;
    if (!r.situs_num || !r.situs_street) continue;
    const lead = deedLead(src, {
      propId: r.prop_id, owner: r.file_as_name, date,
      street: `${r.situs_num} ${r.situs_street}`, city: r.situs_city || '', zip: r.situs_zip || '',
      mailStreet: r.addr_line2 || r.addr_line1, mailCity: r.addr_city, mailState: r.addr_state, mailZip: r.zip,
      value: Number(r.market) || 0, impValue: Number(r.imprv_val) || 0, yearBuilt: 0, sqft: 0, instrument: ''
    }, { includeNames });
    if (lead) leads.push(lead);
  }
  return rollUpOwners(leads);
}

/* ------------------------------------------------------------------ *
 * 7. City of Pearland: residential and commercial building permits
 *    One lead per job site. The feed has no phone, ZIP or valuation.
 *    Applicant is kept only when it is a company.
 * ------------------------------------------------------------------ */
const PEARLAND = 'https://gis.pearlandtx.gov/hosting/rest/services';
const PEARLAND_KEEP = [
  [/new tract home|new custom home|townhouse|duplex/i, 'Residential new construction', 36],
  [/alteration|remodel|addition/i, 'remodel', 32],
  [/commercial new construction|new commercial|shell/i, 'Commercial new construction', 28],
  [/tenant|finish|build.?out/i, 'Commercial build-out', 28]
];
export async function pearlandPermits({ days }) {
  const since = daysAgoIso(Math.min(days, 60));
  const out = [];
  for (const [layer, residential] of [['Residential_Permits', true], ['Commercial_Permits', false]]) {
    const rows = await arcgis(`${PEARLAND}/${layer}/FeatureServer/0`, { where: `DATE_ISSUED >= '${since}'`, outFields: 'DATE_ISSUED,BUS_CASE_DESC,CASE_STATUS,LOCATION,CASE_NAME,CASE_NUMBER,Applicant,PropertyOwner', orderByFields: 'DATE_ISSUED DESC' }, 2000);
    for (const r of rows) {
      const rule = PEARLAND_KEEP.find((x) => x[0].test(r.BUS_CASE_DESC || ''));
      if (!rule || !r.LOCATION) continue;
      if (/antenna|telecom|tower|\bsigns?\b|signage|re-?roof|roofing|solar|generator|fence|pool|foundation|driveway|irrigation|demo/i.test(r.CASE_NAME || '')) continue;
      const kind = rule[1] === 'remodel' ? `${residential ? 'Residential' : 'Commercial'} remodel` : rule[1];
      const applicant = String(r.Applicant || '').trim();
      const owner = String(r.PropertyOwner || '').trim();
      const company = [applicant, owner].find((n) => ENTITY.test(n.toUpperCase()) || /\b(studio|design|homes|builders|construction|retreats|roofing|pools|contractors?|remodeling|services|solutions)\b/i.test(n)) || '';
      const site = titleCase(r.LOCATION);
      const what = String(r.CASE_NAME || '').replace(/\s+/g, ' ').trim();
      out.push({
        id: `prl-${r.CASE_NUMBER}`,
        source: 'pearland-permits',
        leadType: 'Permit project',
        subType: kind,
        date: isoDate(String(r.DATE_ISSUED || '').slice(0, 10)),
        dateLabel: 'Building permit issued',
        name: company ? titleCase(company) : `${kind} at ${site}`,
        nameWithheld: !company,
        address: site, city: 'Pearland', state: 'TX', zip: '', county: 'Brazoria',
        mailing: '',
        fitBase: residential ? rule[2] : Math.min(rule[2], 28),
        recordUrl: 'https://www.pearlandtx.gov/departments/community-development/permits-and-inspections',
        details: clean({
          'Permit type': r.BUS_CASE_DESC,
          'Work description': what.slice(0, 300),
          'Job site': `${site}, Pearland, TX`,
          'Applicant': company ? titleCase(company) : (applicant ? 'Individual (name withheld)' : ''),
          'Permit status': titleCase(r.CASE_STATUS),
          'Permit number': r.CASE_NUMBER
        })
      });
    }
  }
  return out;
}
