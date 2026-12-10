// Shared helpers for the lead pipeline. Runs in the browser and in Node.
// In the browser it uses fetch. The Node script injects its own transport
// (scripts/node-http.mjs) so it can work around DNS problems.

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let transport = async function browserTransport(url, { method = 'GET', body = null, headers = {} } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60000);
  try {
    const res = await fetch(url, { method, body, headers, signal: ctl.signal });
    return { status: res.status, text: await res.text() };
  } finally { clearTimeout(timer); }
};
export function setTransport(fn) { transport = fn; }

export async function getJson(base, params = {}, opts = {}) {
  const qs = new URLSearchParams(params).toString();
  const usePost = opts.post === true;
  const url = usePost || !qs ? base : base + (base.includes('?') ? '&' : '?') + qs;
  let lastErr;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await transport(url, usePost ? { method: 'POST', body: qs, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } } : {});
      if (res.status === 429 || res.status >= 500) { lastErr = new Error('HTTP ' + res.status); await sleep(1500 * (i + 1)); continue; }
      if (res.status !== 200) throw new Error('HTTP ' + res.status + ' ' + String(res.text).slice(0, 160));
      const data = JSON.parse(res.text);
      if (data && data.error && !Array.isArray(data)) throw new Error('API error: ' + JSON.stringify(data.error).slice(0, 160));
      return data;
    } catch (err) {
      lastErr = err;
      if (/HTTP 4\d\d|API error/.test(String(err.message))) break;
      await sleep(1200 * (i + 1));
    }
  }
  throw lastErr;
}

// Socrata: page through a dataset with SoQL.
export async function socrata(domain, id, query, max = 5000) {
  const out = [];
  const page = 1000;
  for (let offset = 0; offset < max; offset += page) {
    const rows = await getJson(`https://${domain}/resource/${id}.json`, { ...query, $limit: String(Math.min(page, max - offset)), $offset: String(offset) });
    out.push(...rows);
    if (rows.length < page) break;
    await sleep(300);
  }
  return out;
}

// ArcGIS FeatureServer / MapServer layer query, paged.
export async function arcgis(layerUrl, query, max = 4000) {
  const out = [];
  const page = Math.min(Number(query.resultRecordCount) || 1000, 2000);
  for (let offset = 0; offset < max; offset += page) {
    const data = await getJson(layerUrl + '/query', { returnGeometry: 'false', f: 'json', ...query, resultOffset: String(offset), resultRecordCount: String(page) }, { post: true });
    const feats = (data.features || []).map((f) => f.attributes);
    out.push(...feats);
    if (!data.exceededTransferLimit && feats.length < page) break;
    if (!feats.length) break;
    await sleep(300);
  }
  return out;
}

/* ---------- formatting ---------- */
const KEEP_UPPER = new Set(['LLC', 'LP', 'LLP', 'INC', 'PLLC', 'PC', 'LTD', 'USA', 'US', 'TX', 'DBA', 'II', 'III', 'IV', 'HOA', 'POA', 'NW', 'NE', 'SW', 'SE', 'FM', 'PO', 'HTX', 'ATX', 'DFW', 'HVAC', 'AC', 'RV', 'CPA', 'MD', 'JR', 'SR']);
const KEEP_LOWER = new Set(['of', 'and', 'the', 'at', 'in', 'on', 'for', 'de', 'la', 'del', 'by']);
export function titleCase(s) {
  if (!s) return '';
  const str = String(s).replace(/\s+/g, ' ').trim();
  if (/[a-z]/.test(str) && !/^[a-z\s]+$/.test(str)) return str; // already mixed case
  return str.split(' ').map((w, i) => {
    const bare = w.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (KEEP_UPPER.has(bare)) return w.toUpperCase();
    if (i > 0 && KEEP_LOWER.has(w.toLowerCase())) return w.toLowerCase();
    if (/^\d/.test(w)) return w.toUpperCase().replace(/(\d)(ST|ND|RD|TH)\b/, (m, d, x) => d + x.toLowerCase());
    return w.toLowerCase().replace(/(^|[-'/&.(])([a-z])/g, (m, p, c) => p + c.toUpperCase());
  }).join(' ').replace(/#([a-z])\b/g, (m, c) => '#' + c.toUpperCase()).replace(/'S\b/g, "'s");
}

export function phone(raw) {
  if (!raw) return '';
  const d = String(raw).replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  if (d.length < 10 || /^(\d)\1{9}$/.test(d.slice(0, 10)) || d.startsWith('000')) return '';
  const base = `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6, 10)}`;
  return d.length > 10 ? base + ' x' + d.slice(10) : base;
}

export function email(raw) {
  const s = String(raw || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? s.toLowerCase() : '';
}

export function zip5(raw) {
  const m = String(raw || '').match(/\d{5}/);
  return m ? m[0] : '';
}

export function isoDate(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number') return new Date(v).toISOString().slice(0, 10);
  const s = String(v);
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(s);
  return isNaN(d) ? '' : d.toISOString().slice(0, 10);
}

export function daysAgoIso(n, from = new Date()) {
  const d = new Date(from.getTime() - n * 86400000);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(iso, from = new Date()) {
  if (!iso) return 9999;
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round((Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()) - Date.UTC(y, m - 1, d)) / 86400000);
}

export function clean(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined) continue;
    const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v;
    if (s === '' || s === 'N/A') continue;
    out[k] = s;
  }
  return out;
}
