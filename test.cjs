const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(__dirname+'/index.html','utf8'),code=html.match(/<script>([\s\S]*?)<\/script>/)[1].split('const $=')[0];
const ctx=vm.createContext({console});vm.runInContext(code+';globalThis.api={parseDelimited,normalise,analyze,cleanRows,csvExport,numeric}',ctx);const {parseDelimited,normalise,analyze,cleanRows,csvExport}=ctx.api;
const plain=v=>JSON.parse(JSON.stringify(v));
test('quoted delimiters, embedded newline, escaped quotes, BOM and CRLF',()=>{assert.deepEqual(plain(parseDelimited('\uFEFFName,Note\r\n"A,B","first\nsecond"\r\nC,"a""b"\r\n',',')),[['Name','Note'],['A,B','first\nsecond'],['C','a"b']]);assert.throws(()=>parseDelimited('a,"broken',','),/Unclosed/);});
test('header normalization, issue flags, reversible safe cleanup',()=>{const d=normalise(parseDelimited('A,A,B\n1, 2 ,x\n1, 2 ,x\n2,3,\n,,',','));assert.deepEqual(plain(d.headers),['A','A (2)','B']);const a=analyze(d.headers,d.rows);assert.equal(a.dup.size,1);assert.equal(a.missing.size,4);assert.equal(a.whitespace.size,2);const c=cleanRows(d.rows,{spaces:true,duplicates:true,blank:true});assert.deepEqual(plain(c),[['1','2','x'],['2','3','']]);assert.equal(d.rows.length,4);assert.match(csvExport(['A'],[['=x'],['-2']]),/"'=x"/);assert.match(csvExport(['A'],[['-2']]),/"-2"/)});
test('numeric outlier identified, statistical rules do not edit values',()=>{const values=['1','2','2','2','3','3','4','4','1000'].map(x=>[x]);let a=analyze(['x'],values);assert.equal(a.outliers.has('8:0'),true);assert.equal(values[8][0],'1000');});
const fullCtx=vm.createContext({console});vm.runInContext(code+';globalThis.api={parseDelimited,normalise,analyze,planCleanup,allFindings,countFindings,formulaLike,csvExport,CATEGORIES,REVIEW_NOTICE}',fullCtx);const E=fullCtx.api;
test('strict malformed CSV rejection includes record and column',()=>{assert.throws(()=>E.parseDelimited('a,b\nfoo"bar,c',','),/unescaped quote.*record 2, column 1/);assert.throws(()=>E.parseDelimited('a,b\n"x"ignored,c',','),/Unexpected text/);});
test('import normalization is explicit and source identities survive cleanup',()=>{
 const data=E.normalise(E.parseDelimited('\nA,A, , D \n1, 2 \n1, 2 ,,\n,,,',','));
 assert.deepEqual(plain(data.sourceIds),[3,4,5]);assert.deepEqual(plain(data.headers),['A','A (2)','Column 3','D']);
 const categories=data.importFindings.map(f=>f.category);
 for(const category of ['leadingBlank','headerDuplicate','headerBlank','headerWhitespace','rowWidth'])assert.ok(categories.includes(category),category);
 const plan=E.planCleanup(data.rows,data.sourceIds,{spaces:true,duplicates:true,blank:true});assert.deepEqual(plain(plan.sourceIds),[3]);
 assert.ok(plan.changes.some(f=>f.category==='dup'&&f.source===4));assert.ok(plan.changes.some(f=>f.category==='blank'&&f.source===5));assert.equal(data.rows.length,3);
});
test('every flag yields evidence, reason, group, stable source and exact category counts',()=>{
 const d=E.normalise(E.parseDelimited('ID,Measure\na,1\nb,2\nb,2\nc,3\nd,3\ne,4\nf,5\ng,1000\nh,\ni, =SUM(1)\nj, 7 \n,',','));
 const a=E.analyze(d.headers,d.rows),counts=E.countFindings(a,d.importFindings),flags=[...E.allFindings(a,d.headers,d.rows,d.sourceIds,d.headerSource,d.importFindings)];
 assert.equal(flags.length,Object.values(counts).reduce((x,v)=>x+v,0));for(const f of flags){assert.ok(E.CATEGORIES[f.category].group);assert.ok(f.reason);assert.ok(f.evidence);assert.ok(f.source!=null);assert.ok(f.stage)}
 for(const k of ['missing','blank','dup','whitespace','mixed','outliers','formulaRisk'])assert.ok(flags.some(f=>f.category===k),k);
 const duplicate=flags.find(f=>f.category==='dup');assert.equal(duplicate.source,4);assert.match(duplicate.evidence,/source record 3/);const outlier=flags.find(f=>f.category==='outliers');assert.match(outlier.evidence,/lower fence.*upper fence/);
 assert.match(E.REVIEW_NOTICE,/HUMAN SUPERVISION REQUIRED/);assert.match(E.REVIEW_NOTICE,/rule-based assessments/);
});
test('formula-like values and headers neutralized by default without altering numeric signs',()=>{
 const out=E.csvExport(['=header','values'],[[' -cmd','-2'],['\tcmd','+4'],['@test','ordinary']]);
 assert.match(out,/"'=header"/);assert.match(out,/"' -cmd"/);assert.match(out,/"'\tcmd"/);assert.match(out,/"-2"/);assert.match(out,/"\+4"/);
});
