const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const local='file://'+path.resolve(__dirname,'index.html');
(async()=>{
 let browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:1280,height:900},acceptDownloads:true});
 let errors=[];page.on('pageerror',err=>errors.push(err.message));page.on('dialog',dialog=>dialog.accept());
 await page.goto(local);await page.locator('#sample').click();
 await page.locator('.mobile-nav [data-panel="findings"]').click();await page.locator('#categories [data-category="outliers"]').click();
 assert.match(await page.locator('#finding-table').innerText(),/Potential numeric outliers/);assert.match(await page.locator('#finding-table').innerText(),/lower fence/);
 assert.match(await page.locator('.review-banner').innerText(),/HUMAN SUPERVISION REQUIRED/);
 const preview=await page.locator('#apply').isDisabled();assert.equal(preview,true);
 await page.locator('.mobile-nav [data-panel="review"]').click();for(const name of ['spaces','duplicates','blank'])await page.locator('#cleanup [name="'+name+'"]').check();
 await page.locator('#preview').click();assert.match(await page.locator('#changes').innerText(),/2 row\(s\) would be removed/);
 await page.locator('#apply').click();assert.match(await page.locator('#notice').innerText(),/2 row\(s\) removed/);await page.locator('.mobile-nav [data-panel="data"]').click();assert.match(await page.locator('#table').innerText(),/Amit/);
 await page.locator('.mobile-nav [data-panel="review"]').click();let d=page.waitForEvent('download');await page.locator('#download-report').click();let download=await d;const report=fs.readFileSync(await download.path(),'utf8');assert.match(report,/HUMAN SUPERVISION REQUIRED/);assert.match(report,/Assessment by category/);assert.match(report,/Applied cleanup: 2 row/);assert.match(report,/Evidence examples/);
 d=page.waitForEvent('download');await page.locator('#download-evidence').click();download=await d;const evidence=fs.readFileSync(await download.path(),'utf8');assert.match(evidence,/HUMAN SUPERVISION REQUIRED/);assert.match(evidence,/Initial assessment/);assert.match(evidence,/Exact duplicate records/);assert.match(evidence,/Current assessment/);assert.match(evidence,/Reason/);
 d=page.waitForEvent('download');await page.locator('#download-audit').click();download=await d;const audit=fs.readFileSync(await download.path(),'utf8');assert.match(audit,/Remove duplicate row/);assert.match(audit,/Remove blank row/);assert.match(audit,/Trim outer whitespace/);
 await page.locator('#undo').click();assert.match(await page.locator('#notice').innerText(),/Previous dataset restored/);
 assert.match(await page.locator('#audit-summary').innerText(),/Undo operation/);
 // XLSX: worksheet selection is explicit; original physical row numbers and import warnings preserved.
 await page.locator('#new').click();await page.locator('#file').setInputFiles(path.join(__dirname,'test-workbook.xlsx'));await page.locator('#sheet-choice').waitFor();
 assert.match(await page.locator('#sheet-choice').innerText(),/Second/);
 await page.locator('#sheet-choice').selectOption('0');await page.locator('#open-sheet').click();await page.locator('#table').waitFor();
 assert.match(await page.locator('#table').innerText(),/\b5\s+later/);
 await page.locator('.mobile-nav [data-panel="findings"]').click();for(const k of ['xlsxGap','xlsxUncached','xlsxFormat','xlsxError','xlsxSheet']){await page.locator('#categories [data-category="'+k+'"]').click();assert.ok((await page.locator('#finding-table tbody tr').count())>=1,k);}
 await page.locator('#new').click();await page.locator('#file').setInputFiles(path.join(__dirname,'test-workbook.xlsx'));await page.locator('#sheet-choice').selectOption('1');await page.locator('#open-sheet').click();await page.locator('#table').waitFor();assert.match(await page.locator('#table').innerText(),/Code\s+Price/);
 // Mobile width and tabs, with horizontally scrollable data grid only.
 await page.setViewportSize({width:390,height:844});await page.locator('#new').click();await page.locator('#sample').click();
 const fits=()=>page.evaluate(()=>({body:document.documentElement.scrollWidth,viewport:innerWidth}));
 assert.deepEqual(await fits(),{body:390,viewport:390});
 for(const p of ['findings','review','profile','data']){await page.locator('.mobile-nav [data-panel="'+p+'"]').click();assert.equal(await page.locator('[data-work-panel="'+p+'"]').isVisible(),true,p);assert.deepEqual(await fits(),{body:390,viewport:390},p)}
 await page.locator('.mobile-nav [data-panel="findings"]').click();await page.locator('#categories [data-category="missing"]').click();assert.match(await page.locator('#finding-table').innerText(),/Missing values/);
 await page.locator('.mobile-nav [data-panel="review"]').click();assert.equal(await page.locator('#download-report').isVisible(),true);assert.equal(await page.locator('#table').isVisible(),false);
 // Malformed CSV is blocked clearly, not silently changed.
 await page.locator('#new').click();await page.locator('#file').setInputFiles({name:'malformed.csv',mimeType:'text/csv',buffer:Buffer.from('a,b\nfoo"bar,c')});await page.locator('#notice').waitFor();await page.waitForFunction(()=>document.querySelector('#notice').classList.contains('error'));assert.match(await page.locator('#notice').innerText(),/record 2, column 1/);
 assert.deepEqual(errors,[]);console.log('PASS: desktop sample, category reasons, preview/apply/undo/logs, report/evidence downloads, two-sheet XLSX selection and flagged formulas/formats/gaps/errors, mobile tabs and no page overflow, malformed CSV rejection; no browser JS errors.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
