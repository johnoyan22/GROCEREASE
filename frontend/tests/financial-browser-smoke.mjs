// Production components with controlled HTTP fixtures; no working database writes.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
const output=fileURLToPath(new URL('../../tmp/financial-browser/',import.meta.url));await mkdir(output,{recursive:true});
const entry='/__financial-ui.js';
const server=await createServer({logLevel:'error',cacheDir:output+'vite-cache',server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
  name:'financial-fixture',resolveId(id){if(id===entry)return '\0financial-ui.js';},
  load(id){if(id==='\0financial-ui.js')return `import React,{useState}from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import'/src/index.css';import Financial from'/src/pages/admin/FinancialSetup.jsx';import Product from'/src/components/inventory/product-management/ProductDetailsModal.jsx';function Test(){const[show,setShow]=useState(true);return location.search.includes('screen=price')?(show?React.createElement(Product,{product:{store_id:1,store_inventory_id:4,product_name:'Rice',selling_price:'80.00',selling_unit:'bag',available_stock:20,soft_stock_qty:0,hard_stock_qty:20},supervisor:true,onClose:()=>setShow(false),onSaved:()=>setShow(false)}):React.createElement('p',null,'Price saved')):React.createElement(Financial);}createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,{initialEntries:[location.pathname+location.search]},React.createElement('main',{className:'p-4'},React.createElement(Test))));`;},
  configureServer(vite){vite.middlewares.use(async(req,res,next)=>{if(!req.url?.startsWith('/__financial-ui?'))return next();res.setHeader('Content-Type','text/html');res.end(await vite.transformIndexHtml('/__financial-ui','<html><head><meta name="viewport" content="width=device-width, initial-scale=1"/></head><body><div id="root"></div><script type="module" src="'+entry+'"></script></body></html>'));});},
}]});
await server.listen();const origin=server.resolvedUrls.local[0].replace(/\/$/,'');
const paged=data=>({data,current_page:1,total:data.length,last_page:1});let browser;
try{
  browser=await chromium.launch({channel:process.env.QA_BROWSER_CHANNEL||'msedge',headless:true});
  for(const width of [1440,390]){
    const context=await browser.newContext({viewport:{width,height:950},timezoneId:'America/Los_Angeles'});await context.addCookies([{name:'XSRF-TOKEN',value:'qa',url:origin}]);
    const writes=[],reads=[],errors=[];let bill=null,payment=null,rule={plan:null,effective:null},uncertain=true,accountingContext='demo',accountingMode='test';
    const agreement={amount_centavos:100000,period:'monthly',starts_on:'2026-11-01',status:'active',version:1};
    let markup={version:0,rate_bps:null},policy={version:0,fee_enabled:false,rate_bps:0,cap_centavos:null,digital_enabled:true,digital_methods:null};
    await context.route(/\/(?:api|sanctum)\//,async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname;
      const respond=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
      if(path==='/sanctum/csrf-cookie')return respond({});
      if(req.method()==='PUT'){writes.push({path,body:req.postDataJSON()});return respond({message:'Selling price saved.'});}
      if(req.method()==='POST'){
        const body=req.postDataJSON();writes.push({path,body});assert.equal(body.mode,undefined);assert.equal(body.actor_id,undefined);
        if(path.endsWith('/paid_subscription')){
          bill={id:8,amount_centavos:100000,coverage_from:body.coverage_from,coverage_until:'2026-12-28',due_on:body.due_on,status:'paid',payment_id:9,verified_at:'2026-11-29 00:00:00'};
          payment={id:9,version:2,amount_centavos:100000,paid_on:body.paid_on,method:body.method,evidence:body.evidence,verified_at:'2026-11-29 00:00:00',unallocated_centavos:99850};
          rule={plan:{id:3,version:3},effective:{rate_centavos:50},available_for_new_orders_centavos:150};
          if(uncertain){uncertain=false;return route.abort('failed');}
        }
        if(path.endsWith('/allocate_receipt')){payment.unallocated_centavos-=50;rule.available_for_new_orders_centavos+=50;}
        if(path.endsWith('/markup'))markup={version:1,rate_bps:body.rate_bps,approval_note:body.approval_note};
        if(path.endsWith('/policy'))policy={...policy,version:1,fee_enabled:body.fee_enabled,rate_bps:body.rate_bps};
        return respond({result:{id:9}});
      }
      reads.push(url.toString());
      const stores=[{store_id:1,store_name:'First Store',status:'active'},{store_id:2,store_name:'Second Store',status:'active'}];
      if(path.endsWith('/worker-incentives/options'))return respond({stores:paged(stores.filter(s=>s.store_name.toLowerCase().includes((url.searchParams.get('q')||'').toLowerCase()))),today:'2026-11-29'});
      if(path.endsWith('/financial/options'))return respond({stores,today:'2026-11-29',accounting_mode:accountingMode,accounting_context:accountingContext});
      if(path.endsWith('/batches'))return respond({store:{store_id:1},store_inventory_id:4,batches:[],pagination:{current_page:1,last_page:1,per_page:5,total:0},pricing_suggestion:{unit_cost_centavos:8000,received_date:'2026-11-29',rate_bps:2000,suggested_centavos:9600}});
      if(path.includes('/bills/'))return respond({bill,payments:paged([payment]),void:null});
      if(url.searchParams.get('section')==='settings')return respond({policy,markup,merchant_methods:['gcash','card'],gateway:{available:true,provider:'xendit',channels:['gcash','card']}});
      return respond({agreement,incentive_rule:rule,earned_unpaid_centavos:0,records:paged(path.endsWith('/1')&&bill?[bill]:[])});
    });
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/__financial-ui?fixture');
    await page.getByText('Deployment accounting mode: Test / Sandbox',{exact:true}).waitFor();
    assert.ok(reads.some(value=>value.includes('/financial/1?section=subscriptions&page=1')));
    await page.getByRole('button',{name:'Record Paid Subscription',exact:true}).click();
    await page.getByLabel('Allocate to worker incentives (\u20b1)').fill('1.50');await page.getByLabel('Initial amount per credit (\u20b1)').fill('0.50');
    await page.getByText(/Covers 3 full orders/).waitFor();await page.getByLabel('Receipt reference').fill('Fixture subscription reference');await page.getByLabel('Reason',{exact:true}).fill('Approved receipt and allocation');
    await page.getByRole('dialog').getByRole('button',{name:'Record Paid Subscription',exact:true}).click();await page.getByRole('button',{name:'Retry same request',exact:true}).waitFor();
    const savedKey=writes.at(-1).body.idempotency_key;assert.equal(await page.getByLabel('Receipt reference').isDisabled(),true);
    await page.getByRole('button',{name:'Retry same request',exact:true}).click();await page.getByRole('dialog').waitFor({state:'detached'});assert.equal(writes.at(-1).body.idempotency_key,savedKey);assert.equal(writes.at(-1).body.rate,'0.50');
    await page.getByRole('button',{name:'Payments / history',exact:true}).click();await page.getByRole('button',{name:'Allocate funds',exact:true}).click();
    await page.getByLabel('Allocate to worker incentives (\u20b1)').fill('0.50');await page.getByText(/Covers 1 full orders/).waitFor();await page.getByLabel('Reason',{exact:true}).fill('Later approved allocation');
    await page.getByRole('dialog').getByRole('button',{name:'Allocate funds',exact:true}).click();await page.getByRole('dialog').waitFor({state:'detached'});assert.equal(writes.at(-1).body.id,9);
    await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('button',{name:'Edit suggested markup',exact:true}).click();
    await page.getByLabel('Suggested markup (%)').fill('20');await page.getByLabel('Store approval / reference').fill('Store-approved markup');await page.getByLabel('Reason',{exact:true}).fill('Approved optional suggestion');
    await page.getByRole('button',{name:'Save markup',exact:true}).click();await page.getByRole('dialog').waitFor({state:'detached'});assert.equal(writes.at(-1).body.rate_bps,2000);
    await page.getByRole('button',{name:'Edit service charge and payment rules',exact:true}).click();await page.getByLabel('Rate (%)',{exact:true}).fill('3');await page.getByLabel('Reason',{exact:true}).fill('Store-approved rate, fee stays off');
    await page.getByRole('button',{name:'Save financial settings',exact:true}).click();await page.getByRole('dialog').waitFor({state:'detached'});assert.equal(writes.at(-1).body.rate_bps,300);assert.equal(writes.at(-1).body.fee_enabled,false);
    await page.screenshot({path:output+'settings-'+width+'.png',fullPage:true});
    await page.getByLabel('Find store',{exact:true}).fill('Second');await page.getByLabel('Store',{exact:true}).selectOption('2');assert.ok(reads.some(s=>s.includes('q=Second')));
    await page.goto(origin+'/__financial-ui?store=2');await page.waitForFunction(()=>document.querySelector('select[aria-label=Store]')?.value==='2');assert.ok(reads.some(s=>s.includes('/financial/2?')));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),true);
    await page.goto(origin+'/__financial-ui?screen=price');await page.getByRole('button',{name:'Use suggested price',exact:true}).click();assert.equal(await page.getByLabel('Selling price (\u20b1)',{exact:true}).inputValue(),'96.00');
    await page.getByLabel('Selling price (\u20b1)',{exact:true}).fill('95.00');await page.screenshot({path:output+'price-'+width+'.png',fullPage:true});await page.getByRole('button',{name:'Save selling price',exact:true}).click();await page.getByText('Price saved',{exact:true}).waitFor();assert.deepEqual(writes.at(-1).body,{selling_price:'95.00',expected_price:'80.00'});
    accountingContext='operational';accountingMode='actual';
    const actualRead=page.waitForResponse(response=>response.url().includes('/financial/1?mode=actual'));
    await page.goto(origin+'/__financial-ui?store=1');await actualRead;
    const mode=page.getByLabel('Accounting mode',{exact:true});assert.equal(await mode.inputValue(),'actual');
    const testRead=page.waitForResponse(response=>response.url().includes('/financial/1?mode=test'));
    await mode.selectOption('test');await testRead;
    assert.ok(reads.some(value=>value.includes('/financial/1?mode=actual')));
    assert.ok(reads.some(value=>value.includes('/financial/1?mode=test')));
    assert.deepEqual(errors,[]);console.log('PASS: paid receipt/allocation, uncertain retry, later allocation, percentage settings, store search and 96 to 95 price override at '+width+'px.');await context.close();
  }
}finally{await browser?.close();await server.close();}
