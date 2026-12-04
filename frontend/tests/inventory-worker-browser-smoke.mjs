// Production routes with isolated HTTP fixtures. Never changes the working database.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const output=fileURLToPath(new URL('../../tmp/inventory-worker-browser/',import.meta.url));await mkdir(output,{recursive:true});
const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});await server.listen();
const origin=server.resolvedUrls.local[0].replace(/\/$/,'');
const store={store_id:1,store_name:'QA Supermarket – Inventory Layout',address:'Isolated browser fixture',status:'active',logo_url:'/api/public/stores/1/logo?v=abc'};
const time='2032-05-11T01:00:00Z';
function paginate(rows,page,size){const last=Math.max(1,Math.ceil(rows.length/size)),current=Math.min(Number(page)||1,last);return {rows:rows.slice((current-1)*size,current*size),pagination:{current_page:current,last_page:last,per_page:size,total:rows.length,from:rows.length?(current-1)*size+1:0,to:Math.min(current*size,rows.length)}};}
let browser,activePage;
try{
  browser=await chromium.launch({channel:process.env.QA_BROWSER_CHANNEL||'msedge',headless:true});
  for(const [width,height] of [[1366,768],[390,844],[320,640]].filter(([width])=>!process.env.QA_WIDTH||width===Number(process.env.QA_WIDTH))){
    const products=Array.from({length:55},(_,index)=>({store_id:1,product_id:index+1,store_inventory_id:index+1,product_name:index===54?'QA Chicken Drumsticks Family Pack '+ 'Long name '.repeat(8):'QA Grocery Item '+String(index+1).padStart(2,'0'),sku:'SKU-'+String(index+1).padStart(3,'0'),size:'1 kg',size_amount:'1.0000',size_unit:'kg',selling_unit:'pack',category:'Category '+String(index+1).padStart(2,'0'),category_id:index+1,category_status:'active',selling_price:'42.50',hard_stock_qty:index===54?52:index===2?5:50,soft_stock_qty:2,available_stock:index===54?50:index===2?3:48,low_stock_threshold:10,is_low_stock:index===2,status:'active',stock_version:1,max_per_order:10,nearest_expiry:'2032-12-31',expiry_received_dates:['2026-11-01']}));
    Object.assign(products[53], {hard_stock_qty:0,soft_stock_qty:0,available_stock:0,low_stock_threshold:5});
    Object.assign(products[2], {low_stock_threshold:5});
    Object.assign(products[1], {hard_stock_qty:6,available_stock:4,low_stock_threshold:5});
    const batches=products.flatMap(product=>Array.from({length:product.product_id===55?26:product.hard_stock_qty===0?0:1},(_,index)=>({...product,id:product.product_id===55?5500+index:5000+product.product_id,batch_no:'B-'+String(product.product_id===55?5500+index:5000+product.product_id).padStart(6,'0'),remaining_quantity:product.product_id===55?2:product.hard_stock_qty,allocated_quantity:index===0?2:0,quantity_received:product.product_id===55?2:product.hard_stock_qty,received_date:'2026-11-01',expiry_date:'2032-12-31',stock_condition:'active',status:'active',pending_adjustment_id:null})));
    const receipts=Array.from({length:60},(_,index)=>({id:1000+index,product_name:'Historical delivery '+index,sku:'RECEIPT-'+index,quantity:3,selling_unit:'pack',size:'1 kg',received_date:'2026-11-01',expiry_date:'2032-12-31',description:'Fixture delivery '+index,status:['pending','approved','rejected'][index%3],requested_by_user_id:3,created_at:time}));
    const adjustments=Array.from({length:60},(_,index)=>({id:2000+index,product_name:'Historical count '+index,sku:'CORRECTION-'+index,batch_no:'B-'+String(7000+index).padStart(6,'0'),observed_remaining_quantity:50,requested_remaining_quantity:49,quantity_change:-1,current_remaining_quantity:50,current_allocated_quantity:2,observed_allocated_quantity:2,selling_unit:'pack',stock_condition:'active',received_date:'2026-11-01',expiry_date:'2032-12-31',reason:'Fixture recount '+index,status:['pending','approved','rejected'][index%3],requested_by_name:'Fixture Worker',created_at:time}));
    let failInventory=true;const calls=[],errors=[];
    const context=await browser.newContext({viewport:{width,height},timezoneId:'America/Los_Angeles'});await context.addCookies([{name:'XSRF-TOKEN',value:'fixture',url:origin}]);
    await context.route(/\/(?:api|sanctum)\//,async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();const body=req.postDataJSON();calls.push({path,method,body,query:url.search});
      const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
      if(method==='OPTIONS'||path==='/sanctum/csrf-cookie')return json({});
      if(path==='/api/user')return json({id:3,email_verified_at:time,role:{slug:'inventory_worker'},profile:{first_name:'Fixture',last_name:'Inventory Worker'}});
      if(path==='/api/staff/store')return json({store});
      if(path.endsWith('/logo'))return route.fulfill({status:404,body:''});
      if(path==='/api/inventory/items'){
        await new Promise(resolve=>setTimeout(resolve,200));
        if(failInventory)return json({message:'Isolated catalog failure'},503);
        assert.equal(url.searchParams.get('include_batches'),'0');return json({store,inventory:products});
      }
      if(path==='/api/staff/category-options')return json({store,categories:products.map(product=>({id:product.category_id,name:product.category,status:'active'}))});
      const productBatches=path.match(/^\/api\/inventory\/items\/(\d+)\/batches$/);
      if(productBatches){const selected=paginate(batches.filter(batch=>batch.store_inventory_id===Number(productBatches[1])),url.searchParams.get('page'),5);return json({store,store_inventory_id:Number(productBatches[1]),batches:selected.rows,pagination:selected.pagination});}
      if(path==='/api/inventory/correction-batches'){
        const search=(url.searchParams.get('search')||'').toLowerCase(),product=url.searchParams.get('product');
        const matching=batches.filter(batch=>(!product||String(batch.product_id)===product)&&[batch.product_name,batch.sku,batch.batch_no].join(' ').toLowerCase().includes(search));const selected=paginate(matching,url.searchParams.get('page'),10);
        return json({store,products:products.map(product=>({product_id:product.product_id,product_name:product.product_name,sku:product.sku})),batches:selected.rows,pagination:selected.pagination});
      }
      if(path.endsWith('/stock-receipts')&&method==='POST'){
        assert.match(body.operation_id,/^[a-f0-9-]{36}$/);assert.equal(body.quantity,3);assert.equal(body.store_id,undefined);
        assert.equal(path,'/api/inventory/items/54/stock-receipts');
        receipts.unshift({...products[53],id:9001,quantity:3,received_date:body.received_date,expiry_date:body.expiry_date,description:body.description,status:'pending',requested_by_user_id:3,created_at:time});return json({receipt:{id:9001}},201);
      }
      if(path.endsWith('/stock-adjustments')&&method==='POST'){
        assert.equal(body.inventory_batch_id,5525);assert.equal(body.requested_remaining_quantity,1);assert.equal(body.expected_stock_version,1);assert.equal(body.store_id,undefined);
        const batch=batches.find(batch=>batch.id===5525);batch.pending_adjustment_id=9002;adjustments.unshift({...batch,id:9002,inventory_batch_id:5525,observed_remaining_quantity:2,requested_remaining_quantity:1,quantity_change:-1,current_remaining_quantity:2,current_allocated_quantity:0,observed_allocated_quantity:0,reason:body.reason,requested_by_name:'Fixture Worker',status:'pending',created_at:time});return json({message:'Batch count submitted for Supervisor approval. Stock is unchanged.',adjustment:{id:9002}},201);
      }
      if(path==='/api/inventory/stock-receipts')return json({store,receipts});
      if(path==='/api/inventory/stock-adjustments')return json({store,adjustments});
      if(path==='/api/inventory/low-stock'){const selected=paginate(products.filter(product=>product.is_low_stock),url.searchParams.get('page'),20);return json({store,inventory:selected.rows.map(product=>({...product,shortfall:5})),pagination:selected.pagination});}
      if(path==='/api/staff/low-stock-notifications')return json({store,notifications:[],pagination:paginate([],1,20).pagination});
      if(path==='/api/dashboard/summary')return json({role:'inventory_worker',store,server_time:time,products_managed:55,inventory_records:55,physical_units:products.reduce((n,p)=>n+p.hard_stock_qty,0),reserved_units:110,available_units:products.reduce((n,p)=>n+p.available_stock,0),low_stock_products:1,pending_stock_approvals:[...receipts,...adjustments].filter(row=>row.status==='pending').length});
      errors.push('Unexpected API '+method+' '+path);return json({message:'Unexpected fixture API'},500);
    });
    const page=await context.newPage();activePage=page;page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(error.message));
    const shot=name=>page.screenshot({path:output+width+'-'+name+'.png'});
    const noOverflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No page-wide horizontal scrolling.');
    const expectText=text=>page.getByText(text,{exact:true}).waitFor();
    await page.goto(origin+'/inventory/stock');await page.getByRole('button',{name:'Retry',exact:true}).waitFor();failInventory=false;await page.getByRole('button',{name:'Retry',exact:true}).click();await expectText('Showing 1–10 of 55 products · Page 1 of 6');
    await page.locator('header [aria-label="Assigned store"]').getByText(store.store_name,{exact:true}).waitFor();assert.equal(await page.getByRole('textbox',{name:/Global search/}).count(),0);assert.equal(await page.getByRole('button',{name:'+ Add Stock',exact:true}).count(),0);await noOverflow();await shot('stock');
    const stockSearch=page.getByRole('searchbox',{name:'Search stock',exact:true});
    const stockFilter=page.getByLabel('Stock status',{exact:true});
    for(const [sku, status, badge] of [['SKU-054','out_of_stock','Out of stock'],['SKU-003','low_stock','Low stock'],['SKU-002','in_stock','In stock']]){
      await stockSearch.fill(sku);await stockFilter.selectOption(status);
      await page.getByRole('row').filter({hasText:sku}).getByText(badge,{exact:true}).waitFor();
      await stockFilter.selectOption(status==='low_stock'?'in_stock':'low_stock');
      await expectText('No matching store products.');
    }
    await stockFilter.selectOption('');await stockSearch.fill('SKU-0');
    for(let pageNumber=2;pageNumber<=6;pageNumber++){
      await page.getByRole('button',{name:'Next',exact:true}).click();
      await page.getByText(new RegExp('Page '+pageNumber+' of 6$')).waitFor();
    }
    const modal=page.getByRole('dialog');
    await page.getByRole('row').filter({hasText:'SKU-054'}).getByRole('button',{name:'Add stock',exact:true}).click();
    await modal.getByText('SKU-054',{exact:true}).waitFor();assert.equal(await modal.getByRole('combobox').count(),0);
    await modal.getByLabel('Quantity to Add (packs)',{exact:true}).fill('3');await modal.getByLabel(/Expiry Date/).fill('2032-12-31');await modal.getByLabel('Description',{exact:true}).fill('New fixture delivery');await modal.getByRole('button',{name:'Submit for Approval',exact:true}).click();
    await page.getByText('Stock addition submitted for approval.',{exact:false}).waitFor();
    await page.getByText(/Page 6 of 6$/).waitFor();assert.equal(await stockSearch.inputValue(),'SKU-0');
    assert.equal(products[53].hard_stock_qty,0);
    await stockSearch.fill('SKU-055');await expectText('Showing 1–1 of 1 products · Page 1 of 1');await page.getByRole('button',{name:'View batches',exact:true}).click();
    await modal.getByText('Showing 1–5 of 26 batches',{exact:true}).waitFor();assert.equal(await modal.locator('tbody tr').count(),5);await modal.getByRole('button',{name:'Next',exact:true}).click();await modal.getByText('Showing 6–10 of 26 batches',{exact:true}).waitFor();const bounds=await modal.boundingBox();assert.ok(bounds.height<=height*.9+1);await modal.getByRole('button',{name:'Request correction',exact:true}).first().click();
    await modal.getByLabel('Actual Remaining Count',{exact:true}).waitFor();await page.keyboard.press('Escape');await modal.getByText('Showing 6–10 of 26 batches',{exact:true}).waitFor();
    await page.keyboard.press('Escape');assert.equal(await stockSearch.inputValue(),'SKU-055');
    await page.getByRole('link',{name:'View stock additions',exact:true}).click();await page.getByRole('heading',{name:'Stock Requests',exact:true}).waitFor();await expectText('Showing 1–10 of 61 requests · Page 1 of 7');await page.getByRole('button',{name:'View addition request #9001',exact:true}).click();await modal.getByText('New fixture delivery',{exact:true}).waitFor();await modal.getByText('pending',{exact:true}).waitFor();await page.keyboard.press('Escape');assert.equal(products[54].hard_stock_qty,52,'Submitting an addition must not change physical stock.');
    await page.getByRole('searchbox',{name:'Search stock additions',exact:true}).fill('RECEIPT-59');await expectText('Showing 1–1 of 1 requests · Page 1 of 1');await page.getByRole('button',{name:'View addition request #1059',exact:true}).click();await page.keyboard.press('Escape');assert.equal(await page.getByRole('searchbox',{name:'Search stock additions',exact:true}).inputValue(),'RECEIPT-59');
    await page.goto(origin+'/inventory/stock-update');await page.getByText('Showing 1–10 of 79 batches · Page 1 of 8',{exact:true}).waitFor();await page.getByRole('button',{name:'Product filter',exact:true}).click();await page.getByRole('searchbox',{name:'Search product filter',exact:true}).fill('SKU-055');await page.getByRole('group',{name:'Product filter choices',exact:true}).getByRole('button',{name:/SKU-055/}).click();await page.getByText('Showing 1–10 of 26 batches · Page 1 of 3',{exact:true}).waitFor();
    const batchSearch=page.getByRole('searchbox',{name:'Search batches',exact:true});await batchSearch.fill('B-005525');await page.getByRole('button',{name:'Update Count B-005525',exact:true}).waitFor();await noOverflow();await shot('correction');await page.getByRole('button',{name:'Update Count B-005525',exact:true}).click();await modal.getByLabel('Actual Remaining Count',{exact:true}).fill('1');await modal.getByLabel('Reason for Correction',{exact:true}).fill('Fixture shelf recount');await shot('correction-dialog');assert.ok((await modal.boundingBox()).height<=height*.9+1);await modal.getByRole('button',{name:'Submit for Approval',exact:true}).click();
    await page.getByRole('link',{name:'View correction requests',exact:true}).click();await page.getByRole('button',{name:'View correction request #9002',exact:true}).click();await modal.getByText('Fixture shelf recount',{exact:true}).waitFor();await page.keyboard.press('Escape');assert.equal(products[54].hard_stock_qty,52,'Submitting a correction must not approve or alter physical stock.');await shot('requests');
    assert.equal(await page.getByRole('button',{name:/^Approve|Save product policy/}).count(),0);await page.getByRole('tab',{name:'Stock Additions',exact:true}).click();assert.equal(new URL(page.url()).searchParams.get('section'),'addition');await page.goBack();await page.getByRole('tab',{name:'Count Corrections',exact:true}).and(page.locator('[aria-selected="true"]')).waitFor();await page.reload();await page.getByRole('button',{name:'View correction request #9002',exact:true}).waitFor();
    await page.getByRole('searchbox',{name:'Search correction requests',exact:true}).fill('no matching request');await page.getByText('No matching correction requests.',{exact:true}).waitFor();await noOverflow();
    await page.goto(origin+'/inventory/low-stock');await page.getByRole('heading',{name:'Low Stock Monitoring',exact:true}).waitFor();await expectText('Showing 1–1 of 1 products · Page 1 of 1');assert.equal(await page.locator('tbody tr').count(),1);assert.equal(await page.getByRole('button',{name:/Save product policy|Report low stock/}).count(),0);
    await page.goto(origin+'/inventory/products');await page.getByRole('button',{name:'+ Add New Product',exact:true}).click();await modal.getByRole('button',{name:'Category',exact:true}).click();await modal.getByRole('searchbox',{name:'Search category',exact:true}).fill('Category 55');await modal.getByRole('button',{name:'Category 55',exact:true}).click();
    await modal.getByLabel('Product photo',{exact:false}).setInputFiles({
      name:'preview.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=','base64'),
    });
    const preview=modal.getByRole('img',{name:'Selected product photo preview'});
    await preview.waitFor();assert.match(await preview.getAttribute('src'),/^blob:/);
    await modal.getByRole('button',{name:'Clear selection',exact:true}).click();await preview.waitFor({state:'detached'});
    await page.keyboard.press('Escape');await noOverflow();
    await page.goto(origin+'/inventory/dashboard');await page.getByRole('region',{name:'Inventory tasks',exact:true}).getByText('42',{exact:true}).waitFor();await noOverflow();await shot('dashboard');
    if(width<1024){await page.getByRole('button',{name:'Open navigation menu',exact:true}).click();await page.getByRole('navigation',{name:'Inventory navigation',exact:true}).getByRole('link',{name:'Reports',exact:true}).waitFor();await page.keyboard.press('Escape');await page.getByRole('navigation',{name:'Inventory navigation',exact:true}).waitFor({state:'hidden'});assert.equal(await page.getByRole('button',{name:'Open navigation menu',exact:true}).evaluate(e=>e===document.activeElement),true);}
    assert.equal(calls.filter(call=>call.method==='POST').length,2);assert.equal(calls.some(call=>call.path.startsWith('/api/supervisor/')),false);assert.deepEqual(errors,[]);await context.close();console.log('PASS '+width+'x'+height+': zero-stock receiving from page six, stock filter boundaries, row batch actions, photo preview, request tracking and contained table scrolling.');
  }
}catch(error){if(activePage&&!activePage.isClosed())await activePage.screenshot({path:output+'failure.png',fullPage:true});throw error;}finally{await browser?.close();await server.close();}
