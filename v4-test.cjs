const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/engine.js','utf8');const ctx=vm.createContext({console});vm.runInContext(source+';globalThis.api={parseDelimited,normalise,analyze,inferredRule,formulaLike,csvDanger,csvExport,dateCheck,moneyCheck,allFindings,countFindings}',ctx);const D=ctx.api;
test('phone number never falsely flagged as formula expression but safe export protects leading plus',()=>{
 let result=D.analyze(['phone'],[['+91 9856145971'],['+91 9879216596'],['+91 9911002200']]);
 assert.equal(result.formulaRisk.size,0);assert.equal(result.badPhone.size,0);
 assert.match(D.csvExport(['phone'],[['+91 9856145971']]),/"'\+91/);
});
test('optional notes stay out of missing required warnings',()=>{
 const a=D.analyze(['email','notes'],[['a@example.com',''],['',''],['bad','']]);assert.equal(a.missing.size,1);assert.equal(a.badEmail.size,1);
 assert.equal(D.inferredRule('notes').required,false);
});
test('phone and identifiers never treated as numeric outliers',()=>{
 const a=D.analyze(['customer_id','phone','quantity'],Array.from({length:10},(_,i)=>[String(i===9?999999:i),'+91 90000000'+String(i).padStart(2,'0'),String(i===9?99999:i+2)]));
 assert.equal(a.outliers.size,1);assert.ok(a.outliers.has('9:2'));
});
test('valid dates, impossible dates and date order ambiguity',()=>{
 assert.equal(D.dateCheck('2024-02-29'),'ok');assert.equal(D.dateCheck('2025-02-29'),'bad');assert.equal(D.dateCheck('31/04/2025','DMY'),'bad');assert.equal(D.dateCheck('02/03/2025','auto'),'ambiguous');assert.equal(D.dateCheck('02/03/2025','DMY'),'ok');
});
test('money formats are conservative, never silently normalized',()=>{
 assert.equal(D.moneyCheck('120.50'),'ok');assert.equal(D.moneyCheck('₹1,250.50','auto'),'ambiguous');assert.equal(D.moneyCheck('1.250,50','comma'),'ok');assert.equal(D.moneyCheck('1,250.50','dot'),'ok');assert.equal(D.moneyCheck('NaN'),'bad');
});
test('duplicate keys and category capitalization are opt-in or field-aware',()=>{
 const r=D.analyze(['order_id','status'],[['X','paid'],['Y','PAID'],['X','pending']],[{type:'identifier',required:true,unique:true},{type:'category',required:true}]);
 assert.equal(r.duplicateKey.size,1);assert.ok(r.duplicateKey.has('2:0'));assert.equal(r.categoryCase.size,1);
});
test('export escaping does not mutate source or leave spreadsheet formula unescaped',()=>{
 const rows=[['=HYPERLINK("https://example.com")'],['+91 9856145971'],['-4'],['@name'],['ordinary']];const result=D.csvExport(['note'],rows);
 assert.match(result,/"'=HYPERLINK/);assert.match(result,/"'\+91/);assert.match(result,/"-4"/);assert.match(result,/"'@name"/);assert.equal(rows[0][0][0],'=');
});
