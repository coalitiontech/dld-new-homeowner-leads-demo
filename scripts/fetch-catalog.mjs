// Pulls the public product catalog from doorlocksdirect.com.
// Reads the product sitemap, then each product page's schema.org JSON-LD.
// Usage: node scripts/fetch-catalog.mjs [--limit N]
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'catalog.json');
const SITE = 'https://doorlocksdirect.com';
const UA = 'dld-leads-dashboard/1.0 (catalog sync for Door Locks Direct lead tool)';
const CONCURRENCY = 3;
const limitArg = process.argv.indexOf('--limit');
const LIMIT = limitArg > -1 ? Number(process.argv[limitArg + 1]) : Infinity;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xml' } });
      if (res.status === 429 || res.status >= 500) { await sleep(2000 * (i + 1)); continue; }
      if (!res.ok) return { status: res.status, text: '' };
      return { status: res.status, text: await res.text() };
    } catch (err) {
      if (i === tries - 1) return { status: 0, text: '', error: String(err) };
      await sleep(1500 * (i + 1));
    }
  }
  return { status: 429, text: '' };
}

function locs(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
}

function decode(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}

// The store names products "Brand / Type / Model", so type comes from the name.
const TYPES = [
  ['Interior trim packs', /interior trim|trim pack|trm pack/i],
  ['Key storage', /key ?safe|lock ?box|key storage|accesspoint|key cabinet|kidde|portable \/ (combination|pushbutton)|permanent \/ pushbutton/i],
  ['Bath accessories', /towel|robe hook|paper holder|tissue|\bbath|grab bar/i],
  ['Cabinet hardware', /^(elements|jeffrey alexander|hardware resources)\b|cabinet|drawer|cup pull|edge pull|appliance/i],
  ['Padlocks', /padlock/i],
  ['Hinges & door hardware', /hinge|door stop|doorstop|kick ?plate|door viewer|slide bolt|flush bolt|push plate|pull plate|house number|door guard|chain|pocket door|barn door|door holder|ball catch|handrail|interconnect|wrap-around/i],
  ['Parts & rekey', /\/ \d{5}(-\d{3})?$|thick door|thin door|door pack|adapter|\bpins?\b|pin kit|rekey|re-key|keying|key blanks?|\bkeys\b|(?<!single |double |dummy )cylinder(?! deadbolt| interior| handleset| knob| lever)|tailpiece|spindle|\blatch(?!set)|strike|backset|screw|faceplate|replacement|repair|follower|top cap|\bsprings?\b|pk balls|removal tool|rosette|\broses\b|(?<!gate)latch\b|emergency key|key gauge|filler plate|charge|installation kit|retrofit kit|template|\bjig\b/i],
  ['Keyless & smart locks', /keyless|smart ?code|keypad|bluetooth|wi-?fi|z-?wave|electronic|touchscreen|\bhalo\b|\baura\b|\bkevo\b|encode|\bsense\b|powerbolt|touchpad|smart lock/i],
  ['Combo packs', /combo\b|project pack|entry set/i],
  ['Handlesets', /handleset|handle set|entrance grip|sectional/i],
  ['Deadbolts', /deadbolt|dead bolt/i],
  ['Commercial', /commercial|storelock|store lock|exit device|panic|mortise|classroom|storeroom|door closer/i],
  ['Door levers', /lever/i],
  ['Door knobs', /knob/i],
  ['Cabinet hardware', /\bpull\b/i]
];
// A lockset priced under $9 is a spare part for that lockset, whatever its name says.
const LOCKSETS = new Set(['Keyless & smart locks', 'Combo packs', 'Handlesets', 'Deadbolts', 'Door levers', 'Door knobs']);
function typeOf(name, brand = '', price = null) {
  const text = /^(elements|jeffrey alexander|hardware resources)/i.test(brand) && !name.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} / ${name}` : name;
  for (const [label, re] of TYPES) {
    if (!re.test(text)) continue;
    return LOCKSETS.has(label) && price != null && price < 9 ? 'Parts & rekey' : label;
  }
  return 'Other';
}

const BRANDS = ['Kwikset', 'Schlage', 'Master Lock', 'Master', 'Don-Jo', 'Hager', 'Ives', 'Kidde', 'BHP', 'Price Pfister', 'Pfister', 'Cal-Royal', 'Hardware Resources', 'Jeffrey Alexander', 'Elements', 'Weiser', 'Baldwin'];
const BRAND_ALIAS = { Master: 'Master Lock', Hager: 'Hager Hardware', Kidde: 'Kidde United Technologies', Pfister: 'Price Pfister' };
function brandFromName(name) {
  const first = name.split('/')[0].trim();
  const hit = BRANDS.find((b) => first.toLowerCase() === b.toLowerCase() || first.toLowerCase().startsWith(b.toLowerCase() + ' '));
  return hit ? (BRAND_ALIAS[hit] || hit) : '';
}

function parseProduct(url, html) {
  let ld = null;
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const d = JSON.parse(m[1].replace(/"description":\s*,/, '"description": "",'));
      if (d['@type'] === 'Product' || d['@type'] === 'ProductGroup') { ld = d; break; }
    } catch { /* skip malformed block */ }
  }
  if (!ld) return null;
  let offer = ld.offers || (ld.hasVariant && ld.hasVariant[0] && ld.hasVariant[0].offers) || {};
  if (Array.isArray(offer)) offer = offer[0] || {};
  const rrp = html.match(/"rrp_without_tax":\{"formatted":"[^"]*","value":([\d.]+)/);
  const price = Number(offer.price ?? offer.lowPrice);
  const name = decode(ld.name);
  const brand = decode(ld.brand && ld.brand.name) || brandFromName(name);
  return {
    name,
    sku: ld.sku || '',
    brand,
    type: typeOf(name, brand, Number.isFinite(price) ? price : null),
    price: Number.isFinite(price) ? price : null,
    listPrice: rrp ? Number(rrp[1]) : null,
    inStock: /InStock/i.test(String(offer.availability || '')),
    url,
    image: typeof ld.image === 'string' ? ld.image : (Array.isArray(ld.image) ? ld.image[0] : ''),
    description: decode(ld.description).slice(0, 220)
  };
}

const REUSE = process.argv.includes('--reuse');
let previous = null;
if (REUSE) { try { previous = JSON.parse(await fs.readFile(OUT, 'utf8')); } catch { previous = null; } }

const sm = await get(`${SITE}/xmlsitemap.php?type=products&page=1`);
if (!sm.text) { console.error('Sitemap request failed', sm.status, sm.error || ''); process.exit(1); }
const allUrls = locs(sm.text).slice(0, LIMIT);
const cats = locs((await get(`${SITE}/xmlsitemap.php?type=categories&page=1`)).text);
const brandUrls = locs((await get(`${SITE}/xmlsitemap.php?type=brands&page=1`)).text).filter((u) => !/\/brands$/.test(u));

const products = [];
if (previous) {
  for (const p of previous.products) { p.brand = p.brand || brandFromName(p.name); p.type = typeOf(p.name, p.brand, p.price); products.push(p); }
}
const have = new Set(products.map((p) => p.url));
const urls = allUrls.filter((u) => !have.has(u));
console.log(`${allUrls.length} product URLs in sitemap, ${urls.length} to fetch, ${cats.length} category URLs, ${brandUrls.length} brand URLs`);

const failed = [];
let next = 0;
async function worker() {
  while (next < urls.length) {
    const url = urls[next++];
    const res = await get(url);
    const p = res.text ? parseProduct(url, res.text) : null;
    if (p) products.push(p); else failed.push({ url, status: res.status });
    if ((next) % 100 === 0) console.log(`${next}/${urls.length} (${failed.length} failed)`);
    await sleep(250);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

// Service lines and notices are in the product sitemap but are not products.
const real = products.filter((p) => p.price > 0 && !/^(free returns|master keying charge)/i.test(p.name));
real.sort((a, b) => a.name.localeCompare(b.name));
const fetchedAt = new Date().toISOString();
const out = {
  source: SITE,
  fetchedAt,
  counts: { products: real.length, failed: failed.length, categoryPages: cats.length, brands: brandUrls.length },
  brandPages: brandUrls,
  topCategories: cats.filter((u) => u.replace(SITE, '').split('/').filter(Boolean).length === 1),
  products: real,
  failed
};
await fs.mkdir(path.dirname(OUT), { recursive: true });
await fs.writeFile(OUT, JSON.stringify(out));

// Compact copy for the dashboard: [name, sku, brand, type, price, listPrice, path]
const slim = {
  source: SITE, fetchedAt, counts: out.counts,
  products: real.map((p) => [p.name, p.sku, p.brand, p.type, p.price, p.listPrice, p.url.replace(SITE, '')])
};
await fs.writeFile(path.join(ROOT, 'data', 'catalog.js'), '/* Generated by scripts/fetch-catalog.mjs. Do not edit by hand. */\nwindow.DLD_CATALOG = ' + JSON.stringify(slim) + ';\n');
console.log(`Wrote ${real.length} products to data/catalog.json and data/catalog.js (${failed.length} failed)`);
