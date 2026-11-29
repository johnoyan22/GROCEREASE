import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { shopperOrderState } from '../src/services/shopper-order.js';
import { createAdminStore, updateAdminStore } from '../src/services/api.js';

const originalFetch=globalThis.fetch, originalDocument=globalThis.document;
afterEach(()=>{globalThis.fetch=originalFetch;if(originalDocument)globalThis.document=originalDocument;else delete globalThis.document;});
test('progress uses saved stages, preserves unpaid COP pickup and never treats pending digital payment as ready',()=>{
  for(const [index,status] of ['waiting','preparing','ready_for_pickup','completed'].entries())assert.equal(shopperOrderState({status,payment_method:'cash_on_pickup',payment_status:index===3?'paid':'unpaid'}).step,index);
  for(const status of ['waiting','preparing','ready_for_pickup','completed'])assert.deepEqual(shopperOrderState({status,payment_method:'digital',payment_status:'unpaid'}),{label:'Payment pending',step:0,tone:'attention'});
  assert.equal(shopperOrderState({status:'ready_for_pickup',payment_method:'digital',payment_status:'paid'}).step,2);
  assert.equal(shopperOrderState({status:'canceled',payment_method:'digital',payment_status:'paid'}).step,null);
  for(const claim_status of ['no_show','unclaimed_pending_resolution'])assert.equal(shopperOrderState({status:'ready_for_pickup',claim_status}).step,null);
  assert.equal(shopperOrderState({status:'ready_for_pickup',pickup_schedule_review_required:true}).label,'Pickup schedule review');
  assert.equal(shopperOrderState({status:'unknown'}).step,null);
});
test('Admin logo uploads and removals use multipart, CSRF and method spoofing without JSON content headers',async()=>{
  globalThis.document={cookie:'XSRF-TOKEN=fixture'};const calls=[];
  globalThis.fetch=async(url,options={})=>{if(url.endsWith('/sanctum/csrf-cookie'))return new Response(null,{status:204});calls.push({url,options});return Response.json({store:{store_id:1}});};
  const file=new File(['fixture'],'logo.png',{type:'image/png'});
  await createAdminStore({store_name:'A',address:'B',logo:file,actor_id:99});
  await updateAdminStore(1,{store_name:'A',address:'B',logo:file});
  await updateAdminStore(1,{store_name:'A',address:'B',remove_logo:true});
  assert.equal(calls.length,3);
  for(const {options} of calls){assert.equal(options.method,'POST');assert.ok(options.body instanceof FormData);assert.equal(options.headers['Content-Type'],undefined);assert.equal(options.headers['X-XSRF-TOKEN'],'fixture');assert.equal(options.body.get('actor_id'),null);}
  assert.equal(calls[0].options.body.get('logo').name,'logo.png');assert.equal(calls[0].options.body.get('_method'),null);
  assert.equal(calls[1].options.body.get('_method'),'PUT');assert.equal(calls[2].options.body.get('remove_logo'),'1');assert.equal(calls[2].options.body.get('logo'),null);
});
