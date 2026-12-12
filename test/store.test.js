import test from 'node:test';
import assert from 'node:assert/strict';
import { endpoint } from '../lib/store.js';
import { randomUUID } from 'node:crypto';

test('storage failures, stale edits, order retries and stock updates', async t => {
  process.env.ADMIN_KEY = randomUUID();
  process.env.UPSTASH_REDIS_REST_URL = 'https://example.invalid';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'test';
  const product = {id:1,name:'Ring',price:1000,stock:2,offer:0,active:true,tag:'',image:''};
  let data = { revision:'one', products:[product], orders:[] };
  let fail = false;
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    if (fail) throw Error('offline');
    const [op,,, ,rev,,value] = JSON.parse(options.body);
    if (op === 'HGET') return Response.json({result:JSON.stringify(data)});
    assert.equal(rev, data.revision);
    data = JSON.parse(value);
    return Response.json({result:1});
  });
  const call = (route, body, authorized=false) => endpoint(route)({
    method: body ? 'POST' : 'GET', body, headers: authorized ? {'x-admin-key':process.env.ADMIN_KEY} : {}
  }, { setHeader(){}, status(status){ return {json:out=>({status,out})}; } });
  assert.equal((await call('db')).status,401);
  assert.equal((await call('products',{products:[]})).status,401);
  const order = {id:'test',customerName:'test',customerPhone:'test',customerAddress:'test',
    paymentMethod:'test',items:[{productId:1,name:'Ring',quantity:1,price:1000}],grandTotal:1180};
  fail = true;
  assert.equal((await call('orders',order)).status,503);
  fail = false;
  assert.equal((await call('orders',order)).status,200);
  assert.equal((await call('orders',order)).status,200);
  assert.equal(data.products[0].stock,1);
  assert.equal(data.orders.length,1);
  assert.equal((await call('products',{revision:'one',products:[]},true)).status,409);
  assert.equal((await call('orders',{...order,id:'bad',grandTotal:0})).status,409);
  assert.equal((await call('products',{revision:data.revision,products:[]},true)).status,200);
  assert.deepEqual((await call('products')).out,[]);
});

test('only published products sync and unchanged revisions omit images', async t => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://example.invalid';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'test';
  const data = { revision:'two', products:[{id:1,active:true},{id:2,active:false}], orders:[{id:'private'}] };
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const field = JSON.parse(options.body)[2];
    return Response.json({result:field === 'revision' ? data.revision : JSON.stringify(data)});
  });
  const get = url => endpoint('products')({method:'GET',url}, {
    setHeader(){}, status(code){ assert.equal(code,200); return {json:x=>x}; }
  });
  assert.deepEqual(await get('/api/products'),[data.products[0]]);
  assert.deepEqual(await get('/api/products?sync=1&since=one'),{revision:'two',products:[data.products[0]]});
  assert.deepEqual(await get('/api/products?sync=1&since=two'),{revision:'two'});
});
