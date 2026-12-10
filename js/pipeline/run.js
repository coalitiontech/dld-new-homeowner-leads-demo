// The lead pipeline: source registry, contractor roll-up, scoring.
// Imported by scripts/fetch-leads.mjs (Node) and by the dashboard's
// "Refresh from sources" button (browser).
import { daysBetween } from './util.js';
import * as S from './sources.js';

export const SOURCES = [
  {
    key: 'tx-sales-tax', market: 'Houston metro', fn: S.salesTaxPermits,
    name: 'Texas sales tax permits',
    publisher: 'Texas Comptroller of Public Accounts',
    dataset: 'Active Sales Tax Permit Holders',
    url: 'https://data.texas.gov/Government-and-Taxes/Active-Sales-Tax-Permit-Holders/jrea-zgmq',
    api: 'https://data.texas.gov/resource/jrea-zgmq.json',
    trigger: 'A new sales tax permit is issued to a business in a trade that buys door hardware: builders, remodelers, finish carpenters, property managers, locksmiths, storage and hotel operators, hardware resellers.',
    area: 'Harris, Fort Bend, Montgomery, Brazoria and Galveston counties',
    contact: 'Business name, outlet address, mailing address. No phone or email in this file.',
    cadence: 'Updated weekly by the Comptroller',
    terms: 'Texas Open Data Portal, public information'
  },
  {
    key: 'tx-franchise', market: 'Houston metro', fn: S.franchiseTax,
    name: 'Texas new business entities',
    publisher: 'Texas Comptroller of Public Accounts',
    dataset: 'Active Franchise Taxpayers',
    url: 'https://data.texas.gov/Government-and-Taxes/Active-Franchise-Taxpayers/9cir-efmm',
    api: 'https://data.texas.gov/resource/9cir-efmm.json',
    trigger: 'A new LLC, LP or corporation is chartered and its name places it in property management, rentals, building, remodeling or locksmithing.',
    area: 'Harris, Fort Bend, Montgomery, Brazoria and Galveston counties',
    contact: 'Entity name and registered mailing address. No phone or email in this file.',
    cadence: 'Updated weekly; charter dates run about two weeks behind',
    terms: 'Texas Open Data Portal, public information'
  },
  {
    key: 'hud-multifamily', market: 'Houston metro', fn: S.hudMultifamily, standing: true,
    name: 'HUD assisted apartment communities',
    publisher: 'U.S. Department of Housing and Urban Development',
    dataset: 'Multifamily Properties - Assisted',
    url: 'https://hudgis-hud.opendata.arcgis.com/datasets/HUD::multifamily-properties-assisted',
    api: 'https://services.arcgis.com/VTyQ9soqVukalItT/arcgis/rest/services/Multifamily_Properties_Assisted/FeatureServer/0',
    trigger: 'Standing list of apartment communities with their management agent. Ranked by unit count, resident turnover and the last physical inspection, which checks entry door locks.',
    area: 'Harris, Fort Bend, Montgomery, Brazoria and Galveston counties',
    contact: 'Management company, named contact and title, phone, email, on-site office phone, both addresses.',
    cadence: 'Refreshed by HUD several times a year',
    terms: 'HUD open data, public domain'
  },
  {
    key: 'fortbend-deeds', market: 'Houston metro', fn: S.fortBendDeeds,
    name: 'Fort Bend County deed transfers',
    publisher: 'Fort Bend Central Appraisal District',
    dataset: 'FBCAD Public Data (parcel roll)',
    url: 'https://www.fbcad.org/',
    api: 'https://services2.arcgis.com/D4saGHECICkCeoJm/arcgis/rest/services/FBCAD_Public_Data/FeatureServer/0',
    trigger: 'A deed is recorded on a single-family home. Owner-occupied resales score highest; companies taking title to several homes are rolled into one lead.',
    area: 'Fort Bend County: Sugar Land, Missouri City, Richmond, Katy south, Fulshear',
    contact: 'Property address and owner mailing address. Company owners are named; private individuals are not. No phone or email exists in deed records.',
    cadence: 'Edited daily by the district; deed dates run about three weeks behind',
    terms: 'Public appraisal roll, Texas Tax Code 25.02'
  },
  {
    key: 'brazoria-deeds', market: 'Houston metro', fn: S.brazoriaDeeds,
    name: 'Brazoria County deed transfers',
    publisher: 'Brazoria County Appraisal District',
    dataset: 'BrazoriaCAD parcel web service',
    url: 'https://www.brazoriacad.org/',
    api: 'https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/BrazoriaCADWebService/FeatureServer/0',
    trigger: 'A deed is recorded on an improved property. Same rules as Fort Bend.',
    area: 'Brazoria County: Pearland, Alvin, Manvel, Lake Jackson, Angleton',
    contact: 'Property address and owner mailing address. Company owners are named; private individuals are not.',
    cadence: 'Edited daily; deed dates run five to six weeks behind. No year built or living area in this roll.',
    terms: 'Public appraisal roll, Texas Tax Code 25.02'
  },
  {
    key: 'pearland-permits', market: 'Houston metro', fn: S.pearlandPermits,
    name: 'Pearland building permits',
    publisher: 'City of Pearland Community Development',
    dataset: 'Residential Permits and Commercial Permits',
    url: 'https://www.pearlandtx.gov/departments/community-development/permits-and-inspections',
    api: 'https://gis.pearlandtx.gov/hosting/rest/services/Residential_Permits/FeatureServer/0',
    trigger: 'A permit is issued for a new home, townhouse, remodel, addition or commercial build-out. One lead per job site.',
    area: 'City of Pearland',
    contact: 'Job site address and applicant company where one is named. No phone, ZIP or valuation in this feed.',
    cadence: 'Updated by the city as permits are issued',
    terms: 'City open GIS service'
  },
  {
    key: 'austin-permits', market: 'Austin', fn: S.austinPermits, group: 'contractor',
    name: 'Austin building permits',
    publisher: 'City of Austin Development Services',
    dataset: 'Issued Construction Permits',
    url: 'https://data.austintexas.gov/Building-and-Development/Issued-Construction-Permits/3syk-w9eu',
    api: 'https://data.austintexas.gov/resource/3syk-w9eu.json',
    trigger: 'A contractor is issued building permits for new construction or remodels. One lead per contractor, with every permit in the window.',
    area: 'Austin, Travis County (second market, outside the Houston demo area)',
    contact: 'Contractor company, contact name, phone and office address.',
    cadence: 'Updated daily by the city',
    terms: 'City of Austin Open Data, public domain'
  }
];

