import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID, timingSafeEqual } from 'node:crypto';

class StoreError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function requireValue(ok, message = 'Invalid request.', status = 400) {
  if (!ok) throw new StoreError(status, message);
}
function authorize(value) {
  const secret = process.env.ADMIN_KEY;
  const preview = process.env.VERCEL_ENV === 'preview';
  requireValue(secret, preview ? 'Set ADMIN_KEY for this preview branch.' : 'Admin access is not configured.', 503);
  requireValue(secret.length >= 24, preview ? 'Replace ADMIN_KEY with a secret of at least 24 characters.' : 'Admin access is not configured.', 503);
  const input = Buffer.from(typeof value === 'string' ? value : '');
  const expected = Buffer.from(secret);
  requireValue(input.length === expected.length && timingSafeEqual(input, expected), 'Invalid admin key.', 401);
}

const key = process.env.VERCEL_ENV === 'preview' ? 'gemtide:preview:v1' : 'gemtide:store:v1';
function credentials() {
  const env = process.env;
  // Keep each provider's URL and token paired.
  if (env.UPSTASH_REDIS_REST_URL || env.UPSTASH_REDIS_REST_TOKEN) {
    return [env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN];
  }
  return [env.KV_REST_API_URL, env.KV_REST_API_TOKEN];
}
async function redis(command) {
  const [url, token] = credentials();
  requireValue(url?.startsWith('https://') && token, 'Private storage is not configured.', 503);
  const res = await fetch(url, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(command), signal: AbortSignal.timeout(5000)
  });
  if (!res.ok) throw new Error('Storage unavailable');
  const reply = await res.json();
  if (reply.error || !Object.hasOwn(reply, 'result')) throw new Error('Invalid storage response');
  return reply.result;
}

