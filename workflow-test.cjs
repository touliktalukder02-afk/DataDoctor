// DOM harness exercises the actual UI state transitions and download payloads.
// It does not model real CSS geometry, browser input behavior, or rendering.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync(__dirname+'/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1],downloads=[],urls=new Map(),elements=new Map();
function elem(id=''){return {id,innerHTML:'',textContent:'',dataset:{},hidden:false,checked:false,disabled:false,files:[],classList:{add(){},remove(){}},elements:{spaces:{checked:false},duplicates:{checked:false},blank:{checked:false}},append(){},remove(){},setAttribute(k,v){this[k]=v},querySelector:s=>get(s),querySelectorAll:()=>[],click(){if(this.download)downloads.push({name:this.download,blob:urls.get(this.href)});if(this.onclick)this.onclick()}}}
function get(s){if(!elements.has(s))elements.set(s,elem(s));return elements.get(s)}
const buttons=['data','findings','review','profile'].map(panel=>Object.assign(elem(panel),{dataset:{panel}}));
const doc={querySelector:get,querySelectorAll:()=>buttons,createElement:()=>elem(),body:{append(){}}};get('#app').innerHTML='Landing';
const ctx=vm.createContext({console,document:doc,confirm:()=>true,Blob,URL:{createObjectURL(blob){const id='blob:'+urls.size;urls.set(id,blob);return id},revokeObjectURL(){}},setTimeout:()=>0});
vm.runInContext(code+';globalThis.api={loadData,normalise,parseDelimited,exportReport,exportFindings,exportAudit,state:()=>({rows,sourceIds,audit,category,mobilePanel,report}),setCategory:k=>{category=k;drawFindings()}}',ctx);
const E=ctx.api;
test('UI uses review banner, categories, panel navigation, cleanup preview/apply/undo and exports',async()=>{
 get('#sample').onclick();
 assert.match(get('#app').innerHTML,/HUMAN SUPERVISION REQUIRED/);assert.match(get('#app').innerHTML,/Download every finding/);
 assert.match(get('#finding-table').innerHTML,/Why flagged/);E.setCategory('outliers');assert.match(get('#finding-table').innerHTML,/lower fence/);
 buttons[1].onclick();assert.equal(E.state().mobilePanel,'findings');assert.equal(get('.layout').dataset.mobilePanel,'findings');
 for(const k of ['spaces','duplicates','blank'])get('#cleanup').elements[k].checked=true;
 get('#preview').onclick();assert.match(get('#changes').innerHTML,/2 row\(s\) would be removed/);
 get('#cleanup').onsubmit({preventDefault(){}});assert.equal(E.state().rows.length,10);assert.match(E.state().audit[0].summary,/2 row/);
 E.exportReport();E.exportFindings();E.exportAudit();
 assert.match(await downloads.at(-3).blob.text(),/HUMAN SUPERVISION REQUIRED/);assert.match(await downloads.at(-3).blob.text(),/Assessment by category/);
 const csv=await downloads.at(-2).blob.text();assert.match(csv,/Initial assessment/);assert.match(csv,/Current assessment/);assert.match(csv,/HUMAN SUPERVISION REQUIRED/);
 assert.match(await downloads.at(-1).blob.text(),/Remove duplicate row/);
 get('#download-json').onclick();
 const reportJson=JSON.parse(await downloads.at(-1).blob.text());
 assert.equal(reportJson.schema_version,'1.0');assert.equal(reportJson.dataset.current_rows,10);
 assert.ok(reportJson.findings.length>0);assert.match(reportJson.notice,/HUMAN SUPERVISION REQUIRED/);
 assert.ok(reportJson.findings[0].reason);
 get('#download-md').onclick();
 assert.match(await downloads.at(-1).blob.text(),/## Findings by rule/);
 assert.match(await downloads.at(-1).blob.text(),/HUMAN SUPERVISION REQUIRED/);
 get('#undo').onclick();assert.equal(E.state().rows.length,12);assert.match(E.state().audit.at(-1).summary,/Undo operation/);
});
