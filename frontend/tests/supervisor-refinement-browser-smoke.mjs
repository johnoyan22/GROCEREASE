// Production routes/components with isolated HTTP fixtures. No working database writes.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const output=fileURLToPath(new URL('../../tmp/supervisor-phase3-browser/',import.meta.url));
await mkdir(output,{recursive:true});
const server=await createServer({logLevel:'error',cacheDir:output+'vite-cache',server:{host:'127.0.0.1',port:0,hmr:false}});
await server.listen();const origin=server.resolvedUrls.local[0].replace(/\/$/,'');
const store={store_id:1,store_name:'Super Metro - Long Assigned Store Name',address:'Isolated QA fixture',logo_url:null};
const ref=id=>'GE-ORD-'+String(id).padStart(8,'0');
const paginate=(rows,url)=>{const last=Math.max(1,Math.ceil(rows.length/10)),page=Math.min(Number(url.searchParams.get('page'))||1,last);return {rows:rows.slice((page-1)*10,page*10),pagination:{current_page:page,last_page:last,per_page:10,total:rows.length,from:rows.length?(page-1)*10+1:0,to:Math.min(page*10,rows.length)}};};
let browser;
try {
  browser=await chromium.launch({channel:process.env.QA_BROWSER_CHANNEL||'msedge',headless:true});
  for(const width of [1366,390,320]) {
    let empty=false,role='supervisor',salesUnavailable=false,summaryFailure=false,noticeFailure=false;
    let qualifyingProducts=21, rankingUnavailable=false, logoUrl=null;
    let rankingGate=null;
    let holdSummary=false,releaseSummary;const calls=[],errors=[];
    const summaryGate=new Promise(resolve=>{releaseSummary=resolve;});
    const orders=Array.from({length:55},(_,i)=>({order_id:i+1,order_reference:ref(i+1),store_id:1,store_name:store.store_name,shopper_name:i===54?'Last Page Shopper With A Particularly Long Name':'Shopper '+(i+1),created_at:'2026-11-29T01:00:00Z',pickup_window_start_at:'2026-11-30T02:00:00Z',pickup_window_end_at:'2026-11-30T03:00:00Z',status:'waiting',payment_method:'cash_on_pickup',payment_status:'unpaid',claim_status:'awaiting_preparation',reservation_status:'active',refund_status:'not_required',pickup_schedule_review_required:false,subtotal_centavos:10000,service_fee_centavos:0,total_centavos:10000,pickup:{payment_valid:false,verified_at:null},assignments:[],history:[],preparation_roles:{active:[],verified:[]},items:[{order_item_id:1,product_name:'Water',size:'1 L',sku:'WATER-QA',selling_unit:'bottle',quantity:2,prepared_qty:0,unit_price_centavos:5000,line_total_centavos:10000}],operations:{can_reschedule:true,can_open_pickup:false,can_resell:false,can_request_refund_review:false}}));
    Object.assign(orders[0],{status:'ready_for_pickup',claim_status:'claimable',operations:{can_open_pickup:true}});
    Object.assign(orders[1],{status:'ready_for_pickup',claim_status:'claimable',payment_method:'digital'});
    Object.assign(orders[2],{status:'ready_for_pickup',claim_status:'claimable',pickup_schedule_review_required:true});
    Object.assign(orders[3],{status:'completed',claim_status:'completed',reservation_status:'fulfilled',payment_status:'paid'});
    Object.assign(orders[4],{claim_status:'unclaimed_pending_resolution',payment_method:'digital',payment_status:'paid',refund_status:'pending_decision',operations:{can_request_refund_review:true},resolution_history:[{id:1,action:'unclaimed_resolution_required',reason:'Payment held for review',created_at:'2026-11-29T02:00:00Z'}]});
    const additions=Array.from({length:55},(_,i)=>({id:i+1,product_name:i===54?'Last Page Delivery Product With A Long Name':'Water',sku:'WATER-QA',size:'1 L',selling_unit:'bottle',quantity:20,received_date:'2026-11-29',expiry_date:'2027-11-29',description:'Verified delivery '+(i+1),created_at:'2026-11-29T01:00:00Z',requested_by_user_id:3,status:'pending'}));
    const corrections=Array.from({length:55},(_,i)=>({id:i+101,product_name:'Water',sku:'WATER-QA',batch_no:'B-'+String(i+1).padStart(6,'0'),selling_unit:'bottle',observed_remaining_quantity:20,requested_remaining_quantity:i===0?1:19,current_remaining_quantity:20,current_allocated_quantity:2,observed_allocated_quantity:2,received_date:'2026-11-29',expiry_date:'2027-11-29',status:'pending',reason:'Physical count '+(i+1),is_stale:i===0,reconciliation_required:i===0,created_at:'2026-11-29T01:00:00Z'}));
    const staff=Array.from({length:55},(_,i)=>({id:i+1,first_name:i===54?'Last Page':'Inventory',last_name:'Worker '+(i+1),email:'worker'+(i+1)+'@example.test',approved:true}));
    const personnel=staff.map(r=>({worker_id:r.id,full_name:r.first_name+' '+r.last_name,work_type:'picker_packer',status:'active',active_task_count:0}));
    const active=order=>['waiting','preparing','ready_for_pickup'].includes(order.status)&&['awaiting_preparation','claimable'].includes(order.claim_status)&&order.reservation_status==='active';
    const ready=order=>active(order)&&order.status==='ready_for_pickup'&&!order.pickup_schedule_review_required&&(order.payment_method==='cash_on_pickup'||order.payment_status==='paid');
    const cases=order=>['no_show','unclaimed_pending_resolution'].includes(order.claim_status)||['pending_decision','pending','completed','declined'].includes(order.refund_status);
    const counts=()=>empty?{addition:0,correction:0,total:0}:{addition:additions.filter(r=>r.status==='pending').length,correction:corrections.filter(r=>r.status==='pending').length,total:[...additions,...corrections].filter(r=>r.status==='pending').length};
    const context=await browser.newContext({viewport:{width,height:768},hasTouch:width<768,timezoneId:'America/Los_Angeles'});context.setDefaultTimeout(20000);
    await context.addCookies([{name:'XSRF-TOKEN',value:'qa-token',url:origin}]);
    await context.route(/\/(?:api|sanctum)\//,async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();
      const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'Accept, Content-Type, X-XSRF-TOKEN','Access-Control-Allow-Methods':'GET, POST, PUT, OPTIONS'};
      const respond=(data,status=200)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(data)});
      if(method==='OPTIONS'||path==='/sanctum/csrf-cookie')return respond({});
      const body=request.postDataJSON();calls.push({path,method,query:url.search,body});
      if(path==='/api/user')return respond({id:3,email:'qa@example.test',role:{slug:role,name:'Supervisor'},profile:{first_name:'Maria',last_name:'Supervisor With A Long Account Name'}});
      if(path==='/api/staff/store')return respond({store:{...store,logo_url:logoUrl}});
      if(path==='/api/public/stores/1/logo'){
        return route.fulfill({headers,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=','base64')});
      }
      if(path==='/api/dashboard/summary'){
        if(holdSummary)await summaryGate;
        if(rankingGate)await rankingGate;
        if(summaryFailure)return respond({message:'Dashboard data could not be loaded.'},503);
        const rows=empty?[]:orders;
        const days=Array.from({length:7},(_,index)=>({date:'2026-11-'+String(23+index),completed_orders:empty?0:index===6?1:0,sales_centavos:empty?0:[0,12000,0,34500,0,0,10000][index]}));
        return respond({store,role,server_time:'2026-11-29T05:00:00Z',inventory_records:2,products_managed:1,active_orders:rows.filter(active).length,waiting_orders:rows.filter(r=>active(r)&&r.status==='waiting').length,preparing_orders:rows.filter(r=>active(r)&&r.status==='preparing').length,ready_orders:rows.filter(ready).length,schedule_reviews:rows.filter(r=>active(r)&&r.pickup_schedule_review_required).length,pending_stock_approvals:counts().total,pending_stock_additions:counts().addition,pending_stock_corrections:counts().correction,available_workers:1,busy_workers:0,recent_activity:[],recent_reports:[],recent_adjustments:[],stock_statuses:{in_stock:1,inactive:1},physical_units:20,available_units:20,low_stock_products:0,
          sales:salesUnavailable?{available:false,completed_today:null,sales_today_centavos:null,days:null}:{available:true,completed_today:empty?0:1,sales_today_centavos:empty?0:10000,days},
          top_products:rankingUnavailable?{available:false,rows:null}:{available:true,rows:Array.from({length:empty?0:Math.min(qualifyingProducts,20)},(_,i)=>({
            rank:i+1,product:i===0?'LongProductNameWithNoSpacesThatMustWrapWithoutHidingQuantity':'Product '+(i+1),
            size:i===0?'500 g':'1 kg',unit:'bag',quantity:20-i,
          }))},
          low_stock_preview:empty?[]:[{store_inventory_id:1,product_name:'Out of stock rice',physical_quantity:0,reorder_level:10,selling_unit:'bag'},{store_inventory_id:2,product_name:'Milk at reorder level',physical_quantity:5,reorder_level:5,selling_unit:'bottle'},{store_inventory_id:3,product_name:'Low stock water with a longer product name',physical_quantity:6,reorder_level:10,selling_unit:'bottle'}]});
      }
      if(path==='/api/staff/low-stock-notifications'){
        assert.equal(method,'GET','Dashboard preview must not mark notifications read.');
        if(noticeFailure)return respond({message:'Notification source unavailable.'},503);
        const notifications=empty?[]:[4,3,2,1].map(id=>({id,read_at:id===3?'2026-11-29T04:30:00Z':null,delivered_at:`2026-11-29T0${id}:00:00Z`,episode:{product_name:'Alert product '+id,observed_physical_qty:id,reorder_level:10}}));
        return respond({store,notifications,unread_count:empty?0:3,pagination:{current_page:1,last_page:1,total:notifications.length}});
      }
      if(path==='/api/reports/options')return respond({types:[{id:'current_stock',label:'Current Stock Summary',period:false},{id:'daily_sales',label:'Sales',period:true}],from:'2026-11-01',until:'2026-11-29',store,accounting_context:'demo',accounting_mode:'test'});
      if(path==='/api/supervisor/order-queue'){
        const queue=url.searchParams.get('queue'),search=(url.searchParams.get('search')||'').toLowerCase();let rows=empty?[]:orders;
        if(queue==='resolutions')rows=rows.filter(cases);else if(queue!=='all')rows=rows.filter(active);
        if(queue==='ready')rows=rows.filter(ready);if(queue==='waiting')rows=rows.filter(r=>r.status==='waiting');if(queue==='preparing')rows=rows.filter(r=>r.status==='preparing');if(queue==='schedule_reviews')rows=rows.filter(r=>r.pickup_schedule_review_required);
        rows=rows.filter(r=>[r.order_reference,r.shopper_name].join(' ').toLowerCase().includes(search));
        const result=paginate(rows,url);return respond({store,orders:result.rows,pagination:result.pagination});
      }
      if(/^\/api\/supervisor\/order-queue\/\d+$/.test(path)){const order=orders.find(r=>r.order_id===Number(path.split('/').at(-1)));return respond({store,order});}
      if(path==='/api/supervisor/order-reference'){const order=orders.find(r=>r.order_reference===url.searchParams.get('reference'));return order?respond({order}):respond({message:'Order not found.'},404);}
      if(['/api/inventory/stock-receipts','/api/inventory/stock-adjustments'].includes(path)){
        const addition=path.endsWith('stock-receipts'),status=url.searchParams.get('request_status'),search=(url.searchParams.get('search')||'').toLowerCase();
        const rows=(empty?[]:addition?additions:corrections).filter(r=>(!status||r.status===status)&&[r.id,r.product_name,r.sku,r.batch_no,r.description,r.reason].join(' ').toLowerCase().includes(search));const result=paginate(rows,url);
        return respond({store,[addition?'receipts':'adjustments']:result.rows,pagination:result.pagination,pending_counts:counts()});
      }
      if(path==='/api/supervisor/stock-receipts/1/decision'){
        assert.equal(body.decision,'approved');await new Promise(resolve=>setTimeout(resolve,200));assert.equal(additions[0].status,'pending');additions[0].status='approved';return respond({message:'Stock addition approved.'});
      }
      if(path==='/api/supervisor/workers')return respond({store,workers:personnel});
      if(path==='/api/supervisor/staff')return respond({store,staff,available_staff:staff.map(r=>({...r,id:r.id+100}))});
      if(path==='/api/supervisor/transactions')return respond({store,transactions:staff.map(r=>({transaction_id:r.id,order_id:r.id,shopper_name:r.first_name+' '+r.last_name,payment_method:'cash_on_pickup',payment_status:'paid',status:'completed',confirmed_at:'2026-11-29T02:00:00Z',handed_over_at:'2026-11-29T02:01:00Z',refund_status:'not_required',subtotal_centavos:10000,service_fee_centavos:0,amount_centavos:10000}))});
      if(path==='/api/supervisor/worker-options')return respond({store,records:{data:[],current_page:1,last_page:1,total:0}});
      if(path==='/api/supervisor/cashiers')return respond({store_id:1,records:{data:[{id:17,full_name:'QA Cashier',code:'GE-C-17'}],total:1,current_page:1,last_page:1}});
      if(path==='/api/supervisor/pickup/resolve'){
        const order=orders.find(r=>r.order_reference===body.reference);assert.equal(body.method,'pin');assert.equal(body.credential,'00123456');
        if(!order||!ready(order)||order.status==='completed')return respond({message:'This order is not eligible for pickup.'},409);
        return respond({order,credential_expires_at:new Date(Date.now()+3600000).toISOString()});
      }
      if(path==='/api/supervisor/orders/1/cash-payment'){assert.deepEqual(body,{store_cashier_id:17,evidence_reference:'QA cash evidence',cash_collected:true});orders[0].payment_status='paid';orders[0].pickup.payment_valid=true;return respond({order:orders[0]});}
      if(path==='/api/supervisor/orders/1/claim'){assert.equal(body.identity_checked,true);assert.equal(body.physically_handed_over,true);assert.equal(body.payment_status,undefined);orders[0].status='completed';orders[0].claim_status='completed';orders[0].reservation_status='fulfilled';orders[0].operations.can_open_pickup=false;return respond({order:orders[0],message:'Pickup claimed.'});}
      if(path==='/api/supervisor/orders/1/receipt')return respond({receipt:{order:{...orders[0],payment_confirmed:true},receipt_number:'GE-1-1',amount_paid_centavos:10000,claimant_name:'Shopper 1',handed_over_at:'2026-11-30T02:10:00Z'}});
      if(path==='/api/inventory/items')return respond({store,inventory:[{store_inventory_id:1,store_id:1,product_name:'Active product',sku:'ACTIVE',category:'Grocery',selling_price:20,status:'active'},{store_inventory_id:2,store_id:1,product_name:'Inactive product',sku:'INACTIVE',category:'Grocery',selling_price:20,status:'inactive'}]});
      errors.push('Unexpected '+method+' '+path);return respond({message:'Unexpected fixture request'},500);
    });
    console.log('START '+width+'px');const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
    const goto=path=>page.goto(origin+path),screenshot=name=>page.screenshot({path:output+width+'-'+name+'.png'});
    const noOverflow=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    holdSummary=true;await goto('/supervisor/dashboard');await page.getByText('Loading dashboard data...', {exact:true}).waitFor().catch(async error=>{
      await writeFile(output+width+'-dashboard-failure.json',JSON.stringify({body:await page.locator('body').innerText(),calls,errors},null,2));await screenshot('dashboard-failure');throw error;
    });
    assert.equal(await page.getByRole('region',{name:'Store overview',exact:true}).count(),0);holdSummary=false;releaseSummary();
    await page.getByRole('region',{name:'Store overview',exact:true}).waitFor();
    const overview=page.getByRole('region',{name:'Store overview',exact:true});
    assert.equal(await overview.getByRole('heading').count(),4);
    await overview.getByRole('link',{name:/Active orders, /}).waitFor();
    await overview.getByText('50 waiting · 0 preparing',{exact:true}).waitFor();
    await page.getByRole('article',{name:'Completed today',exact:true}).getByText('1',{exact:true}).waitFor();
    await page.getByRole('article',{name:'Sales today',exact:true}).getByText('₱100.00',{exact:true}).waitFor();
    const chart=page.getByRole('figure',{name:'Daily merchandise sales in PHP'});
    assert.equal(await chart.getByRole('listitem').count(),7);
    assert.deepEqual(await chart.locator('time').evaluateAll(elements=>elements.map(e=>e.dateTime)),Array.from({length:7},(_,i)=>'2026-11-'+(23+i)));
    await chart.getByText('Today so far · ₱100.00',{exact:true}).waitFor();
    const zeroDay=chart.getByRole('button',{name:'Nov 23: ₱0.00',exact:true});
    assert.equal(await zeroDay.locator('[aria-hidden="true"]').count(),0);
    await zeroDay.focus();await chart.getByText('Nov 23 · ₱0.00',{exact:true}).waitFor();
    if (width < 768) {
      await chart.getByRole('button',{name:'Nov 26: ₱345.00',exact:true}).tap();
      await chart.getByText('Nov 26 · ₱345.00',{exact:true}).waitFor();
    } else {
      await chart.getByRole('button',{name:'Nov 24: ₱120.00',exact:true}).hover();
      await chart.getByText('Nov 24 · ₱120.00',{exact:true}).waitFor();
    }
    await noOverflow();
    const low=page.getByRole('region',{name:'Low stock',exact:true});
    assert.equal(await low.getByRole('listitem').count(),3);
    assert.match(await low.getByRole('listitem').first().innerText(),/Out of stock rice/);
    assert.match(await low.getByRole('listitem').nth(1).innerText(),/Physical: 5 bottles · Reorder level: 5 bottles/);
    const notifications=page.getByRole('region',{name:'Recent stock alerts',exact:true});
    await notifications.getByText('Alert product 4: low stock',{exact:true}).waitFor();
    assert.deepEqual(await notifications.getByRole('listitem').locator('p.font-semibold').allTextContents(),['Alert product 4: low stock','Alert product 3: low stock','Alert product 2: low stock']);
    assert.equal(await notifications.getByText('Unread',{exact:true}).count(),2);
    assert.match(await notifications.locator('time').first().innerText(),/12:00/); // Manila, despite the browser's Los Angeles timezone.
    assert.equal(await page.getByRole('heading',{name:/Schedule reviews|Pending stock additions|Pending count corrections|Store operations/}).count(),0);
    assert.equal(await page.getByRole('link',{name:'View monitoring',exact:true}).getAttribute('href'),'/supervisor/low-stock');
    assert.equal(await page.getByRole('link',{name:'View all',exact:true}).getAttribute('href'),'/supervisor/notifications');
    assert.equal(await page.getByRole('table').count(),0);assert.equal(await page.locator('input[type="search"]').count(),0);
    assert.equal(await page.getByRole('link',{name:'Notifications',exact:true}).count(),1);assert.equal(await page.getByRole('link',{name:/Open profile, Maria/}).count(),1);
    assert.equal(await page.locator('header button:disabled').count(),0);await noOverflow();
    const ranking=page.getByRole('region',{name:'Top products',exact:true});
    const salesPanel=page.getByRole('region',{name:'Sales over the last 7 days',exact:true});
    const [salesBox,rankingBox,lowBox,alertBox]=await Promise.all([salesPanel,ranking,low,notifications].map(panel=>panel.boundingBox()));
    if(width===1366){
      assert.equal(await page.locator('aside').isVisible(),true);
      assert.ok(rankingBox.x>=salesBox.x+salesBox.width && Math.abs(rankingBox.y-salesBox.y)<2);
      assert.ok(salesBox.width/rankingBox.width>1.8 && salesBox.width/rankingBox.width<2.2);
    }else{
      assert.ok(rankingBox.y>=salesBox.y+salesBox.height);
      assert.ok(alertBox.y>=lowBox.y+lowBox.height);
    }
    assert.ok(lowBox.y>=rankingBox.y+rankingBox.height);
    await ranking.getByText('Last 7 days',{exact:true}).waitFor();
    await ranking.getByText(/500 g$/).waitFor();
    await ranking.getByText('20 bags',{exact:true}).waitFor();
    // Reset the chart's keyboard-focus scroll before capturing the existing sticky header.
    await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0);});
    await page.screenshot({path:output+width+'-dashboard.png',fullPage:true});

    for(const count of [21,7,6,2,0]){
      qualifyingProducts=count;
      if(count!==21){
        await page.getByRole('button',{name:'Refresh dashboard',exact:true}).click();
        await ranking.waitFor();
      }
      assert.equal(await ranking.getByRole('listitem').count(),Math.min(count,6));
      const expand=ranking.getByRole('button',{name:/^View all \d+$/});
      if(count<=6){
        assert.equal(await expand.count(),0);
        if(count===0)await ranking.getByText('No completed sales in the last 7 days.',{exact:true}).waitFor();
        if(count===2){
          const [card, lastRow] = await Promise.all([ranking.boundingBox(), ranking.getByRole('listitem').last().boundingBox()]);
          assert.ok(card.y + card.height - lastRow.y - lastRow.height < 26, 'Short rankings should not stretch to chart height');
        }
        continue;
      }
      const visibleCount=Math.min(count,20);
      assert.equal(await expand.innerText(),'View all '+visibleCount);
      await expand.focus();
      await page.keyboard.press('Enter');
      const dialog=page.getByRole('dialog',{name:'Top products',exact:true});
      await dialog.waitFor();
      assert.deepEqual(await dialog.getByRole('columnheader').allTextContents(),['Rank','Product','Quantity sold']);
      assert.deepEqual(await dialog.locator('tbody tr td:first-child').allTextContents(),Array.from({length:visibleCount},(_,i)=>String(i+1)));
      await dialog.getByRole('row',{name:new RegExp('Product '+visibleCount+'\\b')}).waitFor({state:'attached'});
      if(count===21){
        assert.equal(await dialog.getByRole('row',{name:/Product 21\b/}).count(),0);
        const scroll=dialog.locator('.overflow-y-auto');
        assert.equal(await scroll.evaluate(el=>el.scrollHeight>el.clientHeight),true);
        await dialog.getByRole('row').last().scrollIntoViewIfNeeded();
        await page.screenshot({path:output+width+'-top-products-dialog.png'});
      }
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      assert.equal(await expand.evaluate(el=>el===document.activeElement),true);
      await noOverflow();
    }
    qualifyingProducts=7;
    rankingUnavailable=true;
    await page.getByRole('button',{name:'Refresh dashboard',exact:true}).click();
    const retry=ranking.getByRole('button',{name:'Retry top products',exact:true});
    await retry.waitFor();
    assert.equal(await ranking.getByText('No completed sales in the last 7 days.',{exact:true}).count(),0);
    assert.equal(await overview.getByRole('link',{name:/Active orders, /}).isVisible(),true);
    let releaseRanking;
    rankingGate=new Promise(resolve=>{releaseRanking=resolve;});
    await retry.click();
    await ranking.getByText('Loading top products...',{exact:true}).waitFor();
    assert.equal(await overview.getByRole('link',{name:/Ready for pickup, /}).isVisible(),true);
    assert.equal(await salesPanel.getByRole('figure').isVisible(),true);
    rankingUnavailable=false;releaseRanking();rankingGate=null;
    await ranking.getByRole('button',{name:'View all 7',exact:true}).waitFor();

    const assertStaffLogoLifecycle=async()=>{
      const assigned=page.locator('header [aria-label="Assigned store"]');
      const logo=assigned.getByRole('img',{name:store.store_name+' logo'});
      await assigned.getByText(store.store_name,{exact:true}).waitFor();
      logoUrl='/api/public/stores/1/logo?v=aaaa';
      await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
      await logo.waitFor();
      await page.waitForFunction(name=>document.querySelector('header img[alt="'+name+'"]')?.naturalWidth>0,store.store_name+' logo');
      assert.match(await logo.getAttribute('src'),/v=aaaa$/);
      logoUrl='/api/public/stores/1/logo?v=bbbb';
      await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await page.locator('header img[src$="v=bbbb"]').waitFor();
      logoUrl=null;
      await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
      await logo.waitFor({state:'hidden'});
      await assigned.getByText(store.store_name,{exact:true}).waitFor();
    };
    await assertStaffLogoLifecycle();
    await page.getByRole('link',{name:'View sales report',exact:true}).click();await page.getByLabel('Report type').waitFor();assert.equal(await page.getByLabel('Report type').inputValue(),'daily_sales');
    assert.equal(await page.getByLabel('Report type').locator('option[value="top_products"]').count(),0);
    await goto('/supervisor/stock-approvals?section=addition&status=pending');await page.getByRole('button',{name:'Review addition #1',exact:true}).click();
    await page.getByRole('button',{name:/Approve addition of 20/}).evaluate(element=>{element.click();element.click();});
    await page.getByText('Stock addition approved.',{exact:true}).waitFor();assert.equal(calls.filter(c=>c.path.endsWith('/stock-receipts/1/decision')).length,1);
    await page.getByLabel('Pending approval total').filter({hasText:'109 pending approvals'}).waitFor();
    assert.equal(calls.filter(c=>c.path==='/api/inventory/stock-adjustments').length,0);
    await page.getByRole('tab',{name:'Count Corrections',exact:true}).click();await page.getByText('Stale count',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Review correction #101',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Approve count 1',exact:true}).isDisabled(),true);await page.keyboard.press('Escape');
    await page.getByLabel('Search stock approvals').fill('B-000055');await page.getByText(/of 1 requests/).waitFor();await page.getByText('B-000055',{exact:true}).waitFor();
    await page.getByLabel('Search stock approvals').fill('');await page.getByText(/of 55 requests/).waitFor();await screenshot('stock-approvals');
    await goto('/supervisor/stock-approvals?section=correction&status=pending');await page.getByText(/of 55 requests/).waitFor();assert.equal(new URL(page.url()).searchParams.get('section'),'correction');assert.equal(new URL(page.url()).searchParams.get('status'),'pending');
    await goto('/supervisor/dashboard');
    await page.getByRole('link',{name:'Ready for pickup, 1',exact:true}).click();await page.getByText(/of 1 orders/).waitFor();
    await page.getByRole('button',{name:'Confirm pickup for '+ref(1),exact:true}).click();await page.getByRole('button',{name:'Use PIN instead'}).click();await page.getByLabel('8-digit pickup PIN').fill('00123456');await page.getByRole('button',{name:'Validate PIN'}).click();
    await page.getByLabel('Cashier',{exact:true}).selectOption('17');assert.equal(await page.getByRole('button',{name:'Confirm & Mark Claimed'}).isDisabled(),true);
    await page.getByLabel('Receipt / cashier confirmation reference').fill('QA cash evidence');await page.getByRole('checkbox',{name:/cashier collected/}).check();await page.getByRole('button',{name:'Save cash payment'}).click();await page.getByText(/Payment confirmed/).waitFor();
    await page.getByRole('checkbox',{name:/checked the actual claimant/}).check();await page.getByRole('checkbox',{name:/physically handed/}).check();await page.getByRole('button',{name:'Confirm & Mark Claimed'}).evaluate(element=>{element.click();element.click();});
    await page.getByRole('heading',{name:'GrocerEase Pickup Receipt'}).waitFor();assert.equal(calls.filter(c=>c.path.endsWith('/orders/1/claim')).length,1);await page.keyboard.press('Escape');
    await goto('/supervisor/orders?queue=all&page=6');await page.getByText(/Page 6 of 6/).waitFor();assert.equal(await page.locator('tbody tr').count(),5);await page.getByRole('button',{name:'View details for '+ref(55),exact:true}).click();await page.getByRole('dialog').getByText(/Last Page Shopper/).waitFor();await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});assert.equal(new URL(page.url()).searchParams.get('page'),'6');
    await page.getByLabel('Search orders').fill('Last Page Shopper');await page.getByText(/of 1 orders/).waitFor().catch(async error=>{await writeFile(output+'failure.json',JSON.stringify({url:page.url(),body:await page.locator('body').innerText(),calls:calls.slice(-12),errors},null,2));throw error;});assert.equal(await page.locator('tbody tr').count(),1);await page.getByRole('button',{name:'View details for '+ref(55),exact:true}).click();await page.getByRole('dialog').getByText(/Last Page Shopper/).waitFor();await page.keyboard.press('Escape');assert.equal(await page.getByLabel('Search orders').inputValue(),'Last Page Shopper');
    await page.getByLabel('Search orders').fill('');await page.getByText(/of 55 orders/).waitFor();await screenshot('orders');
    await page.getByRole('button',{name:'View details for '+ref(2),exact:true}).click();await page.getByText('Await verified digital payment before preparation.').waitFor();assert.equal(await page.getByRole('dialog').getByRole('button',{name:/Confirm pickup/}).count(),0);await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'View details for '+ref(4),exact:true}).click();await page.getByText('Already claimed. Pickup cannot be repeated.').waitFor();assert.equal(await page.getByRole('dialog').getByRole('button',{name:/Confirm pickup/}).count(),0);await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Scan QR / pickup PIN'}).click();await page.getByRole('button',{name:'Use PIN instead'}).click();await page.getByLabel('Exact GrocerEase order reference').fill(ref(3));await page.getByLabel('8-digit pickup PIN').fill('00123456');await page.getByRole('button',{name:'Validate PIN'}).click();await page.getByText('This order is not eligible for pickup.').waitFor();assert.equal(await page.getByRole('button',{name:'Confirm & Mark Claimed'}).count(),0);await page.keyboard.press('Escape');
    await goto('/supervisor/return-refund');await page.getByText(/of 1 cases/).waitFor();assert.equal(await page.locator('tbody tr').count(),1);assert.equal(await page.locator('tbody').getByText(ref(55),{exact:true}).count(),0);await page.getByRole('button',{name:'View details for '+ref(5),exact:true}).click();await page.getByRole('heading',{name:'Resolution history'}).waitFor();await page.getByText('Payment held for review',{exact:true}).waitFor();await page.keyboard.press('Escape');
    await goto('/staff/orders?queue=all&search=Last%20Page');await page.getByText(/of 1 orders/).waitFor();assert.equal(await page.locator('aside a[href="/staff/orders"]').getAttribute('href'),'/staff/orders');
    if(width<1024){await page.getByRole('button',{name:'Open navigation',exact:true}).click();const drawer=page.getByRole('dialog',{name:'Supervisor navigation'});await drawer.waitFor();await page.keyboard.press('Shift+Tab');assert.equal(await drawer.evaluate(e=>e.contains(document.activeElement)),true);await page.keyboard.press('Tab');assert.equal(await drawer.evaluate(e=>e.contains(document.activeElement)),true);await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});assert.equal(await page.getByRole('button',{name:'Open navigation',exact:true}).evaluate(e=>e===document.activeElement),true);}
    await goto('/supervisor/workers');await page.getByRole('navigation',{name:'assigned workers pages'}).waitFor();assert.equal(await page.locator('tbody tr').count(),20);
    await page.getByLabel('Search Inventory Workers').fill('Last Page');await page.getByText(/of 1 assigned workers/).waitFor();assert.equal(await page.locator('tbody tr').count(),2);
    await page.getByRole('button',{name:'Pickers & Packers',exact:true}).click();await page.getByRole('navigation',{name:'workers pages'}).getByRole('button',{name:'Next'}).click();await page.getByText(/Page 2 of 6/).waitFor();await page.getByLabel('Search picking and packing workers').fill('Last Page');await page.getByText(/of 1 workers/).waitFor();await page.getByRole('button',{name:'Edit',exact:true}).click();await page.getByRole('dialog',{name:'Edit Worker'}).waitFor();await page.keyboard.press('Escape');assert.equal(await page.getByLabel('Search picking and packing workers').inputValue(),'Last Page');await page.getByRole('button',{name:'+ Add Picker/Packer',exact:true}).click();await page.getByRole('dialog',{name:'Add Picker/Packer'}).waitFor();assert.equal(await page.getByRole('dialog').locator('input[type="password"],input[type="email"]').count(),0);await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Cashiers',exact:true}).click();await page.getByRole('heading',{name:'Cashiers',exact:true}).waitFor();await page.getByRole('button',{name:'+ Add Cashier',exact:true}).waitFor();await noOverflow();
    await goto('/supervisor/digital-payments');await page.getByText(/of 55 transactions/).waitFor();assert.equal(await page.locator('tbody tr').count(),10);await page.getByLabel('Search transactions').fill('Last Page');await page.getByText(/of 1 transactions/).waitFor();assert.equal(await page.locator('tbody tr').count(),1);await noOverflow();
    salesUnavailable=true;await goto('/supervisor/dashboard');await page.getByText('Sales are unavailable. Refresh the dashboard to try again.',{exact:true}).waitFor();
    assert.equal(await page.getByRole('article',{name:'Sales today',exact:true}).getByText('Unavailable',{exact:true}).count(),1);
    assert.equal(await page.getByRole('article',{name:'Completed today',exact:true}).getByText('Unavailable',{exact:true}).count(),1);
    await page.getByRole('link',{name:/Active orders, /}).click();await page.getByLabel('Order queue').waitFor();assert.equal(await page.getByLabel('Order queue').inputValue(),'active');
    salesUnavailable=false;noticeFailure=true;await goto('/supervisor/dashboard');await page.getByRole('button',{name:'Retry notifications',exact:true}).waitFor();await page.getByRole('article',{name:'Sales today',exact:true}).getByText('₱100.00',{exact:true}).waitFor();
    noticeFailure=false;await page.getByRole('button',{name:'Retry notifications',exact:true}).click();await page.getByText('Alert product 4: low stock',{exact:true}).waitFor();
    summaryFailure=true;await page.getByRole('button',{name:'Refresh dashboard',exact:true}).click();await page.getByText('Dashboard data could not be loaded.',{exact:true}).waitFor();
    summaryFailure=false;await page.getByRole('button',{name:'Refresh dashboard',exact:true}).click();await page.getByRole('article',{name:'Sales today',exact:true}).getByText('₱100.00',{exact:true}).waitFor();
    await noOverflow();empty=true;await goto('/supervisor/dashboard');await page.getByText('Your store has no active orders.').waitFor();
    await page.getByRole('article',{name:'Sales today',exact:true}).getByText('₱0.00',{exact:true}).waitFor();await page.getByRole('article',{name:'Completed today',exact:true}).getByText('0',{exact:true}).waitFor();
    await page.getByText('No recent stock alerts.',{exact:true}).waitFor();await page.getByText('No active products are at or below their reorder level.',{exact:true}).waitFor();
    assert.equal(await page.getByRole('figure',{name:'Daily merchandise sales in PHP'}).getByRole('listitem').count(),7);
    await page.getByRole('link',{name:'Active orders, 0',exact:true}).click();await page.getByText('No matching orders.').waitFor();await noOverflow();
    empty=false;
    const cancelled=orders[1];
    Object.assign(cancelled,{status:'canceled',claim_status:'canceled',reservation_status:'released',operations:{},history:[
      {id:2,previous_status:'waiting',new_status:'canceled',created_at:'2026-11-29T02:00:00Z',changed_by_user_id:7,note:'Cancelled by shopper'},
    ]});
    await goto('/supervisor/orders?queue=active');
    await page.getByRole('table').getByText(ref(3),{exact:true}).waitFor();
    assert.equal(await page.getByRole('table').getByText(ref(2),{exact:true}).count(),0);
    const readyBadge=page.getByRole('row').filter({hasText:ref(3)}).getByText('Ready for pickup',{exact:true});
    assert.match(await readyBadge.getAttribute('class'),/bg-blue-100 text-blue-900/);
    await page.getByLabel('Order queue').selectOption('all');
    const cancelledRow=page.getByRole('row').filter({hasText:ref(2)});
    await cancelledRow.getByText('Cancelled',{exact:true}).waitFor();
    assert.match(await cancelledRow.getByText('Cancelled',{exact:true}).getAttribute('class'),/bg-red-100 text-red-900/);
    await cancelledRow.getByText('Unpaid',{exact:true}).waitFor();
    await cancelledRow.getByRole('button',{name:/View details/}).click();
    const cancelledDetail=page.getByRole('dialog',{name:'Order #2'});
    await cancelledDetail.getByText('Cancelled',{exact:true}).waitFor();
    await cancelledDetail.getByText('Order status history',{exact:true}).click();
    await cancelledDetail.getByText(/Waiting.*Cancelled/).waitFor();
    await page.keyboard.press('Escape');
    role='inventory_worker';await goto('/inventory/dashboard');await page.getByRole('region',{name:'Inventory tasks'}).waitFor();await assertStaffLogoLifecycle();const productsLink=page.getByRole('link',{name:'View products',exact:true});assert.match(await productsLink.locator('..').innerText(),/\b2\b/);await productsLink.click();await page.getByText('Inactive product',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);await context.close();console.log('PASS '+width+'px: sales, rankings and keyboard dialog, stock/alerts, assigned-logo refresh in both staff headers, loading and retry, queues, approvals, pickup, navigation and no overflow.');
  }
  await writeFile(output+'results.json',JSON.stringify({viewports:[1366,390,320],fixturesOnly:true,workingDatabaseWrites:0,passed:true},null,2));
} finally {await browser?.close();await server.close();}
