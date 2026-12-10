// Node transport for the lead pipeline: plain https with a DNS fallback.
// Some networks refuse to resolve *.texas.gov; when the system resolver fails
// we ask a public resolver for the address. The request still goes to the
// real host over TLS.
import https from 'node:https';
import dns from 'node:dns';

const UA = 'dld-leads-dashboard/1.0 (public-records lead tool)';
const publicDns = new dns.Resolver();
publicDns.setServers(['8.8.8.8', '1.1.1.1']);

function lookup(hostname, opts, cb) {
  if (typeof opts === 'function') { cb = opts; opts = {}; }
  dns.lookup(hostname, opts, (err, address, family) => {
    if (!err) return cb(null, address, family);
    publicDns.resolve4(hostname, (err2, addrs) => {
      if (err2 || !addrs || !addrs.length) return cb(err);
      if (opts && opts.all) return cb(null, addrs.map((a) => ({ address: a, family: 4 })));
      cb(null, addrs[0], 4);
    });
  });
}

export function nodeTransport(url, { method = 'GET', body = null, headers = {} } = {}, hops = 0) {
  return new Promise((resolve, reject) => {
    const req = https.request(new URL(url), { method, lookup, headers: { 'User-Agent': UA, Accept: 'application/json', ...headers }, timeout: 90000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 4) {
        res.resume();
        return resolve(nodeTransport(new URL(res.headers.location, url).toString(), { method, body, headers }, hops + 1));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
