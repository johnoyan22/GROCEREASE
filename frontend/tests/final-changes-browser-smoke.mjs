// Production components, controlled HTTP fixtures. No hosted payment or physical-device claims.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
const output=fileURLToPath(new URL('../../tmp/final-audit-browser/',import.meta.url));await mkdir(output,{recursive:true});
const entry='/__final-audit.js';
const source="import React,{useState}from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import'/src/index.css';import Cashiers from'/src/components/personnel/CashierRoster.jsx';import Picker from'/src/components/personnel/CashierPicker.jsx';import Roles from'/src/pages/admin/RoleManagement.jsx';import{SupervisorStoreWorkers as Workers}from'/src/components/Supervisor/SupervisorStoreWorkers.jsx';import{SupervisorProvider}from'/src/components/Supervisor/SupervisorContext.jsx';import Breakdown from'/src/components/tax/TaxBreakdown.jsx';import Reports from'/src/components/reports/ReportsWorkspace.jsx';function Fixture(){const[value,setValue]=useState('');const scene=new URLSearchParams(location.search).get('scene');return React.createElement('main',{className:'mx-auto max-w-7xl p-4'},scene==='cashiers'?React.createElement(Cashiers):scene==='picker'?React.createElement(Picker,{storeId:1,value,onChange:setValue}):scene==='roles'?React.createElement(Roles):scene==='workers'?React.createElement(SupervisorProvider,null,React.createElement(Workers)):scene==='reports'?React.createElement(Reports,{role:'supervisor',initialType:'tax_sales'}):React.createElement(Breakdown,{snapshot:{merchandise:{taxable_base_centavos:10000,vat_centavos:1200,exempt_centavos:5000,zero_rated_centavos:0,non_vat_centavos:0}}}));}createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(Fixture)));";
const server=await createServer({logLevel:'error',cacheDir:output+'vite-cache',server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{name:'final-audit',resolveId(id){if(id===entry)return '\0final-audit';},load(id){if(id==='\0final-audit')return source;},configureServer(vite){vite.middlewares.use(async(req,res,next)=>{if(!req.url?.startsWith('/__final-audit?'))return next();res.setHeader('Content-Type','text/html');res.end(await vite.transformIndexHtml('/__final-audit','<html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div><script type="module" src="'+entry+'"></script></body></html>'));});}}]});
await server.listen();const origin=server.resolvedUrls.local[0].replace(/\/$/,'');let browser;
const paged=data=>({data,total:data.length,current_page:1,last_page:1});
try{
 browser=await chromium.launch({channel:process.env.QA_BROWSER_CHANNEL||'msedge',headless:true});
 for(const width of [1440,390])for(const scene of ['cashiers','picker','roles','workers','breakdown','reports'].filter(scene=>!process.env.QA_SCENES||process.env.QA_SCENES.split(',').includes(scene))){
  const context=await browser.newContext({viewport:{width,height:950},acceptDownloads:true});await context.addCookies([{name:'XSRF-TOKEN',value:'qa',url:origin}]);
  const errors=[],writes=[],reads=[],preparers=[];let rosterStore=1;let roster=[{id:17,full_name:'Alex Cashier',code:'GE-C-FIRST',store_name:'Super Metro',store_id:1,status:'active',version:1},{id:18,full_name:'Alex Cashier',code:'GE-C-SECOND',store_name:'Super Metro',store_id:1,status:'active',version:1}];
  const roles=['shopper','inventory_worker','supervisor','admin'].map(slug=>({slug,name:slug.replaceAll('_',' '),count:1,active_count:1,capabilities:['Authenticated role-specific access']}));
  let account={id:5,email:'fixture@example.test',name:'Fixture account',role:'shopper',role_version:0,status:'active',staff_approved:false};
  let product={id:7,name:'Coke',sku:'GE-TEST',size:'350 mL',selling_price:'112.00',tax_ready:true,classification:'vatable',tax_version:3,profile_id:7};let report;
  await context.route(/\/(?:api|sanctum)\//,async route=>{
   const request=route.request(),url=new URL(request.url()),path=url.pathname;const json=(v,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});
   if(request.method()==='OPTIONS'||path.endsWith('/csrf-cookie'))return json({});
   if(path.endsWith('/csv'))return route.fulfill({contentType:'text/csv; charset=UTF-8',headers:{'Content-Disposition':'attachment; filename="GrocerEase-tax_sales-2026-11-24.csv"'},body:'\uFEFFRank,Product\r\n1,Coke\r\n'});
   if(request.method()!=='GET'){
    const body=request.postDataJSON();writes.push({path,body});assert.equal(body.mode,undefined);
    if(path==='/api/supervisor/cashiers'){roster.push({id:19,code:'GE-C-THIRD',store_name:'Super Metro',store_id:1,status:'active',version:1,...body});return json({cashier:roster.at(-1)});}
    if(path==='/api/supervisor/workers'){preparers.push({worker_id:20,status:'active',active_task_count:0,...body});return json({worker:preparers.at(-1),message:'Store worker registered.'},201);}
    if(path.startsWith('/api/admin/roles/accounts/')){account={...account,role:body.role};return json({message:'Role saved'});}
    if(path==='/api/supervisor/tax/items/7'){assert.equal(body.profile_id,7);assert.equal(body.expected_version,3);product={...product,selling_price:'112.00',tax_version:4};return json({message:'Tax classification and final retail price saved.'});}
    if(path==='/api/reports'){report={id:'a'.repeat(64),type:body.type,title:'Tax Sales Summary',generated_at:new Date().toISOString(),expires_at:new Date(Date.now()+1800000).toISOString(),generated_by:'Fixture Supervisor',role:'supervisor',store_label:'Super Metro',filters:body,metrics:[],sections:[{key:'ranked',title:'Completed purchases',columns:[{key:'name',label:'Product',format:'text',weight:1}],rows:[{name:'Coke'}],row_count:1,page:1,last_page:1}],notes:[]};return json({report},201);}
    return json({});
   }
   reads.push(url.search);
   if(path==='/api/user')return json({id:3,email:'fixture@example.test',role:{slug:'supervisor',name:'Supervisor'},profile:{first_name:'Fixture',last_name:'Supervisor'}});
   if(path==='/api/supervisor/staff')return json({store:{store_id:1,store_name:'Super Metro'},staff:[],available_staff:[]});
   if(path==='/api/supervisor/workers')return json({store:{store_id:1},workers:preparers});
   if(path==='/api/supervisor/cashiers'){const q=url.searchParams.get('q')?.toLowerCase()||'';return json({store_id:rosterStore,records:paged(roster.filter(c=>c.full_name.toLowerCase().includes(q)||c.code.toLowerCase().includes(q)))});}
   if(path==='/api/admin/roles')return json({roles,actor_id:1,records:paged(account.role===(url.searchParams.get('role')||'shopper')?[account]:[])});
   if(path==='/api/reports/stores')return json({stores:paged([{store_id:1,store_name:'Super Metro'}])});
   if(path==='/api/supervisor/tax')return json({store:{store_id:1,store_name:'Super Metro'},profile:{id:7,seller_name:'Declared VAT demo fixture',registration:'vat_registered',effective_on:'2026-11-24'},latest_profile:{id:7},today:'2026-11-24',records:paged([product])});
   if(path==='/api/reports/options')return json({types:[{id:'tax_sales',label:'Tax Sales Summary',period:true}],from:'2026-11-01',until:'2026-11-24',store:{store_id:1,store_name:'Super Metro'},stores:[]});
   return json({message:'Unknown fixture '+path},404);
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/__final-audit?scene='+scene);
  if(scene==='cashiers'){
   await page.getByText('GE-C-SECOND',{exact:true}).waitFor();await page.getByRole('button',{name:'+ Add Cashier',exact:true}).click();await page.getByLabel('Full name',{exact:true}).fill('New Cashier');assert.equal(await page.getByLabel('Reason',{exact:true}).count(),0);await page.getByRole('button',{name:'Save cashier',exact:true}).click();await page.getByText('GE-C-THIRD',{exact:true}).waitFor();assert.deepEqual(writes[0].body,{full_name:'New Cashier'});
  }else if(scene==='picker'){
   await page.getByLabel('Cashier',{exact:true}).waitFor();assert.equal(await page.getByLabel('Cashier',{exact:true}).inputValue(),'');await page.getByLabel('Cashier',{exact:true}).selectOption('18');await page.getByLabel('Find cashier',{exact:true}).fill('missing');await page.getByRole('link',{name:'Manage cashiers',exact:true}).waitFor();assert.equal(await page.getByLabel('Cashier',{exact:true}).inputValue(),'');
  }else if(scene==='roles'){
   await page.getByRole('button',{name:'Assign role',exact:true}).click();await page.getByLabel('Role',{exact:true}).selectOption('supervisor');await page.getByLabel('Choose an active store',{exact:true}).selectOption('1');await page.getByRole('checkbox').check();await page.getByLabel('Reason',{exact:true}).fill('Explicit demo staff appointment');await page.getByRole('button',{name:'Save assignment',exact:true}).click();await page.getByText('Role updated. The changed account must sign in again.',{exact:true}).waitFor();assert.equal(writes[0].body.approve_staff,true);assert.equal(writes[0].body.store_id,1);assert.equal(writes[0].body.expected_version,0);
  }else if(scene==='workers'){
   await page.getByRole('heading',{name:'Store Workers',exact:true}).waitFor();
   await page.getByRole('button',{name:'Pickers & Packers',exact:true}).click();
   await page.getByRole('button',{name:'+ Add Picker/Packer',exact:true}).click();
   const addPreparer=page.getByRole('dialog',{name:'Add Picker/Packer'});
   await addPreparer.getByLabel('Full name',{exact:true}).fill('New Store Preparer');
   assert.equal(await addPreparer.locator('input[type="password"],input[type="email"]').count(),0);
   await addPreparer.getByRole('button',{name:'Save worker record',exact:true}).click();
   await page.getByRole('link',{name:'New Store Preparer',exact:true}).waitFor();
   assert.deepEqual(writes[0],{path:'/api/supervisor/workers',body:{full_name:'New Store Preparer',work_type:'picker_packer'}});
   await page.getByRole('button',{name:'Cashiers',exact:true}).click();
   await page.getByText('GE-C-SECOND',{exact:true}).waitFor();
   assert.equal(await page.getByLabel('Full name',{exact:true}).count(),0);
   await page.getByRole('button',{name:'+ Add Cashier',exact:true}).click();
   assert.equal(await page.getByRole('button',{name:'+ Add Cashier',exact:true}).count(),1);
   await page.getByLabel('Full name',{exact:true}).fill('Embedded Cashier');
   assert.equal(await page.getByLabel('Reason',{exact:true}).count(),0);
   await page.getByRole('button',{name:'Save cashier',exact:true}).click();
   await page.getByText('GE-C-THIRD',{exact:true}).waitFor();
   assert.deepEqual(writes[1],{path:'/api/supervisor/cashiers',body:{full_name:'Embedded Cashier'}});
   await page.getByRole('button',{name:'Inventory Workers',exact:true}).click();
   await page.getByText('GE-C-THIRD',{exact:true}).waitFor({state:'detached'});
   assert.equal(await page.getByRole('button',{name:'Create Staff Account'}).count(),0);
   await page.getByRole('button',{name:'Cashiers',exact:true}).click();
   await page.getByText('GE-C-THIRD',{exact:true}).waitFor();
  }else if(scene==='breakdown'){await page.getByText(/VAT included:.*12/).waitFor();await page.getByText(/VAT-exempt sales:.*50/).waitFor();}
  else{assert.equal(await page.getByLabel('Report type').locator('option[value="top_products"]').count(),0);await page.getByRole('button',{name:'Generate Report',exact:true}).click();await page.getByRole('button',{name:'Export CSV',exact:true}).waitFor();const download=page.waitForEvent('download');await page.getByRole('button',{name:'Export CSV',exact:true}).click();assert.equal((await download).suggestedFilename(),'GrocerEase-tax_sales-2026-11-24.csv');assert.equal(await page.getByLabel('Report payment mode').count(),0);}
  assert.ok(reads.every(q=>!q.includes('mode=')));assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),true);
  await page.screenshot({path:output+scene+'-'+width+'.png',fullPage:true});if(scene==='workers'){rosterStore=2;await page.getByRole('button',{name:'+ Add Cashier',exact:true}).click();await page.getByText('Your store assignment changed. Refresh Store Workers before managing cashiers.',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Save cashier',exact:true}).count(),0);}await context.close();console.log('PASS: '+scene+' production UI at '+width+'px.');
 }
}finally{await browser?.close();await server.close();}
