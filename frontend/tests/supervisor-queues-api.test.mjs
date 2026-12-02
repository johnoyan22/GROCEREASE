import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSupervisorOrders, getSupervisorOrder, getSupervisorStockAdditions, getSupervisorStockCorrections } from '../src/services/api.js';

test('Supervisor queue queries preserve filters and paging without caller-controlled store scope', async t=>{
  const signal=new AbortController().signal;
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    const query=new URL(url);assert.equal(query.pathname,'/api/supervisor/order-queue');
    assert.deepEqual(Object.fromEntries(query.searchParams),{page:'6',search:'GE-ORD-00000055',queue:'all',case_status:'all',status:'waiting'});
    assert.equal(options.signal,signal);assert.equal(options.credentials,'include');assert.equal(options.cache,'no-store');
    return Response.json({orders:[],store:{store_id:1}});
  });
  await getSupervisorOrders({page:6,search:'GE-ORD-00000055',queue:'all',status:'waiting',store_id:999,signal});
});

test('resolution details request backend eligibility and retain HTTP errors',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,'http://localhost:8000/api/supervisor/order-queue/55?resolution_only=1');
    return Response.json({message:'Order not found.'},{status:404});
  });
  await assert.rejects(getSupervisorOrder(55,{resolutionOnly:true}),error=>error.status===404);
});

test('approval list calls only its selected type using a read-only status filter',async t=>{
  const paths=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{paths.push(new URL(url).pathname);assert.equal(options.cache,'no-store');assert.deepEqual(Object.fromEntries(new URL(url).searchParams),{page:'4',search:'WATER',request_status:'approved'});return Response.json({store:{store_id:1}});});
  await getSupervisorStockAdditions({page:4,search:'WATER',status:'approved',store_id:999});
  assert.deepEqual(paths,['/api/inventory/stock-receipts']);
  await getSupervisorStockCorrections({page:4,search:'WATER',status:'approved'});
  assert.deepEqual(paths,['/api/inventory/stock-receipts','/api/inventory/stock-adjustments']);
});