// Compare the revision and replace the snapshot in one Redis transaction.
const saveScript = `
local rev = redis.call('HGET', KEYS[1], 'revision') or 'seed'
if rev ~= ARGV[1] then return 0 end
redis.call('HSET', KEYS[1], 'revision', ARGV[2], 'data', ARGV[3])
return 1`;
const localPath = () => path.join(os.homedir(), '.gemtide', 'store.json');
function readLocal() {
  const file = localPath();
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}
function seed() {
  const { products } = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'db.json'), 'utf8'));
  return { products, orders: [], revision: 'seed' };
}
async function read(local) {
  const data = local ? readLocal() : await redis(['HGET', key, 'data']);
  if (data !== null) return JSON.parse(data);
  const initial = seed();
  if (local || process.env.VERCEL_ENV !== 'production' || !process.env.GEMTIDE_INITIAL_ORDERS) return initial;
  const orders = JSON.parse(process.env.GEMTIDE_INITIAL_ORDERS);
  if (!Array.isArray(orders) || !orders.every(validOrder)) throw new Error('Invalid initial orders');
  initial.orders = orders;
  // Only initialize an empty production store. A concurrent writer wins.
  if (await write(initial, false)) return initial;
  const current = await redis(['HGET', key, 'data']);
  if (!current) throw new Error('Initialization failed');
  return JSON.parse(current);
}
async function write(db, local) {
  const previous = db.revision;
  db.revision = randomUUID();
  const data = JSON.stringify(db);
  requireValue(Buffer.byteLength(data) < 4000000, 'Store size limit reached. Contact the merchant.', 413);
  if (local) {
    if (JSON.parse(readLocal() || '{}').revision !== previous && !(previous === 'seed' && !readLocal())) return false;
    const file = localPath();
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file + '.tmp', data, { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
    return true;
  }
  return await redis(['EVAL', saveScript, 1, key, previous, db.revision, data]) === 1;
}
const text = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 1000;
const quantity = n => Number.isSafeInteger(n) && n > 0;
function validateProducts(list) {
  requireValue(Array.isArray(list) && list.every(p => p && Number.isSafeInteger(p.id) &&
    text(p.name) && typeof p.image === 'string' && typeof p.active === 'boolean' &&
    typeof p.tag === 'string' && (!p.category || text(p.category)) &&
    Number.isSafeInteger(p.stock) && p.stock >= 0 && Number.isFinite(p.price) && p.price >= 0 &&
    Number.isFinite(p.offer) && p.offer >= 0 && p.offer <= 100) &&
    new Set(list.map(p => p.id)).size === list.length, 'Check product fields and unique IDs.');
}
function validOrder(o) {
  return o && [o.id, o.customerName, o.customerPhone, o.customerAddress, o.paymentMethod].every(text) &&
    Number.isFinite(o.grandTotal) && Array.isArray(o.items) && o.items.length > 0 &&
    o.items.every(i => i && quantity(i.quantity) && text(i.name) && Number.isFinite(i.price));
}
function place(db, body) {
  requireValue(validOrder(body), 'Check your contact details and cart.');
  const { id, customerName, customerPhone, customerAddress, paymentMethod, grandTotal } = body;
  const items = body.items.map(({ productId, quantity, name, price }) => ({ productId, quantity, name, price }));
  const order = { id, customerName, customerPhone, customerAddress, paymentMethod, grandTotal, items };
  const prior = db.orders.find(o => o.id === id);
  if (prior) {
    requireValue(Object.keys(order).every(k => JSON.stringify(order[k]) === JSON.stringify(prior[k])), 'Order reference conflict.', 409);
    return false;
  }
  let subtotal = 0;
  for (const item of items) {
    const p = db.products.find(p => p.id === item.productId);
    requireValue(p && p.active && p.stock >= item.quantity && p.name === item.name &&
      Math.round(p.price * (1 - p.offer / 100)) === item.price, 'Inventory changed. Remove outdated items and add them again.', 409);
    p.stock -= item.quantity;
    subtotal += item.price * item.quantity;
  }
  const total = subtotal + subtotal * 0.18 + (subtotal > 0 && subtotal < 699 ? 100 : 0);
  requireValue(Math.abs(total - grandTotal) < 0.005, 'Order total changed. Review your cart.', 409);
  db.orders.unshift({ ...order, date: new Date().toISOString() });
  return true;
}
export function endpoint(route, local = false) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const post = req.method === 'POST';
      requireValue(post || (req.method === 'GET' && ['db','orders','products'].includes(route)), 'Method not allowed.', 405);
      const body = req.body || {};
      if (route === 'admin/verify-key') {
        authorize(body.key);
        return res.status(200).json({ success: true });
      }
      const admin = route === 'db' || (post ? route === 'products' : route === 'orders');
      if (admin) authorize(req.headers['x-admin-key']);
      const bundled = !local && !credentials().some(Boolean);
      if (!post && route === 'products') {
        const params = new URL(req.url || '/', 'http://localhost').searchParams;
        const sync = params.has('sync');
        const since = params.get('since');
        if (sync && since && !local && !bundled) {
          const current = await redis(['HGET', key, 'revision']);
          if (current === since) return res.status(200).json({ revision: current });
        }
        const snapshot = bundled ? seed() : await read(local);
        if (sync && !local) res.setHeader('X-Catalog-Source', bundled ? 'bundled' : 'redis');
        const products = snapshot.products.filter(p => p.active !== false);
        if (!sync) return res.status(200).json(products);
        const revision = snapshot.revision;
        return res.status(200).json(since === revision ? { revision } : { revision, products });
      }
      for (let n = 0; n < 3; n++) {
        const db = await read(local);
        if (!post) return res.status(200).json(route === 'db' ? db : db[route]);
        const result = { success: true };
        if (admin) {
          requireValue(body.revision === db.revision, 'Store changed. Refresh before saving again.', 409);
          validateProducts(body.products);
          db.products = body.products;
          if (route === 'db') {
            requireValue(Array.isArray(body.orders) && body.orders.every(validOrder), 'Invalid order records.');
            db.orders = body.orders;
          }
        } else if (route === 'orders') {
          if (!place(db, body)) return res.status(200).json(result);
        } else if (route === 'products/like') {
          const p = db.products.find(p => p.id === body.productId);
          requireValue(p && typeof body.liked === 'boolean');
          result.likes = p.likes = Math.max(0, (p.likes || 0) + (body.liked ? 1 : -1));
        } else throw new StoreError(404, 'Unknown route.');
        if (await write(db, local)) return res.status(200).json(admin ? { ...result, revision: db.revision } : result);
      }
      throw new StoreError(409, 'Store busy. Please retry.');
    } catch (error) {
      const known = error instanceof StoreError;
      return res.status(known ? error.status : 503).json({ success: false,
        error: known ? error.message : 'Storage unavailable. Please retry.' });
    }
  };
}
