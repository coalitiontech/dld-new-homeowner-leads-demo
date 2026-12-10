(function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Password gate
   * This is a soft gate for a static page: it keeps casual visitors out,
   * but the page source is public, so it is not real access control.
   * ------------------------------------------------------------------ */
  var PASS_HASH = 'b33533287d4370dabaf825dbba48916048c2fe4e0ffcf0557188796e40c1c2bd';
  var SESSION_KEY = 'dld-demo-unlocked';

  function sha256(ascii) {
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    var maxWord = Math.pow(2, 32), result = '', words = [], bitLen = ascii.length * 8;
    var hash = [], k = [], primes = 0, composite = {}, i, j;
    for (var c = 2; primes < 64; c++) {
      if (!composite[c]) {
        for (i = 0; i < 313; i += c) composite[i] = c;
        hash[primes] = (Math.pow(c, 0.5) * maxWord) | 0;
        k[primes++] = (Math.pow(c, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) {
      j = ascii.charCodeAt(i);
      if (j >> 8) return '';
      words[i >> 2] |= j << ((3 - i) % 4) * 8;
    }
    words[words.length] = (bitLen / maxWord) | 0;
    words[words.length] = bitLen;
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16), old = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2], a = hash[0], e = hash[4];
        var t1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ (~e & hash[6])) + k[i] +
          (w[i] = i < 16 ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        var t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(t1 + t2) | 0].concat(hash);
        hash[4] = (hash[4] + t1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + old[i]) | 0;
    }
    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        var b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }


  var gate = document.getElementById('gate');
  var appEl = document.getElementById('app');

  function unlock() {
    gate.hidden = true;
    appEl.hidden = false;
    document.body.classList.remove('is-locked');
    start();
  }

  /* ------------------------------------------------------------------ *
   * Data
   * ------------------------------------------------------------------ */
  var DATA = window.DLD_LEADS || { generatedAt: null, windowDays: 30, sources: [], leads: [] };
  var CAT = window.DLD_CATALOG || { products: [], counts: {} };
  var STORE = 'https://doorlocksdirect.com';
  var STATUS_KEY = 'dld-lead-status';
  var STATUSES = ['New', 'Queued', 'Contacted', 'Not a fit'];

  var byId = {};
  var sourceByKey = {};
  function indexData() {
    byId = {}; sourceByKey = {};
    DATA.leads.forEach(function (l) { byId[l.id] = l; });
    DATA.sources.forEach(function (s) { sourceByKey[s.key] = s; });
  }
  indexData();

  // Catalog rows are [name, sku, brand, type, price, listPrice, path].
  var catByType = {};
  CAT.products.forEach(function (p) { (catByType[p[3]] = catByType[p[3]] || []).push(p); });
  Object.keys(catByType).forEach(function (t) { catByType[t].sort(function (a, b) { return a[4] - b[4]; }); });

  var saved = {};
  try { saved = JSON.parse(localStorage.getItem(STATUS_KEY) || '{}') || {}; } catch (e) { saved = {}; }
  function saveStatuses() { try { localStorage.setItem(STATUS_KEY, JSON.stringify(saved)); } catch (e) { /* storage blocked */ } }
  function statusOf(l) { return saved[l.id] || 'New'; }

  var state = {
    tab: 'leads',
    q: '', windowDays: 'all', source: 'all', type: 'all', quality: 'all', reach: 'all', status: 'all',
    sort: { key: 'date', dir: 'desc' },
    page: 1, pageSize: 25,
    selected: {},
    openId: null,
    draftTab: null,
    cat: { q: '', type: 'all', brand: 'all', page: 1, sort: { key: 'name', dir: 'asc' } }
  };

  /* ------------------------------------------------------------------ *
   * Helpers
   * ------------------------------------------------------------------ */
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function parseIso(s) { var p = String(s).slice(0, 10).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function shortDate(s) { if (!s) return ''; var d = parseIso(s); return MONTHS[d.getMonth()] + ' ' + d.getDate() + (d.getFullYear() !== new Date().getFullYear() ? ', ' + d.getFullYear() : ''); }
  function longDate(s) { if (!s) return ''; var d = parseIso(s); return WEEKDAYS[d.getDay()] + ', ' + MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear(); }
  function stamp(isoTs) {
    if (!isoTs) return 'never';
    var d = new Date(isoTs), h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0');
    return MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear() + ' at ' + (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM');
  }
  function isoDay(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  // The data is a fixed snapshot, so ages are counted to the snapshot date, not to today.
  var ASOF = parseIso(DATA.generatedAt ? String(DATA.generatedAt).slice(0, 10) : isoDay(new Date()));
  var ASOF_LABEL = MONTHS[ASOF.getMonth()] + ' ' + ASOF.getDate() + ', ' + ASOF.getFullYear();
  function daysOld(l) { return l.daysOld != null ? l.daysOld : Math.round((ASOF - parseIso(l.date)) / 86400000); }
  function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function money2(n) { return '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function num(n) { return Number(n).toLocaleString('en-US'); }
  function pct(a, b) { return b ? Math.round((a / b) * 100) + '%' : '0%'; }
  function ago(n) { return n <= 0 ? 'on the snapshot date' : n === 1 ? '1 day before the snapshot' : n + ' days before the snapshot'; }
  function opt(value, label, current) {
    return '<option value="' + esc(value) + '"' + (String(current) === String(value) ? ' selected' : '') + '>' + esc(label) + '</option>';
  }
  function place(l) { return [l.city, [l.state, l.zip].filter(Boolean).join(' ')].filter(Boolean).join(', '); }
  function fullAddress(l) {
    if (l.addressIsOffice) return l.address;
    return [l.address, place(l)].filter(Boolean).join(', ');
  }
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 3200);
  }

  /* ------------------------------------------------------------------ *
   * Segments, product suggestions and outreach drafts
   * Drafts are templates filled from the record. Nothing is generated by
   * a model and nothing is sent.
   * ------------------------------------------------------------------ */
  function segmentOf(l) {
    var t = l.leadType, s = String(l.subType || '').toLowerCase();
    if (t === 'Apartment community') return 'apartment';
    if (t === 'Property manager') return 'pm';
    if (t === 'Locksmith') return 'locksmith';
    if (t === 'New homeowner') return s.indexOf('absentee') > -1 ? 'absentee' : s.indexOf('new construction') > -1 ? 'newbuild' : 'homeowner';
    if (t === 'Real estate investor') return 'investor';
    if (t === 'Security installer') return 'security';
    if (t === 'Reseller') return 'reseller';
    if (t === 'Facility operator') return s.indexOf('storage') > -1 ? 'storage' : 'hotel';
    if (t === 'Permit project') return s.indexOf('commercial') > -1 ? 'commercial' : s.indexOf('new') > -1 ? 'builder' : 'remodeler';
    if (/commercial|construction company/.test(s)) return 'commercial';
    if (/remodel|carpentry|door|handyman/.test(s)) return 'remodeler';
    return 'builder';
  }

  var SUGGEST = {
    homeowner: [['Deadbolts', 'Replace every exterior deadbolt so earlier keys stop working'], ['Combo packs', 'Entry knob or lever with a matching deadbolt, keyed alike'], ['Handlesets', 'Front door upgrade while the locks are being changed'], ['Keyless & smart locks', 'Keypad entry, so there are no keys to copy']],
    newbuild: [['Keyless & smart locks', 'Step up from the builder deadbolt'], ['Handlesets', 'Front door set in a finish the owner picked'], ['Door levers', 'Replace builder-grade interior hardware']],
    absentee: [['Keyless & smart locks', 'Give a tenant or cleaner a code instead of a key'], ['Key storage', 'On-site key box for trades and guests'], ['Combo packs', 'Keyed-alike entry set and deadbolt']],
    investor: [['Combo packs', 'One keyed-alike entry set and deadbolt per house'], ['Deadbolts', 'Change every exterior lock at acquisition'], ['Keyless & smart locks', 'Code access for showings and tenants'], ['Key storage', 'Lock boxes for showings and trades']],
    pm: [['Parts & rekey', 'Pins, cylinders and keying kits for turnovers'], ['Deadbolts', 'Unit entry deadbolts in volume'], ['Combo packs', 'Matched entry set and deadbolt per unit'], ['Key storage', 'Key cabinets for the office']],
    apartment: [['Parts & rekey', 'Pins, cylinders and keying kits for turnovers'], ['Deadbolts', 'Unit entry deadbolts in volume'], ['Combo packs', 'Matched entry set and deadbolt per unit'], ['Key storage', 'Key cabinets for the management office'], ['Keyless & smart locks', 'Keypad locks for offices and common rooms']],
    builder: [['Combo packs', 'Entry set and deadbolt per house, keyed alike'], ['Door levers', 'Interior passage and privacy sets by the house'], ['Door knobs', 'Lower-cost interior option'], ['Handlesets', 'Front door set for models and upgrades'], ['Hinges & door hardware', 'Hinges, stops and plates on the same order']],
    remodeler: [['Handlesets', 'New front door hardware'], ['Door levers', 'Interior door hardware through the job'], ['Deadbolts', 'Exterior doors touched by the work'], ['Cabinet hardware', 'Kitchen and bath pulls for the same job'], ['Bath accessories', 'Towel bars and hooks in the matching finish']],
    commercial: [['Door levers', 'Passage and privacy levers for offices'], ['Hinges & door hardware', 'Hinges, stops, plates and closers'], ['Keyless & smart locks', 'Keypad locks for offices and storerooms'], ['Deadbolts', 'Exterior and back-of-house doors']],
    locksmith: [['Parts & rekey', 'Pins, cylinders and keying kits'], ['Interior trim packs', 'Replacement trim without the full lockset'], ['Deadbolts', 'Stock for installs'], ['Keyless & smart locks', 'Keypad locks for upsell']],
    storage: [['Padlocks', 'Unit padlocks for resale at the counter'], ['Key storage', 'Key cabinets for the office'], ['Keyless & smart locks', 'Office and gate doors']],
    hotel: [['Door levers', 'Guest room and back-of-house levers'], ['Hinges & door hardware', 'Hinges, stops and plates'], ['Bath accessories', 'Towel bars and hooks in matching finishes'], ['Keyless & smart locks', 'Keypad locks for staff doors']],
    security: [['Keyless & smart locks', 'Smart locks to bundle with alarm and camera installs'], ['Deadbolts', 'Mechanical backup on the same door']],
    reseller: [['Combo packs', 'Fast-moving entry and deadbolt sets'], ['Deadbolts', 'Core security line'], ['Door knobs', 'Interior basics'], ['Parts & rekey', 'Keys, pins and cylinders']]
  };

  function suggestionsFor(l) {
    return (SUGGEST[segmentOf(l)] || SUGGEST.builder).map(function (pair) {
      var list = catByType[pair[0]] || [];
      if (!list.length) return null;
      var picks = [list[Math.floor(list.length * 0.25)], list[Math.floor(list.length * 0.65)]].filter(function (p, i, arr) { return p && arr.indexOf(p) === i; });
      return { type: pair[0], why: pair[1], count: list.length, min: list[0][4], max: list[list.length - 1][4], picks: picks };
    }).filter(Boolean);
  }

  var PITCH = {
    apartment: { head: 'Turnovers without new locks.', line: 'We supply Kwikset and Schlage deadbolts, entry sets and rekey parts to apartment communities, shipped from stock. Managers most often ask us for rekeyable deadbolts, so a turnover is a quick rekey instead of a new lock, and for matched sets ordered by the building.' },
    pm: { head: 'Turnovers without new locks.', line: 'We supply Kwikset and Schlage deadbolts, entry sets and rekey parts to property managers, shipped from stock. Most managers start with rekeyable deadbolts, so a move-out is a quick rekey instead of a new lock, and a key cabinet for the office.' },
    investor: { head: 'One key for every door.', line: 'Every house that changes hands needs its locks changed before anyone moves in. We ship Kwikset and Schlage entry sets with matching deadbolts, keyed alike per house, along with lock boxes for showings and trades.' },
    builder: { head: 'Door hardware by the house.', line: 'We ship Kwikset and Schlage door hardware by the house: keyed-alike entry sets, interior levers and knobs, hinges and stops, in the finish on your spec sheet.' },
    remodeler: { head: 'Hardware for the whole job.', line: 'When a remodel touches doors, kitchens or baths, we can ship the hardware for the whole job in one order: handlesets, interior levers, cabinet pulls and bath accessories in matching finishes.' },
    commercial: { head: 'Door hardware for the build-out.', line: 'For build-outs and tenant finishes we ship interior levers, hinges, stops and plates, and keypad locks for offices, from stock.' },
    locksmith: { head: 'Pins, cylinders and trim, in stock.', line: 'We stock the parts a locksmith goes through every week: Kwikset and Schlage pins, cylinders, keying kits and interior trim packs, plus deadbolts and keypad locks for installs.' },
    storage: { head: 'Padlocks and key cabinets, in stock.', line: 'We carry padlocks, key cabinets and keypad locks for office and gate doors, shipped from stock.' },
    hotel: { head: 'Levers, hinges and bath hardware, matched.', line: 'We ship interior levers, hinges and bath accessories in matching finishes, and keypad locks for staff doors.' },
    security: { head: 'Smart locks for your installs.', line: 'Installers add Kwikset and Schlage smart locks and keypad deadbolts to alarm and camera jobs. We ship from stock, so you are not holding inventory.' },
    reseller: { head: 'Kwikset and Schlage, shipped from stock.', line: 'We sell Kwikset and Schlage entry sets, deadbolts, knobs and rekey parts online and ship from stock.' }
  };

  function whyNow(l) {
    var d = longDate(l.date).replace(/^\w+, /, '');
    if (l.source === 'tx-sales-tax') return 'I saw that ' + l.name + ' was issued a Texas sales tax permit on ' + d + '.';
    if (l.source === 'tx-franchise') return 'I saw that ' + l.name + ' was registered with the state on ' + d + '.';
    if (l.source === 'hud-multifamily') return 'HUD\'s public records list you as the management contact for ' + l.name + (l.units ? ', a ' + l.units + '-unit community in ' + l.city : '') + '.';
    if (l.source === 'austin-permits') return l.permits > 1 ? 'I saw that ' + l.name + ' has been issued ' + l.permits + ' building permits in Austin in the past month.' : 'I saw that ' + l.name + ' was issued a building permit in Austin on ' + d + '.';
    if (l.source === 'pearland-permits') return 'I saw the ' + String(l.subType).toLowerCase() + ' permit issued on ' + d + ' for ' + l.address + ' in Pearland.';
    if (l.units > 1) return 'County records show ' + l.name + ' took title to ' + l.units + ' homes in ' + l.county + ' County in the past ' + (DATA.windowDays || 30) + ' days.';
    return 'County records show ' + l.name + ' took title to ' + l.address + ' in ' + l.city + ' on ' + d + '.';
  }

  function draftsFor(l) {
    var seg = segmentOf(l);
    var out = {};
    var first = l.contactName ? l.contactName.split(' ')[0] : '';
    var street = String(l.address || '').replace(/^\d+\s+/, '').replace(/\s+#\w+$/, '');
    var mailTo = l.mailing || fullAddress(l);
    var addressee;

    if (seg === 'homeowner' || seg === 'newbuild' || seg === 'absentee') {
      // Residential: mail only, addressed to the household, never by name.
      var built = l.details && l.details['Year built'];
      var head, sub, body;
      if (seg === 'newbuild') {
        head = 'Your builder chose the locks.'; sub = 'You get to choose the next ones.';
        body = 'Congratulations on the new house on ' + street + '. Builder hardware does the job, but the same key pattern passed through a lot of hands during construction. Most owners rekey or swap the deadbolts in the first month, and many move to a keypad so there are no keys to hand out at all.';
      } else if (seg === 'absentee') {
        head = 'Who has a key to ' + street + '?'; sub = 'Easier to manage from wherever you are.';
        body = 'Congratulations on the purchase. When you are not at the property every day, a keypad deadbolt lets you give a cleaner, tenant or guest a code and take it back without a trip. We also carry key storage boxes and keyed-alike sets for every exterior door.';
      } else {
        head = 'Welcome to ' + (l.city || 'the neighborhood') + '.'; sub = 'First-week job: make sure yours are the only keys.';
        body = 'Congratulations on the new place on ' + street + '. ' + (built ? 'A house built in ' + built + ' has had ' + (new Date().getFullYear() - built) + ' years of spare keys handed to neighbors, contractors and sitters. ' : 'Every house collects spare keys with neighbors, contractors and sitters. ') + 'A new deadbolt goes in with one screwdriver in about 20 minutes, and every old copy stops working. We stock Kwikset and Schlage deadbolts, handlesets and keyed-alike sets, so one key opens every exterior door.';
      }
      addressee = 'The New Homeowner';
      out.postcard = { head: head, sub: sub, body: body, addressee: addressee, mailTo: mailTo };
      return out;
    }

    var p = PITCH[seg] || PITCH.builder;
    var why = whyNow(l);
    var close = 'Would it help if I sent a short price list for the items above? Orders over $299 ship free.';
    var sign = 'Door Locks Direct\ndoorlocksdirect.com';

    if (l.email) {
      out.email = {
        to: l.email,
        subject: seg === 'apartment' ? 'Lock hardware for ' + l.name : seg === 'pm' ? 'Lock hardware for your rentals' : seg === 'locksmith' ? 'Kwikset and Schlage parts for ' + l.name : 'Door hardware for ' + l.name,
        body: (first ? 'Hi ' + first + ',' : 'Hello,') + '\n\n' + why + ' I\'m writing from Door Locks Direct.\n\n' + p.line + '\n\n' + close + '\n\n' + sign
      };
    }
    if (l.phone || l.phone2) {
      out.call = {
        number: l.phone || l.phone2,
        points: [
          ['Ask for', (l.contactName || 'whoever buys door hardware') + (l.contactTitle ? ', ' + l.contactTitle : '') + (l.org ? ' at ' + l.org : '')],
          ['Why now', why.replace(/^I saw that |^I saw /, '').replace(/^HUD's public records list you as/, 'Listed with HUD as').replace(/\.$/, '')],
          ['Lead with', p.line.split('. ')[0] + '.'],
          ['Ask', 'Who orders locks and door hardware, and what they pay today for the item they buy most.'],
          ['Leave behind', 'Offer to email a price list. Orders over $299 ship free.']
        ]
      };
    }
    if (mailTo && !l.nameWithheld) {
      addressee = (l.contactName ? l.contactName + '\n' : '') + (l.org || l.name);
      out.postcard = { head: p.head, sub: l.name, body: why.replace(/^I saw that /, 'We noticed ').replace(/^I saw /, 'We noticed ') + ' ' + p.line, addressee: addressee, mailTo: mailTo };
    } else if (l.address) {
      out.postcard = { head: p.head, sub: l.subType, body: 'We noticed the ' + String(l.subType).toLowerCase() + ' permit for this address. ' + p.line, addressee: 'Project Manager', mailTo: fullAddress(l) };
    }
    return out;
  }

  /* ------------------------------------------------------------------ *
   * Leads view
   * ------------------------------------------------------------------ */
  var COLS = [
    { key: 'date', label: 'Date', get: function (l) { return l.date; } },
    { key: 'name', label: 'Lead', get: function (l) { return (l.nameWithheld ? 'zzz' : '') + String(l.name).toLowerCase(); } },
    { key: 'source', label: 'Source', opt: true, get: function (l) { return (sourceByKey[l.source] || {}).name || l.source; } },
    { key: 'place', label: 'Location', get: function (l) { return (l.city || '') + l.zip; } },
    { key: 'contact', label: 'Contact', get: function (l) { return l.reach === 'Email + phone' ? 0 : l.reach === 'Email' ? 1 : l.reach === 'Phone' ? 2 : 3; } },
    { key: 'score', label: 'Quality', numeric: true, get: function (l) { return l.score; } },
    { key: 'status', label: 'Status', opt: true, get: function (l) { return STATUSES.indexOf(statusOf(l)); } }
  ];

  function matchesFilters(l) {
    if (state.windowDays !== 'all' && daysOld(l) > +state.windowDays) return false;
    if (state.source !== 'all' && l.source !== state.source) return false;
    if (state.type !== 'all' && l.leadType !== state.type) return false;
    if (state.quality !== 'all' && l.quality !== state.quality) return false;
    if (state.status !== 'all' && statusOf(l) !== state.status) return false;
    if (state.reach === 'email' && !l.email) return false;
    if (state.reach === 'phone' && !(l.phone || l.phone2)) return false;
    if (state.reach === 'either' && !(l.email || l.phone || l.phone2)) return false;
    if (state.reach === 'mail' && (l.email || l.phone || l.phone2)) return false;
    return true;
  }

  function filteredLeads() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.leads.filter(function (l) {
      if (!matchesFilters(l)) return false;
      if (q) {
        var hay = [l.name, l.org, l.contactName, l.address, l.city, l.zip, l.county, l.subType, l.leadType, l.phone, l.email, l.mailing].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    var col = COLS.filter(function (c) { return c.key === state.sort.key; })[0] || COLS[0];
    var dir = state.sort.dir === 'asc' ? 1 : -1;
    rows.sort(function (a, b) {
      var x = col.get(a), y = col.get(b);
      if (x < y) return -1 * dir;
      if (x > y) return 1 * dir;
      return b.score - a.score || (a.date < b.date ? 1 : -1);
    });
    return rows;
  }

  function renderLeads() {
    var main = document.getElementById('main');
    var types = {};
    DATA.leads.forEach(function (l) { types[l.leadType] = (types[l.leadType] || 0) + 1; });
    var typeOpts = Object.keys(types).sort(function (a, b) { return types[b] - types[a]; }).map(function (t) { return opt(t, t + ' (' + num(types[t]) + ')', state.type); }).join('');
    var srcOpts = DATA.sources.map(function (s) { return opt(s.key, s.name + ' (' + num(s.count) + ')', state.source); }).join('');

    main.innerHTML =
      '<section class="stats" id="stats"></section>' +
      '<div class="work" id="work">' +
        '<section class="feed">' +
          '<div class="toolbar">' +
            '<div class="field field-search"><label for="f-q">Search</label><input type="search" id="f-q" placeholder="Name, address, ZIP, phone or email" value="' + esc(state.q) + '"></div>' +
            '<div class="field"><label for="f-window">Date</label><select id="f-window">' +
              opt('all', 'Any date', state.windowDays) + opt(7, 'Latest 7 days', state.windowDays) + opt(14, 'Latest 14 days', state.windowDays) + opt(30, 'Latest 30 days', state.windowDays) + '</select></div>' +
            '<div class="field field-wide"><label for="f-source">Source</label><select id="f-source">' + opt('all', 'All sources', state.source) + srcOpts + '</select></div>' +
            '<div class="field field-wide"><label for="f-type">Lead type</label><select id="f-type">' + opt('all', 'All types', state.type) + typeOpts + '</select></div>' +
            '<div class="field"><label for="f-quality">Quality</label><select id="f-quality">' +
              opt('all', 'Any quality', state.quality) + opt('High', 'High (70+)', state.quality) + opt('Medium', 'Medium (50 to 69)', state.quality) + opt('Low', 'Low (under 50)', state.quality) + '</select></div>' +
            '<div class="field"><label for="f-reach">Contact</label><select id="f-reach">' +
              opt('all', 'Any contact', state.reach) + opt('either', 'Phone or email', state.reach) + opt('email', 'Has email', state.reach) + opt('phone', 'Has phone', state.reach) + opt('mail', 'Mail only', state.reach) + '</select></div>' +
            '<div class="field"><label for="f-status">Status</label><select id="f-status">' + opt('all', 'Any status', state.status) + STATUSES.map(function (s) { return opt(s, s, state.status); }).join('') + '</select></div>' +
            '<div class="toolbar-actions">' +
              '<button type="button" class="btn" data-action="export">Export CSV</button>' +
              '<button type="button" class="btn btn-primary" id="bulk-queue" data-action="bulk-queue" disabled>Add to queue</button>' +
            '</div>' +
          '</div>' +
          '<div id="table"></div>' +
        '</section>' +
        '<aside class="detail" id="detail" hidden></aside>' +
      '</div>';
    renderStats();
    renderTable();
    renderDetail();
  }

  function renderStats() {
    var el = document.getElementById('stats');
    if (!el) return;
    var rows = filteredLeads();
    var high = 0, phone = 0, email = 0, week = 0, srcs = {};
    rows.forEach(function (l) {
      if (l.quality === 'High') high++;
      if (l.phone || l.phone2) phone++;
      if (l.email) email++;
      if (daysOld(l) <= 7) week++;
      srcs[l.source] = 1;
    });
    el.innerHTML =
      stat('Leads', num(rows.length), Object.keys(srcs).length + ' of ' + DATA.sources.length + ' sources in view') +
      stat('High quality', num(high), pct(high, rows.length) + ' score 70 or higher') +
      stat('With a phone', num(phone), pct(phone, rows.length) + ' of leads in view') +
      stat('With an email', num(email), pct(email, rows.length) + ' of leads in view') +
      stat('Latest 7 days', num(week), 'up to ' + ASOF_LABEL) +
      '<div class="stat stat-chart"><div class="stat-label">Leads by trigger date</div>' + chart(rows) + '</div>';
  }
  function stat(label, value, note) {
    return '<div class="stat"><div class="stat-label">' + label + '</div><div class="stat-value">' + value + '</div><div class="stat-note">' + note + '</div></div>';
  }

  function chart(rows) {
    var span = state.windowDays === 'all' ? (DATA.windowDays || 30) : +state.windowDays;
    var days = [], today = ASOF;
    for (var i = span; i >= 0; i--) days.push(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i));
    var counts = {}, older = 0, first = isoDay(days[0]);
    rows.forEach(function (l) { if (l.date < first) older++; else counts[l.date] = (counts[l.date] || 0) + 1; });
    var max = 1;
    days.forEach(function (d) { max = Math.max(max, counts[isoDay(d)] || 0); });
    var W = 300, H = 74, top = 4, base = 56, slot = W / days.length, bw = Math.max(1.5, slot - (span > 30 ? 1 : 2));
    var out = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Leads per day over the ' + span + ' days to ' + ASOF_LABEL + ', peak ' + max + '">';
    out += '<line x1="0" y1="' + base + '" x2="' + W + '" y2="' + base + '" class="chart-axis"/>';
    var lastTick = -99;
    days.forEach(function (d, i) {
      var key = isoDay(d), c = counts[key] || 0, x = i * slot + (slot - bw) / 2;
      if (c) {
        var h = Math.max(1.5, (c / max) * (base - top));
        out += '<rect class="chart-bar" x="' + x.toFixed(1) + '" y="' + (base - h).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '"><title>' + longDate(key) + ': ' + c + (c === 1 ? ' lead' : ' leads') + '</title></rect>';
      }
      var tickEvery = span > 30 ? 14 : 7;
      if ((d.getDay() === 1 && i - lastTick >= tickEvery) || i === 0) {
        var tx = i * slot, late = tx > W - 34;
        if (i === 0 || i > 3) { out += '<text class="chart-tick" x="' + (late ? W : tx).toFixed(1) + '" y="' + (H - 4) + '"' + (late ? ' text-anchor="end"' : '') + '>' + MONTHS[d.getMonth()] + ' ' + d.getDate() + '</text>'; lastTick = i; }
      }
    });
    out += '</svg><div class="stat-note">Peak ' + max + ' in a day.' + (older ? ' ' + num(older) + ' older records are not charted.' : '') + '</div>';
    return out;
  }

  function contactCell(l) {
    var ph = l.phone || l.phone2;
    if (l.email && ph) return '<span class="addr">' + esc(ph) + '</span><span class="sub">' + esc(l.email) + '</span>';
    if (l.email) return '<span class="addr">' + esc(l.email) + '</span>';
    if (ph) return '<span class="addr">' + esc(ph) + '</span>' + (l.contactName ? '<span class="sub">' + esc(l.contactName) + '</span>' : '');
    return '<span class="muted">Mail only</span>';
  }

  function renderTable() {
    var el = document.getElementById('table');
    if (!el) return;
    var rows = filteredLeads();
    var pages = Math.max(1, Math.ceil(rows.length / state.pageSize));
    if (state.page > pages) state.page = pages;
    var start = (state.page - 1) * state.pageSize;
    var pageRows = rows.slice(start, start + state.pageSize);
    var allChecked = pageRows.length > 0 && pageRows.every(function (l) { return state.selected[l.id]; });

    var head = '<th class="col-check"><input type="checkbox" data-action="check-all" aria-label="Select all rows on this page"' + (allChecked ? ' checked' : '') + '></th>' +
      COLS.map(function (c) {
        var active = state.sort.key === c.key;
        return '<th class="' + (c.numeric ? 'num' : '') + (c.opt ? ' opt' : '') + '" aria-sort="' + (active ? (state.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none') + '">' +
          '<button type="button" class="th-btn" data-action="sort" data-key="' + c.key + '">' + c.label +
          '<span class="sort-mark" aria-hidden="true">' + (active ? (state.sort.dir === 'asc' ? '▲' : '▼') : '') + '</span></button></th>';
      }).join('');

    var body = pageRows.map(function (l) {
      var st = statusOf(l), src = sourceByKey[l.source] || {};
      var title = l.nameWithheld ? (l.address || l.name) : l.name;
      var under = l.nameWithheld ? l.subType : (l.subType || l.leadType) + (l.org && l.org !== l.name ? ' · ' + l.org : '');
      return '<tr data-id="' + esc(l.id) + '" tabindex="0" class="' + (state.openId === l.id ? 'is-open' : '') + '">' +
        '<td class="col-check"><input type="checkbox" data-action="check" data-id="' + esc(l.id) + '" aria-label="Select ' + esc(title) + '"' + (state.selected[l.id] ? ' checked' : '') + '></td>' +
        '<td class="nowrap">' + shortDate(l.date) + '<span class="sub">' + esc(l.dateLabel.replace(/^Latest /, '').replace(/ issued$| recorded$/, '').replace(/^./, function (c) { return c.toUpperCase(); })) + '</span></td>' +
        '<td class="col-lead"><span class="addr">' + esc(title) + '</span><span class="sub">' + esc(under) + '</span></td>' +
        '<td class="opt col-src">' + esc(src.name || l.source) + '</td>' +
        '<td class="nowrap">' + esc([l.city, l.zip].filter(Boolean).join(' ') || '–') + '<span class="sub">' + esc(l.market === 'Austin' ? 'Austin market' : l.county ? l.county + ' County' : '') + '</span></td>' +
        '<td class="col-contact">' + contactCell(l) + '</td>' +
        '<td class="num nowrap"><span class="score">' + l.score + '</span><span class="q q-' + l.quality.toLowerCase() + '">' + l.quality + '</span></td>' +
        '<td class="nowrap opt"><span class="status status-' + st.toLowerCase().replace(/ /g, '-') + '">' + st + '</span></td>' +
      '</tr>';
    }).join('');

    if (!pageRows.length) {
      body = '<tr class="empty"><td colspan="' + (COLS.length + 1) + '">' + (DATA.leads.length ? 'No leads match these filters. Clear the search or widen the date range.' : 'No lead data is loaded.') + '</td></tr>';
    }

    el.innerHTML =
      '<div class="table-scroll"><table class="grid"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="pager">' +
        '<span>' + (rows.length ? num(start + 1) + ' to ' + num(start + pageRows.length) + ' of ' + num(rows.length) : '0 leads') + '</span>' +
        '<span class="pager-btns">' +
          '<button type="button" class="btn btn-small" data-action="page" data-dir="-1"' + (state.page <= 1 ? ' disabled' : '') + '>Previous</button>' +
          '<span class="pager-pos">Page ' + state.page + ' of ' + num(pages) + '</span>' +
          '<button type="button" class="btn btn-small" data-action="page" data-dir="1"' + (state.page >= pages ? ' disabled' : '') + '>Next</button>' +
        '</span>' +
      '</div>';
    updateBulk();
  }

  function selectedIds() { return Object.keys(state.selected).filter(function (id) { return state.selected[id] && byId[id]; }); }
  function updateBulk() {
    var btn = document.getElementById('bulk-queue');
    if (!btn) return;
    var n = selectedIds().filter(function (id) { return statusOf(byId[id]) === 'New'; }).length;
    btn.disabled = n === 0;
    btn.textContent = n ? 'Add ' + n + ' to queue' : 'Add to queue';
  }

  function fact(k, v, html) { return v ? '<div><dt>' + esc(k) + '</dt><dd>' + (html ? v : esc(v)) + '</dd></div>' : ''; }
  function tel(p) { return '<a href="tel:' + esc(String(p).replace(/[^0-9x+]/g, '')) + '">' + esc(p) + '</a>'; }

  function renderDetail() {
    var el = document.getElementById('detail');
    var work = document.getElementById('work');
    if (!el) return;
    var l = state.openId && byId[state.openId];
    if (!l) { el.hidden = true; el.innerHTML = ''; if (work) work.classList.remove('has-detail'); return; }
    work.classList.add('has-detail');
    el.hidden = false;
    var st = statusOf(l), src = sourceByKey[l.source] || {};
    var title = l.nameWithheld ? (l.address || l.name) : l.name;

    var contact =
      fact('Organization', l.org && l.org !== l.name ? l.org : '') +
      fact('Contact', l.contactName ? l.contactName + (l.contactTitle ? ', ' + l.contactTitle : '') : '') +
      fact('Phone', l.phone ? tel(l.phone) : '', true) +
      fact(l.source === 'hud-multifamily' ? 'On-site office' : 'Second phone', l.phone2 && l.phone2 !== l.phone ? tel(l.phone2) : '', true) +
      fact('Email', l.email ? '<a href="mailto:' + esc(l.email) + '">' + esc(l.email) + '</a>' : '', true) +
      fact(l.addressIsOffice ? 'Office' : l.leadType === 'Permit project' ? 'Job site' : 'Address', fullAddress(l)) +
      fact('Mail to', l.mailing && l.mailing !== fullAddress(l) && !l.addressIsOffice ? l.mailing : '') +
      fact('County', l.county ? l.county + ' County, TX' : '');
    if (l.nameWithheld) contact += fact('Name', 'Private individual. Not shown; mail is addressed to the household.');
    if (!l.phone && !l.phone2 && !l.email) contact += '<p class="fine">This source carries no phone or email. ' + (l.nameWithheld ? 'Deed records never do.' : 'A lookup on the business name is the next step before calling.') + '</p>';

    var parts = l.scoreParts.map(function (p) {
      var note = p.label === 'Timing' ? l.dateLabel + ' ' + ago(daysOld(l)) : p.detail;
      return '<tr><th scope="row">' + p.label + '<span class="sub">' + esc(note) + '</span></th>' +
        '<td class="bar-cell"><span class="bar"><span style="width:' + Math.round((p.pts / p.max) * 100) + '%"></span></span></td>' +
        '<td class="num">' + p.pts + '<span class="of"> / ' + p.max + '</span></td></tr>';
    }).join('');

    var details = Object.keys(l.details || {}).map(function (k) {
      var v = String(l.details[k] == null ? '' : l.details[k]);
      return fact(k, v.length > 240 ? v.slice(0, 240).replace(/\s+\S*$/, '') + ' …' : v);
    }).join('');
    var projects = (l.projects || []).map(function (p) {
      return '<li><span class="pj-date">' + shortDate(p.date) + '</span><span><strong>' + esc(p.address) + '</strong>' +
        '<span class="sub">' + esc(p.kind) + (p.value ? ', ' + money(p.value) : '') + (p.description ? '. ' + esc(String(p.description).slice(0, 110)) : '') + '</span></span></li>';
    }).join('');

    var sugg = suggestionsFor(l).map(function (s) {
      return '<li><strong>' + esc(s.type) + '</strong><span>' + esc(s.why) + '. ' + s.count + ' in the catalog, ' + money2(s.min) + ' to ' + money2(s.max) + '.</span>' +
        s.picks.map(function (p) { return '<a class="pick" href="' + STORE + esc(p[6]) + '" target="_blank" rel="noopener">' + esc(p[0]) + '<span>' + money2(p[4]) + '</span></a>'; }).join('') + '</li>';
    }).join('');

    var drafts = draftsFor(l), tabs = Object.keys(drafts);
    var active = tabs.indexOf(state.draftTab) > -1 ? state.draftTab : tabs[0];
    var draftHtml = '';
    if (active === 'email') {
      draftHtml = '<div class="email"><div class="email-row"><span>To</span>' + esc(drafts.email.to) + '</div><div class="email-row"><span>Subject</span>' + esc(drafts.email.subject) + '</div><pre class="email-body">' + esc(drafts.email.body) + '</pre></div>';
    } else if (active === 'call') {
      draftHtml = '<div class="email"><div class="email-row"><span>Call</span>' + tel(drafts.call.number) + '</div><dl class="facts call">' + drafts.call.points.map(function (p) { return fact(p[0], p[1]); }).join('') + '</dl></div>';
    } else if (active === 'postcard') {
      var pc = drafts.postcard;
      draftHtml =
        '<div class="pc-label">Front, 6 x 9 in</div>' +
        '<div class="pc pc-front"><img src="assets/dld-logo.webp" alt="Door Locks Direct" width="1029" height="452"><p class="pc-head">' + esc(pc.head) + '</p><p class="pc-sub">' + esc(pc.sub) + '</p></div>' +
        '<div class="pc-label">Back</div>' +
        '<div class="pc pc-back"><div class="pc-copy"><p>' + esc(pc.body) + '</p><p class="pc-offer">Free shipping on orders over $299.</p><p class="pc-url">doorlocksdirect.com</p></div>' +
        '<div class="pc-mail"><div class="pc-indicia">First-Class<br>Presort</div><address>' + esc(pc.addressee).replace(/\n/g, '<br>') + '<br>' + esc(pc.mailTo).replace(/, /, '<br>') + '</address></div></div>';
    }
    var tabNames = { email: 'Email', call: 'Call notes', postcard: 'Postcard' };

    el.innerHTML =
      '<div class="detail-head">' +
        '<div><h2>' + esc(title) + '</h2><p>' + esc(l.leadType) + (l.subType ? ' · ' + esc(l.subType) : '') + '</p></div>' +
        '<button type="button" class="btn btn-small" data-action="close-detail">Close</button>' +
      '</div>' +
      '<div class="detail-status">' +
        '<span><span class="score">' + l.score + '</span><span class="q q-' + l.quality.toLowerCase() + '">' + l.quality + ' quality</span></span>' +
        '<span class="status-set"><label class="vh" for="d-status">Status</label><select id="d-status">' + STATUSES.map(function (s) { return opt(s, s, st); }).join('') + '</select></span>' +
      '</div>' +

      '<h3>Contact <span class="h3-figure">' + esc(l.reach) + '</span></h3>' +
      '<dl class="facts">' + contact + '</dl>' +

      '<h3>Why now <span class="h3-figure">' + ago(daysOld(l)) + '</span></h3>' +
      '<dl class="facts">' + fact(l.dateLabel, longDate(l.date)) + '</dl>' +

      '<h3>Lead quality <span class="h3-figure">' + l.score + ' / 100</span></h3>' +
      '<table class="parts"><tbody>' + parts + '</tbody></table>' +

      '<h3>Record details</h3>' +
      '<dl class="facts">' + details + '</dl>' +
      (projects ? '<h3>' + (l.source.indexOf('deeds') > -1 ? 'Properties' : 'Recent permits') + ' <span class="h3-figure">' + (l.permits || l.units || '') + ' in window</span></h3><ul class="projects">' + projects + '</ul>' : '') +

      '<h3>Source</h3>' +
      '<dl class="facts">' +
        fact('Dataset', '<a href="' + esc(src.url || '#') + '" target="_blank" rel="noopener">' + esc(src.dataset || src.name || l.source) + '</a>', true) +
        fact('Publisher', src.publisher) +
        fact('Record', l.recordUrl ? '<a href="' + esc(l.recordUrl) + '" target="_blank" rel="noopener">Open the source record</a>' : '', true) +
        fact('Snapshot taken', ASOF_LABEL) +
      '</dl>' +

      (sugg ? '<h3>Suggested products <span class="h3-figure">from the live catalog</span></h3><ul class="products">' + sugg + '</ul>' : '') +

      (tabs.length ? '<h3>Outreach draft</h3>' +
        '<div class="seg" role="tablist">' + tabs.map(function (t) { return '<button type="button" role="tab" data-action="draft-tab" data-tab="' + t + '" aria-selected="' + (t === active) + '">' + tabNames[t] + '</button>'; }).join('') + '</div>' +
        draftHtml +
        '<div class="detail-actions"><button type="button" class="btn btn-small" data-action="copy-draft" data-tab="' + active + '">Copy text</button></div>' +
        '<p class="fine">Drafts are templates filled from the record. Review before use; nothing is sent from this page.</p>' : '');
  }

  function exportCsv() {
    var rows = filteredLeads();
    var cols = [['date', 'Date'], ['dateLabel', 'Trigger'], ['sourceName', 'Source'], ['leadType', 'Lead type'], ['subType', 'Segment'], ['name', 'Name'], ['org', 'Organization'], ['contactName', 'Contact'], ['contactTitle', 'Title'], ['phone', 'Phone'], ['phone2', 'Second phone'], ['email', 'Email'], ['address', 'Address'], ['city', 'City'], ['state', 'State'], ['zip', 'ZIP'], ['county', 'County'], ['mailing', 'Mailing address'], ['quality', 'Quality'], ['score', 'Score'], ['reach', 'Contact available'], ['status', 'Status'], ['recordUrl', 'Source record'], ['detailText', 'Details']];
    var q = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
    var lines = [cols.map(function (c) { return q(c[1]); }).join(',')];
    rows.forEach(function (l) {
      var extra = { sourceName: (sourceByKey[l.source] || {}).name || l.source, status: statusOf(l), detailText: Object.keys(l.details || {}).map(function (k) { return k + ': ' + l.details[k]; }).join('; ') };
      lines.push(cols.map(function (c) { return q(extra[c[0]] != null ? extra[c[0]] : l[c[0]]); }).join(','));
    });
    var blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'dld-leads-' + isoDay(new Date()) + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('Exported ' + num(rows.length) + ' leads');
  }

  /* ------------------------------------------------------------------ *
   * Sources view
   * ------------------------------------------------------------------ */
  var NOT_USED = [
    ['Harris County Appraisal District and County Clerk', 'The core Houston deed source. Its servers did not answer from the network this was built on. Worth re-testing from a US-hosted machine; the weekly bulk owner file is the route in.'],
    ['City of Houston permit portals', 'Open-data and permitting hosts were unreachable or blocked from here. The one reachable weekly report was five weeks old and has no contractor or contact fields.'],
    ['Montgomery and Galveston appraisal districts', 'Parcel layers are open but carry no deed or transfer date, so new owners cannot be picked out.'],
    ['Texas Real Estate Commission licence files', 'Brokers, agents and inspectors are listed by name and county only. No address, phone or email.'],
    ['Texas alcohol licence applications', 'Fresh and open, but bars and restaurants are a weak fit for residential door hardware.'],
    ['OpenStreetMap business listings', 'Would add locksmiths and hardware stores with phones. The public query servers were unavailable during the build.'],
    ['Zillow, Redfin, Realtor.com', 'Not used. Their terms forbid automated collection.'],
    ['People-search and skip-trace sites', 'Not used. Phone and email for private homeowners are not public record; a licensed append service is the proper route if the client wants them.']
  ];

  function renderSources() {
    var main = document.getElementById('main');
    var total = { count: 0, high: 0, phone: 0, email: 0 };
    var rows = DATA.sources.map(function (s) {
      total.count += s.count || 0; total.high += s.high || 0; total.phone += s.withPhone || 0; total.email += s.withEmail || 0;
      return '<tr>' +
        '<td class="col-lead"><span class="addr">' + esc(s.name) + '</span><span class="sub">' + esc(s.publisher) + '</span></td>' +
        '<td>' + esc(s.market || '') + '</td>' +
        '<td class="num">' + num(s.count || 0) + '</td>' +
        '<td class="num">' + num(s.high || 0) + '</td>' +
        '<td class="num">' + num(s.withPhone || 0) + '</td>' +
        '<td class="num">' + num(s.withEmail || 0) + '</td>' +
        '<td class="nowrap">' + (s.newest ? shortDate(s.newest) : '–') + '</td>' +
        '<td class="nowrap">' + (s.status === 'ok' ? '<span class="status status-delivered">OK</span>' : '<span class="status status-returned">' + 'Failed' + '</span>') + '</td>' +
      '</tr>';
    }).join('');

    var cards = DATA.sources.map(function (s) {
      return '<section class="src">' +
        '<h3>' + esc(s.name) + '</h3>' +
        '<dl class="facts facts-wide">' +
          fact('Dataset', '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.dataset) + '</a>, ' + esc(s.publisher), true) +
          fact('A lead is', s.trigger) +
          fact('Area', s.area) +
          fact('Contact fields', s.contact) +
          fact('Freshness', s.cadence + (s.newest ? '. Newest record in this pull: ' + longDate(s.newest) + '.' : '')) +
          fact('Terms', s.terms) +
          fact('Endpoint', '<code>' + esc(s.api) + '</code>', true) +
          (s.status !== 'ok' ? fact('Last error', s.error || 'Unknown') : '') +
        '</dl></section>';
    }).join('');

    main.innerHTML =
      '<div class="page-head page-head-row"><div><h1>Sources</h1><p>Every lead comes from a government open-data service that needs no key or login. Each record links back to where it came from.</p></div>' +
        '<div class="refresh"><p class="fine">Fixed snapshot taken ' + ASOF_LABEL + '.<br>This page does not fetch new data.</p></div></div>' +
      '<div class="table-scroll"><table class="grid grid-static"><thead><tr><th>Source</th><th>Market</th><th class="num">Leads</th><th class="num">High quality</th><th class="num">With phone</th><th class="num">With email</th><th>Newest record</th><th>Status</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
        '<tfoot><tr><td colspan="2">' + DATA.sources.length + ' sources</td><td class="num">' + num(total.count) + '</td><td class="num">' + num(total.high) + '</td><td class="num">' + num(total.phone) + '</td><td class="num">' + num(total.email) + '</td><td colspan="2"></td></tr></tfoot></table></div>' +
      '<div class="split split-even split-top">' +
        '<div><h2>What each source provides</h2>' + cards + '</div>' +
        '<div><h2>Checked and not used</h2><ul class="questions">' + NOT_USED.map(function (n) { return '<li><strong>' + esc(n[0]) + '.</strong> ' + esc(n[1]) + '</li>'; }).join('') + '</ul>' +
          '<h2>Data window</h2><ul class="questions">' +
            '<li><strong>Fixed snapshot.</strong> The records were pulled once, on ' + ASOF_LABEL + '. Nothing on this page contacts the sources again, on a schedule or on request.</li>' +
            '<li><strong>' + (DATA.windowDays || 30) + ' days.</strong> Only records whose trigger date falls in the ' + (DATA.windowDays || 30) + ' days before the snapshot are kept.' + (DATA.sources.some(function (x) { return x.standing; }) ? ' The HUD apartment list is a standing register with no per-property event date, so it is kept whole.' : '') + '</li>' +
            '<li><strong>Lead ages.</strong> "Days before the snapshot" is counted to ' + ASOF_LABEL + ', not to today.</li>' +
          '</ul></div>' +
      '</div>';
  }

  /* ------------------------------------------------------------------ *
   * Catalog view
   * ------------------------------------------------------------------ */
  function renderCatalog() {
    var main = document.getElementById('main');
    var c = state.cat;
    var types = {}, brands = {};
    CAT.products.forEach(function (p) {
      var t = types[p[3]] = types[p[3]] || { n: 0, min: Infinity, max: 0, sum: 0 };
      t.n++; t.min = Math.min(t.min, p[4]); t.max = Math.max(t.max, p[4]); t.sum += p[4];
      brands[p[2] || 'Unbranded'] = (brands[p[2] || 'Unbranded'] || 0) + 1;
    });
    var typeNames = Object.keys(types).sort(function (a, b) { return types[b].n - types[a].n; });
    var brandNames = Object.keys(brands).sort(function (a, b) { return brands[b] - brands[a]; });
    var prices = CAT.products.map(function (p) { return p[4]; }).sort(function (a, b) { return a - b; });
    var onSale = CAT.products.filter(function (p) { return p[5] && p[5] > p[4]; }).length;

    main.innerHTML =
      '<div class="page-head"><h1>Catalog</h1><p>Every product page in the store\'s sitemap, read on ' + stamp(CAT.fetchedAt) + '. Lead suggestions are drawn from this list, so prices and links are the store\'s own.</p></div>' +
      '<section class="stats stats-5">' +
        stat('Products', num(CAT.products.length), (CAT.counts.failed || 0) + ' pages could not be read') +
        stat('Brands', num(brandNames.filter(function (b) { return b !== 'Unbranded'; }).length), brandNames.slice(0, 3).join(', ')) +
        stat('Median price', prices.length ? money2(prices[Math.floor(prices.length / 2)]) : '–', prices.length ? money2(prices[0]) + ' to ' + money2(prices[prices.length - 1]) : '') +
        stat('Below list price', num(onSale), pct(onSale, CAT.products.length) + ' of products') +
        stat('Category pages', num(CAT.counts.categoryPages || 0), 'in the store sitemap') +
      '</section>' +
      '<div class="split split-cat">' +
        '<section><h2>By product type</h2><div class="table-scroll"><table class="grid grid-static"><thead><tr><th>Type</th><th class="num">Products</th><th class="num">From</th><th class="num">To</th><th class="num">Average</th></tr></thead><tbody>' +
          typeNames.map(function (t) { var x = types[t]; return '<tr><td class="strong">' + esc(t) + '</td><td class="num">' + x.n + '</td><td class="num">' + money2(x.min) + '</td><td class="num">' + money2(x.max) + '</td><td class="num">' + money2(x.sum / x.n) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' +
        '<h2>By brand</h2><div class="table-scroll"><table class="grid grid-static"><thead><tr><th>Brand</th><th class="num">Products</th><th class="num">Share</th></tr></thead><tbody>' +
          brandNames.map(function (b) { return '<tr><td class="strong">' + esc(b) + '</td><td class="num">' + brands[b] + '</td><td class="num">' + pct(brands[b], CAT.products.length) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' +
        '<p class="fine">Type is assigned from the product name, because the store\'s product pages do not state a category.</p></section>' +
        '<section><h2>Products</h2>' +
          '<div class="toolbar">' +
            '<div class="field field-search"><label for="c-q">Search</label><input type="search" id="c-q" placeholder="Name or SKU" value="' + esc(c.q) + '"></div>' +
            '<div class="field field-wide"><label for="c-type">Type</label><select id="c-type">' + opt('all', 'All types', c.type) + typeNames.map(function (t) { return opt(t, t, c.type); }).join('') + '</select></div>' +
            '<div class="field field-wide"><label for="c-brand">Brand</label><select id="c-brand">' + opt('all', 'All brands', c.brand) + brandNames.map(function (b) { return opt(b, b, c.brand); }).join('') + '</select></div>' +
          '</div><div id="cat-table"></div></section>' +
      '</div>';
    renderCatTable();
  }

  function renderCatTable() {
    var el = document.getElementById('cat-table');
    if (!el) return;
    var c = state.cat, q = c.q.trim().toLowerCase();
    var rows = CAT.products.filter(function (p) {
      if (c.type !== 'all' && p[3] !== c.type) return false;
      if (c.brand !== 'all' && (p[2] || 'Unbranded') !== c.brand) return false;
      if (q && (p[0] + ' ' + p[1]).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    var idx = { name: 0, sku: 1, brand: 2, type: 3, price: 4, list: 5 }[c.sort.key];
    var dir = c.sort.dir === 'asc' ? 1 : -1;
    rows.sort(function (a, b) { var x = a[idx] || (idx > 3 ? 0 : ''), y = b[idx] || (idx > 3 ? 0 : ''); return x < y ? -dir : x > y ? dir : 0; });
    var size = 25, pages = Math.max(1, Math.ceil(rows.length / size));
    if (c.page > pages) c.page = pages;
    var start = (c.page - 1) * size;
    var heads = [['name', 'Product'], ['sku', 'SKU'], ['brand', 'Brand'], ['type', 'Type'], ['price', 'Price', 1], ['list', 'List', 1]];
    el.innerHTML =
      '<div class="table-scroll"><table class="grid"><thead><tr>' + heads.map(function (h) {
        var active = c.sort.key === h[0];
        return '<th class="' + (h[2] ? 'num' : '') + '" aria-sort="' + (active ? (c.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none') + '"><button type="button" class="th-btn" data-action="cat-sort" data-key="' + h[0] + '">' + h[1] + '<span class="sort-mark" aria-hidden="true">' + (active ? (c.sort.dir === 'asc' ? '▲' : '▼') : '') + '</span></button></th>';
      }).join('') + '</tr></thead><tbody>' +
      (rows.slice(start, start + size).map(function (p) {
        return '<tr><td class="col-prod"><a href="' + STORE + esc(p[6]) + '" target="_blank" rel="noopener">' + esc(p[0]) + '</a></td><td class="nowrap">' + esc(p[1]) + '</td><td class="nowrap">' + esc(p[2]) + '</td><td class="nowrap">' + esc(p[3]) + '</td><td class="num">' + money2(p[4]) + '</td><td class="num muted">' + (p[5] && p[5] > p[4] ? money2(p[5]) : '') + '</td></tr>';
      }).join('') || '<tr class="empty"><td colspan="6">No products match.</td></tr>') +
      '</tbody></table></div>' +
      '<div class="pager"><span>' + (rows.length ? num(start + 1) + ' to ' + num(Math.min(start + size, rows.length)) + ' of ' + num(rows.length) : '0 products') + '</span>' +
        '<span class="pager-btns"><button type="button" class="btn btn-small" data-action="cat-page" data-dir="-1"' + (c.page <= 1 ? ' disabled' : '') + '>Previous</button><span class="pager-pos">Page ' + c.page + ' of ' + pages + '</span><button type="button" class="btn btn-small" data-action="cat-page" data-dir="1"' + (c.page >= pages ? ' disabled' : '') + '>Next</button></span></div>';
  }

  /* ------------------------------------------------------------------ *
   * Method view
   * ------------------------------------------------------------------ */
  function renderMethod() {
    var main = document.getElementById('main');
    var types = {};
    DATA.leads.forEach(function (l) { var t = types[l.leadType] = types[l.leadType] || { n: 0, high: 0, reach: 0 }; t.n++; if (l.quality === 'High') t.high++; if (l.email || l.phone || l.phone2) t.reach++; });
    var BUY = {
      'New homeowner': 'Deadbolts and keyed-alike entry sets in the first weeks after closing',
      'Builder or remodeler': 'Entry sets, interior levers and hinges by the house or by the job',
      'Real estate investor': 'A lock change on every acquisition; lock boxes for showings',
      'Property manager': 'Rekey parts and deadbolts at every turnover',
      'Apartment community': 'Rekey parts, unit deadbolts and key cabinets in volume',
      'Permit project': 'Door hardware for the specific job on the permit',
      'Facility operator': 'Padlocks, levers and keypad locks for the site',
      'Security installer': 'Smart locks bundled with alarm and camera installs',
      'Reseller': 'Stock for the shelf',
      'Locksmith': 'Pins, cylinders, keying kits and trim, repeatedly'
    };
    main.innerHTML =
      '<div class="page-head"><h1>Method</h1><p>How a public record becomes a scored lead, what is and is not collected, and where the gaps are.</p></div>' +
      '<div class="split split-even">' +
        '<section>' +
          '<h2>Lead quality score</h2>' +
          '<div class="table-scroll"><table class="grid grid-static wrap"><thead><tr><th>Part</th><th class="num">Points</th><th>What earns them</th></tr></thead><tbody>' +
            '<tr><td class="strong">Fit</td><td class="num">40</td><td>How likely this kind of buyer is to need door hardware. Locksmiths, owner-occupied resales and home builders sit at the top; general real estate holding companies at the bottom. Extra points for high resident turnover, a weak inspection, or several permits.</td></tr>' +
            '<tr><td class="strong">Timing</td><td class="num">25</td><td>Days since the trigger. Full points inside a week, falling to 10 by 60 days and 2 after a year.</td></tr>' +
            '<tr><td class="strong">Size</td><td class="num">20</td><td>Unit count, permits pulled, declared job value or appraised value, whichever the record has.</td></tr>' +
            '<tr><td class="strong">Reach</td><td class="num">15</td><td>Email and phone 15, email 13, phone 12, postal address only 7.</td></tr>' +
          '</tbody><tfoot><tr><td>Total</td><td class="num">100</td><td>High is 70 or more. Medium is 50 to 69. Low is under 50.</td></tr></tfoot></table></div>' +
          '<h2>Lead types in this pull</h2>' +
          '<div class="table-scroll"><table class="grid grid-static wrap"><thead><tr><th>Type</th><th class="num">Leads</th><th class="num">High</th><th class="num">Phone or email</th><th>What they buy</th></tr></thead><tbody>' +
            Object.keys(types).sort(function (a, b) { return types[b].n - types[a].n; }).map(function (t) { return '<tr><td class="strong nowrap">' + esc(t) + '</td><td class="num">' + num(types[t].n) + '</td><td class="num">' + num(types[t].high) + '</td><td class="num">' + num(types[t].reach) + '</td><td>' + esc(BUY[t] || '') + '</td></tr>'; }).join('') +
          '</tbody></table></div>' +
        '</section>' +
        '<section>' +
          '<h2>What is collected</h2>' +
          '<ul class="questions">' +
            '<li><strong>Businesses.</strong> Name, addresses, and any phone, email and named contact the agency itself publishes. These are business records.</li>' +
            '<li><strong>Private homeowners.</strong> The property address, deed date, value and mailing address only. The owner\'s name is dropped before the record is saved, and mail is addressed to the household.</li>' +
            '<li><strong>Homeowner phone and email.</strong> Not collected. They are not in any public record, and this tool does not pull them from people-search sites. A licensed append service such as PropertyRadar (4 to 8 cents a contact) is the proper route.</li>' +
            '<li><strong>Apartment data.</strong> Only property and management fields are read from HUD. Resident statistics in the same file are left out, apart from the yearly move-in rate.</li>' +
          '</ul>' +
          '<h2>Known gaps</h2>' +
          '<ul class="questions">' +
            '<li><strong>The data does not update.</strong> This is a fixed snapshot of the ' + (DATA.windowDays || 30) + ' days to ' + ASOF_LABEL + '. Lead ages and the Timing score are counted to that date.</li>' +
            '<li><strong>Harris County is missing from deeds.</strong> Houston proper sits in Harris County, whose appraisal and clerk servers did not answer from the build network. Fort Bend and Brazoria stand in for the metro. The fetcher is built so a Harris source can be added as one more module.</li>' +
            '<li><strong>Deed dates lag.</strong> Fort Bend runs about three weeks behind, Brazoria five to six. PropertyRadar or a title-plant feed would close that gap.</li>' +
            '<li><strong>Texas hides sale prices.</strong> Values shown are appraisal district values, not what the buyer paid.</li>' +
            '<li><strong>Most business registrations have no phone.</strong> Two Comptroller files give a name and address only. Permits and HUD records are where phones and emails come from.</li>' +
            '<li><strong>Austin is outside the demo area.</strong> It is included because its permit feed is the best open example of contractor phone numbers. Filter by source to leave it out.</li>' +
            '<li><strong>Email outreach rules.</strong> Emails here are business contacts. Any send still needs a working unsubscribe and a postal address under CAN-SPAM.</li>' +
          '</ul>' +
        '</section>' +
      '</div>';
  }

  /* ------------------------------------------------------------------ *
   * Wiring
   * ------------------------------------------------------------------ */
  var VIEWS = { leads: renderLeads, sources: renderSources, catalog: renderCatalog, method: renderMethod };

  function setTab(tab) {
    state.tab = tab;
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    VIEWS[tab]();
    window.scrollTo(0, 0);
  }
  function setMeta() {
    document.getElementById('top-meta').textContent = num(DATA.leads.length) + ' leads from ' + DATA.sources.length + ' public sources · snapshot of ' + ASOF_LABEL + ' · ' + (DATA.windowDays || 30) + '-day window';
  }
  function refreshLeads() { renderStats(); renderTable(); renderDetail(); }

  function start() {
    setMeta();
    document.getElementById('tabs').addEventListener('click', function (ev) {
      var b = ev.target.closest('.tab');
      if (b) setTab(b.dataset.tab);
    });
    var main = document.getElementById('main');

    main.addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-action]');
      if (t) {
        var a = t.dataset.action;
        if (a === 'sort') {
          if (state.sort.key === t.dataset.key) state.sort.dir = state.sort.dir === 'asc' ? 'desc' : 'asc';
          else state.sort = { key: t.dataset.key, dir: /date|score/.test(t.dataset.key) ? 'desc' : 'asc' };
          state.page = 1; renderTable(); return;
        }
        if (a === 'page') { state.page += +t.dataset.dir; renderTable(); return; }
        if (a === 'export') { exportCsv(); return; }
        if (a === 'bulk-queue') {
          var ids = selectedIds().filter(function (id) { return statusOf(byId[id]) === 'New'; });
          ids.forEach(function (id) { saved[id] = 'Queued'; });
          saveStatuses();
          state.selected = {};
          refreshLeads();
          toast(ids.length + (ids.length === 1 ? ' lead' : ' leads') + ' added to the outreach queue');
          return;
        }
        if (a === 'close-detail') { state.openId = null; renderTable(); renderDetail(); return; }
        if (a === 'draft-tab') { state.draftTab = t.dataset.tab; renderDetail(); return; }
        if (a === 'copy-draft') {
          var d = draftsFor(byId[state.openId]), k = t.dataset.tab, text = '';
          if (k === 'email') text = 'To: ' + d.email.to + '\nSubject: ' + d.email.subject + '\n\n' + d.email.body;
          if (k === 'call') text = 'Call ' + d.call.number + '\n' + d.call.points.map(function (p) { return p[0] + ': ' + p[1]; }).join('\n');
          if (k === 'postcard') text = d.postcard.head + '\n' + d.postcard.sub + '\n\n' + d.postcard.body + '\n\nMail to:\n' + d.postcard.addressee + '\n' + d.postcard.mailTo;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { toast('Draft copied'); }, function () { toast('Copy was blocked by the browser'); });
          } else { toast('Copy is not available in this browser'); }
          return;
        }
        if (a === 'cat-sort') {
          var cs = state.cat.sort;
          if (cs.key === t.dataset.key) cs.dir = cs.dir === 'asc' ? 'desc' : 'asc'; else state.cat.sort = { key: t.dataset.key, dir: 'asc' };
          state.cat.page = 1; renderCatTable(); return;
        }
        if (a === 'cat-page') { state.cat.page += +t.dataset.dir; renderCatTable(); return; }
        if (a === 'check' || a === 'check-all') return; // handled on change
      }
      if (ev.target.closest('a')) return;
      var row = ev.target.closest('tr[data-id]');
      if (row && !ev.target.closest('.col-check')) {
        state.openId = state.openId === row.dataset.id ? null : row.dataset.id;
        state.draftTab = null;
        renderTable(); renderDetail();
      }
    });

    main.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && ev.target.matches && ev.target.matches('tr[data-id]')) { state.openId = ev.target.dataset.id; state.draftTab = null; renderTable(); renderDetail(); }
    });

    main.addEventListener('change', function (ev) {
      var t = ev.target, a = t.dataset.action;
      if (a === 'check') { if (t.checked) state.selected[t.dataset.id] = true; else delete state.selected[t.dataset.id]; renderTable(); return; }
      if (a === 'check-all') {
        filteredLeads().slice((state.page - 1) * state.pageSize, state.page * state.pageSize).forEach(function (l) { if (t.checked) state.selected[l.id] = true; else delete state.selected[l.id]; });
        renderTable(); return;
      }
      var map = { 'f-window': 'windowDays', 'f-source': 'source', 'f-type': 'type', 'f-quality': 'quality', 'f-reach': 'reach', 'f-status': 'status' };
      if (map[t.id]) { state[map[t.id]] = t.value; state.page = 1; renderStats(); renderTable(); return; }
      if (t.id === 'd-status' && state.openId) {
        if (t.value === 'New') delete saved[state.openId]; else saved[state.openId] = t.value;
        saveStatuses(); renderStats(); renderTable(); return;
      }
      if (t.id === 'c-type') { state.cat.type = t.value; state.cat.page = 1; renderCatTable(); return; }
      if (t.id === 'c-brand') { state.cat.brand = t.value; state.cat.page = 1; renderCatTable(); return; }
    });

    main.addEventListener('input', function (ev) {
      var t = ev.target;
      if (t.id === 'f-q') { state.q = t.value; state.page = 1; renderStats(); renderTable(); }
      if (t.id === 'c-q') { state.cat.q = t.value; state.cat.page = 1; renderCatTable(); }
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && state.tab === 'leads' && state.openId) { state.openId = null; renderTable(); renderDetail(); }
    });

    setTab('leads');
  }

  // Runs last, once everything above is defined.
  (function initGate() {
    var unlocked = false;
    try { unlocked = sessionStorage.getItem(SESSION_KEY) === '1'; } catch (e) { /* storage blocked */ }
    if (unlocked) { unlock(); return; }
    document.getElementById('gate-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var input = document.getElementById('gate-input');
      if (sha256(input.value) === PASS_HASH) {
        try { sessionStorage.setItem(SESSION_KEY, '1'); } catch (e) { /* storage blocked */ }
        unlock();
      } else {
        document.getElementById('gate-error').hidden = false;
        input.select();
      }
    });
  })();
})();