/* ---------- contractor roll-up for permit feeds ---------- */
function rollUpContractors(rows, sourceKey) {
  const groups = new Map();
  for (const r of rows) {
    const key = (r.name || '').toLowerCase().replace(/[^a-z0-9]/g, '') + '|' + (r.phone || '');
    if (!key.replace('|', '')) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const out = [];
  for (const list of groups.values()) {
    list.sort((a, b) => (a.date < b.date ? 1 : -1));
    const top = list[0];
    const resNew = list.filter((p) => p.residential && p.isNew).length;
    const res = list.filter((p) => p.residential).length;
    const value = list.reduce((s, p) => s + (p.valuation > 1 ? p.valuation : 0), 0);
    const units = list.reduce((s, p) => s + (p.units || 0), 0);
    const mostlyRes = res >= list.length / 2;
    const subType = mostlyRes ? (resNew >= list.length / 2 ? 'Home builder' : 'Residential remodeler') : 'Commercial contractor';
    out.push({
      id: `${sourceKey}-c-${top.id}`,
      source: sourceKey,
      leadType: 'Builder or remodeler',
      subType,
      date: top.date,
      dateLabel: list.length > 1 ? 'Latest building permit issued' : 'Building permit issued',
      name: top.name,
      contactName: top.contactName, contactTitle: top.contactTitle,
      phone: top.phone,
      address: top.mailing || '', city: (top.mailing.split(', ').slice(-2, -1)[0] || ''), state: 'TX', zip: (top.mailing.match(/\b(\d{5})\b(?!.*\b\d{5}\b)/) || [])[1] || top.zip,
      addressIsOffice: true,
      county: top.county,
      mailing: top.mailing,
      permits: list.length,
      valuation: value,
      units,
      fitBase: Math.max(...list.map((p) => p.fitBase)),
      recordUrl: top.recordUrl,
      projects: list.slice(0, 8).map((p) => ({ date: p.date, address: `${p.address}, ${p.city} ${p.zip}`.trim(), kind: p.subType, value: p.valuation > 1 ? p.valuation : 0, description: p.description, url: p.recordUrl })),
      details: {
        'Permits in window': list.length,
        ...(value > 0 ? { 'Declared job value, all permits': '$' + Math.round(value).toLocaleString('en-US') } : {}),
        ...(units > 0 ? { 'Housing units permitted': units } : {}),
        'Mix': `${res} residential, ${list.length - res} commercial`,
        'Latest permit': top.details['Permit number'] || '',
        'Latest job site': `${top.address}, ${top.city} ${top.zip}`.trim(),
        ...(top.details['Work description'] ? { 'Latest work description': top.details['Work description'] } : {})
      }
    });
  }
  return out;
}

/* ---------- scoring ---------- */
function scoreLead(l, now) {
  const parts = [];
  const days = daysBetween(l.date, now);

  // Fit: how likely this kind of buyer is to need door hardware.
  let fit = l.fitBase || 20;
  const fitNotes = [l.subType || l.leadType];
  if (l.source === 'hud-multifamily') {
    if (l.moveInPct != null && l.moveInPct >= 20) { fit += 5; fitNotes.push(`${l.moveInPct}% of households moved in last year, so frequent rekeys`); }
    if (l.inspectionScore != null && l.inspectionScore < 80) { fit += 5; fitNotes.push(`inspection score ${l.inspectionScore}, repairs likely`); }
  }
  if (l.permits >= 3) { fit += 4; fitNotes.push(`${l.permits} permits in the window`); }
  if (l.fitNote) fitNotes.push(l.fitNote);
  fit = Math.min(40, fit);
  parts.push({ label: 'Fit', pts: fit, max: 40, detail: fitNotes.join('; ') });

  // Timing: how fresh the trigger is.
  const timing = days <= 7 ? 25 : days <= 14 ? 21 : days <= 30 ? 16 : days <= 60 ? 10 : days <= 180 ? 6 : days <= 365 ? 4 : 2;
  parts.push({ label: 'Timing', pts: timing, max: 25, detail: `${l.dateLabel} ${days === 0 ? 'today' : days === 1 ? '1 day ago' : days + ' days ago'}` });

  // Size: how much hardware the lead could buy.
  let size = 8, sizeNote = 'No size signal in the record';
  if (l.units >= 200) { size = 20; sizeNote = `${l.units} units`; }
  else if (l.units >= 100) { size = 16; sizeNote = `${l.units} units`; }
  else if (l.units >= 50) { size = 12; sizeNote = `${l.units} units`; }
  else if (l.permits >= 10) { size = 20; sizeNote = `${l.permits} permits pulled`; }
  else if (l.permits >= 5) { size = 16; sizeNote = `${l.permits} permits pulled`; }
  else if (l.valuation >= 1000000) { size = 18; sizeNote = `$${Math.round(l.valuation).toLocaleString('en-US')} declared job value`; }
  else if (l.permits >= 2) { size = 12; sizeNote = `${l.permits} permits pulled`; }
  else if (l.valuation >= 250000) { size = 14; sizeNote = `$${Math.round(l.valuation).toLocaleString('en-US')} declared job value`; }
  else if (l.valuation >= 50000) { size = 11; sizeNote = `$${Math.round(l.valuation).toLocaleString('en-US')} declared job value`; }
  else if (l.homeValue >= 750000) { size = 16; sizeNote = `$${Math.round(l.homeValue).toLocaleString('en-US')} appraised value`; }
  else if (l.homeValue >= 400000) { size = 13; sizeNote = `$${Math.round(l.homeValue).toLocaleString('en-US')} appraised value`; }
  else if (l.homeValue >= 200000) { size = 10; sizeNote = `$${Math.round(l.homeValue).toLocaleString('en-US')} appraised value`; }
  else if (l.homeValue > 0) { size = 7; sizeNote = `$${Math.round(l.homeValue).toLocaleString('en-US')} appraised value`; }
  else if (l.units > 0) { size = 9; sizeNote = `${l.units} units`; }
  parts.push({ label: 'Size', pts: size, max: 20, detail: sizeNote });

  // Reach: what the public record gives us to contact them with.
  const hasPhone = !!(l.phone || l.phone2), hasEmail = !!l.email, hasAddr = !!(l.address || l.mailing);
  const reach = hasEmail && hasPhone ? 15 : hasEmail ? 13 : hasPhone ? 12 : hasAddr ? 7 : 2;
  parts.push({ label: 'Reach', pts: reach, max: 15, detail: hasEmail && hasPhone ? 'Email and phone on record' : hasEmail ? 'Email on record' : hasPhone ? 'Phone on record' : hasAddr ? 'Postal address only' : 'No contact details' });

  const total = parts.reduce((s, p) => s + p.pts, 0);
  l.score = total;
  l.quality = total >= 70 ? 'High' : total >= 50 ? 'Medium' : 'Low';
  l.scoreParts = parts;
  l.daysOld = days;
  l.reach = hasEmail && hasPhone ? 'Email + phone' : hasEmail ? 'Email' : hasPhone ? 'Phone' : hasAddr ? 'Mail only' : 'None';
}

/* ---------- run ---------- */
export async function runPipeline({ days = 30, only = null, includeNames = false, onProgress = () => {} } = {}) {
  const now = new Date();
  const fetchedAt = now.toISOString();
  let leads = [];
  const meta = [];

  for (const src of SOURCES) {
    if (only && !only.includes(src.key)) continue;
    const started = Date.now();
    const info = { key: src.key, standing: !!src.standing, name: src.name, publisher: src.publisher, dataset: src.dataset, url: src.url, api: src.api, trigger: src.trigger, area: src.area, contact: src.contact, cadence: src.cadence, terms: src.terms, market: src.market, fetchedAt };
    onProgress({ key: src.key, name: src.name, state: 'fetching' });
    try {
      let rows = await src.fn({ days, includeNames });
      info.rawRecords = rows.length;
      if (src.group === 'contractor') rows = rollUpContractors(rows, src.key);
      rows = rows.filter((r) => r.name && r.date);
      rows.forEach((r) => { r.market = src.market; });
      info.status = 'ok';
      leads.push(...rows);
      onProgress({ key: src.key, name: src.name, state: 'ok', count: rows.length, ms: Date.now() - started });
    } catch (err) {
      info.status = 'error';
      info.error = String((err && err.message) || err).slice(0, 200);
      onProgress({ key: src.key, name: src.name, state: 'error', error: info.error });
    }
    meta.push(info);
  }

  // A business can appear in both Comptroller files. Keep the sales tax record,
  // which carries the industry code, and note the charter date on it.
  const bySalesTax = new Map(leads.filter((l) => l.source === 'tx-sales-tax').map((l) => [l.details['Taxpayer number'], l]));
  leads = leads.filter((l) => {
    if (l.source !== 'tx-franchise') return true;
    const twin = bySalesTax.get(l.taxpayerNumber);
    if (!twin) return true;
    twin.details['Entity chartered'] = l.date;
    return false;
  });

  for (const l of leads) {
    scoreLead(l, now);
    delete l.fitBase; delete l.fitNote; delete l.taxpayerNumber; delete l.residential; delete l.isNew;
  }
  // Dated sources are cut at the window. A standing list (one that is not a
  // stream of dated events) is kept whole.
  const standing = new Set(SOURCES.filter((x) => x.standing).map((x) => x.key));
  leads = leads.filter((l) => standing.has(l.source) || l.daysOld <= days);
  leads.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.score - a.score));

  for (const info of meta) {
    const mine = leads.filter((l) => l.source === info.key);
    info.count = mine.length;
    info.withPhone = mine.filter((l) => l.phone || l.phone2).length;
    info.withEmail = mine.filter((l) => l.email).length;
    info.high = mine.filter((l) => l.quality === 'High').length;
    info.newest = mine.reduce((m, l) => (l.date > m ? l.date : m), '');
    info.oldest = mine.reduce((m, l) => (!m || l.date < m ? l.date : m), '');
  }
  return { generatedAt: fetchedAt, windowDays: days, sources: meta, leads };
}
