import { endpoint } from './store.js';

export async function localApi(req, res, next) {
  const url = req.url.split('?')[0];
  if (!url.startsWith('/api/')) return next();
  const route = url.slice(5);
  res.setHeader('Content-Type', 'application/json');
  res.status = code => { res.statusCode = code; return res; };
  res.json = data => res.end(JSON.stringify(data));
  if (!['admin/verify-key','db','products','orders','products/like'].includes(route)) {
    return res.status(404).json({ error: 'Unknown route.' });
  }
  try {
    let data = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      data += chunk;
      if (data.length > 4500000) return res.status(413).json({ error: 'Request too large.' });
    }
    req.body = data ? JSON.parse(data) : {};
  } catch {
    return res.status(400).json({ error: 'Invalid JSON.' });
  }
  return endpoint(route, true)(req, res);
}
