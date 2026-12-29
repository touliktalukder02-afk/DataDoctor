'use strict';
const MAX_ROWS=20000,MAX_COLS=100,MAX_BYTES=10*1024*1024,MAX_EXPANDED=40*1024*1024;
const REVIEW_NOTICE='HUMAN SUPERVISION REQUIRED — These are DataDoctor’s rule-based assessments, not verified data errors. Review each finding against the original data and your domain knowledge before making decisions, changing records or relying on the exported copy.';
const trim=v=>String(v??'').trim();
const CATEGORIES={
 missing:{name:'Missing required values',group:'Completeness',unit:'cell',reason:'A column configured as required contains an empty or whitespace-only value. Confirm against source.'},
 blank:{name:'Blank records',group:'Completeness',unit:'row',reason:'All cells in this record are blank. Removal requires review.'},
 dup:{name:'Exact duplicate records',group:'Uniqueness',unit:'row',reason:'All values exactly match an earlier record. It may be a legitimate repeated observation.'},
 whitespace:{name:'Outer whitespace',group:'Consistency',unit:'cell',reason:'Leading or trailing whitespace differs from the trimmed value. Spaces may be meaningful.'},
 mixed:{name:'Numeric format flags',group:'Consistency',unit:'cell',reason:'Non-numeric text in a column with at least 70% numeric non-empty values. Mixed types may be valid.'},
 outliers:{name:'Potential numeric outliers',group:'Statistical review',unit:'cell',reason:'Numeric value is outside Tukey’s 1.5 × IQR fences, based on at least eight numeric values in a mostly numeric column. Not a verified error.'},
 formulaRisk:{name:'Potential formula expression',group:'Export safety',unit:'cell',reason:'Value resembles a spreadsheet expression. Preserve the original and neutralize it only in a spreadsheet-targeted CSV export.'},
 badEmail:{name:'Invalid email format',group:'Format validation',unit:'cell',reason:'Value fails a basic email syntax check. This does not test whether the inbox exists.'},
 badDate:{name:'Impossible or unrecognized date',group:'Format validation',unit:'cell',reason:'Date is impossible or not recognized under the configured date convention. Do not auto-convert it.'},
 ambiguousDate:{name:'Ambiguous date',group:'Format validation',unit:'cell',reason:'Day and month can both be 1–12 and the date order is not explicitly set. Confirm the source convention.'},
 badPhone:{name:'Phone format to review',group:'Format validation',unit:'cell',reason:'Phone value does not resemble a valid international or national phone number. This is not network verification.'},
 duplicateKey:{name:'Repeated identifier',group:'Uniqueness',unit:'cell',reason:'A configured unique identifier repeats in another record. Repetition may still be legitimate.'},
 moneyFormat:{name:'Ambiguous monetary format',group:'Format validation',unit:'cell',reason:'Monetary separators or symbols require a confirmed locale. No conversion has been applied.'},
 categoryCase:{name:'Category capitalization variant',group:'Consistency',unit:'cell',reason:'A category differs only by capitalization or outer whitespace from another observed value. Standardization needs review.'},
 headerRisk:{name:'Formula-like header',group:'Export safety',unit:'header',reason:'Header starts with a spreadsheet formula trigger. Treat as text before exporting.'},
 headerBlank:{name:'Generated header',group:'Import structure',unit:'header',reason:'Header was blank or absent; a provisional column name was assigned.'},
 headerDuplicate:{name:'Renamed duplicate header',group:'Import structure',unit:'header',reason:'Header duplicates another name; a unique display/export name was assigned.'},
 headerWhitespace:{name:'Trimmed header',group:'Import structure',unit:'header',reason:'Outer whitespace was removed from the imported header name.'},
 rowWidth:{name:'Uneven record width',group:'Import structure',unit:'row',reason:'The input record has fewer fields than the widest record. Absent fields were shown as blanks.'},
 leadingBlank:{name:'Leading blank record',group:'Import structure',unit:'row',reason:'Empty record before detected header was excluded from the data table.'},
 xlsxGap:{name:'Omitted blank worksheet rows',group:'Import structure',unit:'range',reason:'Worksheet omits physical rows between stored records. Those row numbers are preserved as a gap, not silently renumbered.'},
 xlsxCached:{name:'Formula with cached value',group:'Spreadsheet semantics',unit:'cell',reason:'Imported stored formula result, without recalculating it. The cached value may be stale.'},
 xlsxUncached:{name:'Formula without cached value',group:'Spreadsheet semantics',unit:'cell',reason:'Formula has no stored result. Displayed as empty; no calculation attempted.'},
 xlsxFormat:{name:'Formatted numeric cell',group:'Spreadsheet semantics',unit:'cell',reason:'Spreadsheet number format is non-general. Raw stored number imported as text; dates or leading zero display may differ.'},
 xlsxError:{name:'Spreadsheet error value',group:'Spreadsheet semantics',unit:'cell',reason:'Worksheet marks this cell as an error value. Resolve in the original workbook.'},
 xlsxSheet:{name:'Worksheet scope',group:'Spreadsheet semantics',unit:'notice',reason:'Only the selected worksheet is reviewed. Other sheets, styles, formula expressions, and workbook structure are not carried into CSV.'}
};
function parseDelimited(text,delimiter){
 text=text.replace(/^\uFEFF/,'');let rows=[],row=[],field='',quoted=false,afterQuote=false;
 const err=m=>Error(m+' (record '+(rows.length+1)+', column '+(row.length+1)+').');
 function push(){row.push(field);field='';afterQuote=false;if(row.length>MAX_COLS)throw Error('More than 100 columns.')}
 function end(){push();rows.push(row);row=[];if(rows.length>MAX_ROWS+1)throw Error('More than 20,000 data rows plus header.')}
 for(let i=0;i<text.length;i++){let c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++}else{quoted=false;afterQuote=true}}else field+=c;continue}
 if(c===delimiter){push();continue}if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;end();continue}
 if(c==='"'){if(field!==''||afterQuote)throw err('Unexpected unescaped quote');quoted=true;continue}
 if(afterQuote)throw err('Unexpected text after quoted CSV value');field+=c;
 }
 if(quoted)throw err('Unclosed quote in CSV');if(field!==''||row.length||afterQuote)end();return rows;
}
function normalise(raw,{sourceIds,importFindings=[],isSpreadsheet=false}={}){
 if(!raw.length)throw Error('Empty file.');
 const ids=sourceIds||raw.map((_,i)=>i+1), findings=importFindings.slice();
 const first=raw.findIndex(r=>r.some(v=>trim(v)));
 if(first<0)throw Error('The file has no non-empty record to use as a header.');
 for(let i=0;i<first;i++)findings.push({category:'leadingBlank',source:ids[i],evidence:'Record is entirely blank.',reason:CATEGORIES.leadingBlank.reason});
 let width=raw.slice(first).reduce((m,r)=>Math.max(m,r.length),0);
 if(!width||width>MAX_COLS)throw Error('Unsupported column count.');
 const used=new Set(),headerSource=ids[first];
 const headers=Array.from({length:width},(_,i)=>{const original=String(raw[first][i]??'');let base=trim(original)||'Column '+(i+1),name=base,n=2;
 while(used.has(name))name=base+' ('+(n++)+')';used.add(name);
 const add=(category,evidence)=>findings.push({category,source:headerSource,column:i+1,evidence,reason:CATEGORIES[category].reason});
 if(!trim(original))add('headerBlank','Original '+JSON.stringify(original)+' → '+JSON.stringify(name));
 else {if(original!==trim(original))add('headerWhitespace',JSON.stringify(original)+' → '+JSON.stringify(trim(original)));if(name!==base)add('headerDuplicate',JSON.stringify(base)+' → '+JSON.stringify(name));}
 return name});
 const rows=raw.slice(first+1).map((r,i)=>{if(!isSpreadsheet&&r.length!==width)findings.push({category:'rowWidth',source:ids[first+i+1],evidence:r.length+' field(s); expected '+width,reason:CATEGORIES.rowWidth.reason});return Array.from({length:width},(_,j)=>String(r[j]??''))});
 return {headers,rows,sourceIds:ids.slice(first+1),headerSource,importFindings:findings};
}
function numeric(v){return /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(trim(v))&&Number.isFinite(Number(v))}
// Report suspicious expressions separately from output escaping. +91 telephone numbers are not findings.
function formulaLike(v){const t=String(v??'').trimStart();if(numeric(t)||/^\+\d[\d ()-]{6,}$/.test(t))return false;return /^(?:[=@]|[+\-](?:[A-Za-z_(]|\s*[=+@]))/.test(t)||/^[\t\r\n]/.test(String(v))}
// CSV is opened by different spreadsheet engines. This is deliberately more conservative than a finding.
function csvDanger(v){if(numeric(v))return false;const t=String(v??'').replace(/^[\s\uFEFF]*/,'');return /^[=+\-@]/.test(t)||/^[\t\r\n]/.test(String(v))}
const fieldTypes=['auto','text','email','phone','date','number','money','identifier','category'];
function inferredRule(header){
 const h=String(header).toLowerCase().replace(/[\s-]+/g,'_');
 let type=/e.?mail/.test(h)?'email':/(?:^|_)(?:phone|mobile|tel|contact_number)(?:$|_)/.test(h)?'phone':/(?:^|_)(?:date|dob|birthday|timestamp|created_at|invoice_date)(?:$|_)/.test(h)?'date':/(?:^|_)(?:amount|price|cost|revenue|salary|total|balance)(?:$|_)/.test(h)?'money':/(?:^|_)(?:id|uuid|code|reference|ref|invoice_no|transaction_id|order_id)(?:$|_)/.test(h)?'identifier':/(?:^|_)(?:status|department|category|country|region|type|currency)(?:$|_)/.test(h)?'category':/(?:^|_)(?:age|quantity|count|score|rate|marks|percent|weight|height)(?:$|_)/.test(h)?'number':'auto';
 return {type,required:!/^(notes?|comments?|description|remarks?|optional|metadata|middle_name|address2)$/i.test(trim(header)),unique:false,dateOrder:'auto',decimal:'auto'};
}
function dateCheck(value,order='auto'){
 const t=trim(value);
 let y,m,d,ambiguous=false,match;
 if(match=/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+\-]\d{2}:?\d{2})?)?$/.exec(t)){y=+match[1];m=+match[2];d=+match[3]}
 else if(match=/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(t)){
  const a=+match[1],b=+match[2];y=+match[3];ambiguous=order==='auto'&&a<=12&&b<=12&&a!==b;
  if(order==='MDY'){m=a;d=b}else if(order==='DMY'){d=a;m=b}else if(a>12){d=a;m=b}else if(b>12){m=a;d=b}else{d=a;m=b}
 }else return 'bad';
 if(y<1600||y>9999||m<1||m>12||d<1||d>new Date(Date.UTC(y,m,0)).getUTCDate())return 'bad';
 return ambiguous?'ambiguous':'ok';
}
function moneyCheck(v,decimal='auto'){
 const t=trim(v).replace(/^[₹$€£]\s*/,'').replace(/\s*[₹$€£]$/,'').replace(/^\((.*)\)$/,'-$1');
 if(numeric(t))return 'ok';
 if(!/^[-+]?\d[\d,. ]*$/.test(t))return 'bad';
 if(decimal==='dot')return /^[-+]?\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(t)?'ok':'ambiguous';
 if(decimal==='comma')return /^[-+]?\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(t)?'ok':'ambiguous';
 return 'ambiguous';
}
function quantile(values,p){let x=(values.length-1)*p,i=Math.floor(x);return values[i]+(values[Math.min(i+1,values.length-1)]-values[i])*(x-i)}
function analyze(headers,rows,rules){
 const configured=headers.map((h,j)=>({...inferredRule(h),...(rules?.[j]||{})}));
 const dup=new Set(),duplicatesOf=new Map(),seen=new Map(),missing=new Set(),blank=new Set(),whitespace=new Set(),mixed=new Set(),outliers=new Set(),formulaRisk=new Set(),headerRisk=new Set(),profiles=[],numericRules=[];
 const badEmail=new Set(),badDate=new Set(),ambiguousDate=new Set(),badPhone=new Set(),duplicateKey=new Set(),moneyFormat=new Set(),categoryCase=new Set();
 headers.forEach((h,j)=>{if(formulaLike(h))headerRisk.add(j)});
 rows.forEach((r,i)=>{const key=JSON.stringify(r);if(seen.has(key)){dup.add(i);duplicatesOf.set(i,seen.get(key))}else seen.set(key,i);let allBlank=true;r.forEach((v,j)=>{const k=i+':'+j;if(!trim(v)){if(configured[j].required)missing.add(k)}else allBlank=false;if(v!==trim(v))whitespace.add(k);if(formulaLike(v))formulaRisk.add(k)});if(allBlank)blank.add(i)});
 headers.forEach((h,j)=>{
  const rule=configured[j],type=rule.type==='auto'?'auto':rule.type;
  const present=rows.map((r,i)=>({i,v:r[j]})).filter(x=>trim(x.v));const nums=present.filter(x=>numeric(x.v));
  const ratio=present.length?nums.length/present.length:0;
  const inferred=!present.length?'Empty':ratio===1?'Numeric':ratio>=.7?'Mostly numeric':'Text / mixed';
  const numericEligible=type==='number'||(type==='auto'&&ratio>=.7);
  if(numericEligible&&ratio>=.7&&ratio<1)present.filter(x=>!numeric(x.v)).forEach(x=>mixed.add(x.i+':'+j));
  if(type==='email')for(const x of present)if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(trim(x.v))||trim(x.v).length>254)badEmail.add(x.i+':'+j);
  if(type==='phone')for(const x of present){const val=trim(x.v);const digits=val.replace(/\D/g,'');if(!/^[+\d\s().-]+$/.test(val)||digits.length<7||digits.length>15)badPhone.add(x.i+':'+j)}
  if(type==='date')for(const x of present){const verdict=dateCheck(x.v,rule.dateOrder);if(verdict==='bad')badDate.add(x.i+':'+j);if(verdict==='ambiguous')ambiguousDate.add(x.i+':'+j)}
  if(type==='money')for(const x of present)if(moneyCheck(x.v,rule.decimal)!=='ok')moneyFormat.add(x.i+':'+j);
  if(rule.unique){const ids=new Map();for(const x of present){const k=trim(x.v);if(ids.has(k))duplicateKey.add(x.i+':'+j);else ids.set(k,x.i)}}
  if(type==='category'){const seenCategories=new Map();for(const x of present){const key=trim(x.v).toLowerCase();if(seenCategories.has(key)&&seenCategories.get(key)!==trim(x.v))categoryCase.add(x.i+':'+j);else if(!seenCategories.has(key))seenCategories.set(key,trim(x.v))}}
  let min=null,max=null,mean=null,fences=null;
  if(nums.length){const values=nums.map(x=>Number(x.v)).sort((a,b)=>a-b);min=values[0];max=values.at(-1);mean=values.reduce((a,v)=>a+v/values.length,0);
   if(numericEligible&&ratio>=.7&&values.length>=8){const q1=quantile(values,.25),q3=quantile(values,.75),iqr=q3-q1,low=q1-1.5*iqr,high=q3+1.5*iqr;fences={low,high,q1,q3};for(const x of nums)if(Number(x.v)<low||Number(x.v)>high)outliers.add(x.i+':'+j)}
  }
  numericRules.push({ratio,numeric:nums.length,present:present.length,fences});
  profiles.push({name:h,type:type==='auto'?inferred:type,missing:rows.length-present.length,unique:new Set(present.map(x=>trim(x.v))).size,min,max,mean});
 });
 return {dup,duplicatesOf,missing,blank,whitespace,mixed,outliers,formulaRisk,headerRisk,profiles,numericRules,badEmail,badDate,ambiguousDate,badPhone,duplicateKey,moneyFormat,categoryCase,configured};
}
function cleanRows(rows,options){return planCleanup(rows,rows.map((_,i)=>i),options).rows}
function planCleanup(rows,sourceIds,{spaces,duplicates,blank}){
 const result=[],ids=[],changes=[],seen=new Map();
 rows.forEach((original,i)=>{const r=spaces?original.map(trim):original.slice(),source=sourceIds[i];
 if(blank&&r.every(v=>!trim(v))){changes.push({source,category:'blank',action:'Remove blank row',evidence:'All cells empty or whitespace.'});return}
 const key=JSON.stringify(r);
 if(duplicates&&seen.has(key)){changes.push({source,category:'dup',action:'Remove duplicate row',evidence:'Matches retained source record '+seen.get(key)+(spaces?' after selected trimming.':'.')});return}
 if(spaces)original.forEach((v,j)=>{if(v!==r[j])changes.push({source,column:j+1,category:'whitespace',action:'Trim outer whitespace',evidence:JSON.stringify(v)+' → '+JSON.stringify(r[j])})});
 seen.set(key,source);result.push(r);ids.push(source);
 });
 return {rows:result,sourceIds:ids,changes};
}
function csvExport(headers,rows,safe=true){const quote=v=>{v=String(v??'');if(safe&&csvDanger(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};return [headers,...rows].map(r=>r.map(quote).join(',')).join('\r\n')}
function* allFindings(report,headers,rows,sourceIds,headerSource,importFindings,category='all'){
 const selected=k=>category==='all'||category===k;
 for(const k of Object.keys(CATEGORIES)){
  if(!selected(k))continue;
  if(!report[k]){for(const f of importFindings)if(f.category===k)yield {...f,stage:'Import observation'};continue}
  for(const ref of report[k]){
   const c=CATEGORIES[k];let i,j,source,column,value,evidence;
   if(k==='headerRisk'){j=ref;source=headerSource;column=j+1;value=headers[j];evidence=JSON.stringify(value)}
   else if(k==='dup'||k==='blank'){i=ref;source=sourceIds[i];evidence=k==='dup'?'Exact match with source record '+sourceIds[report.duplicatesOf.get(i)]:'All '+headers.length+' cells are blank.'}
   else{[i,j]=ref.split(':').map(Number);source=sourceIds[i];column=j+1;value=rows[i][j];evidence='Value '+JSON.stringify(value);if(k==='missing'&&value==='')evidence='Empty string';if(k==='whitespace')evidence+='; trimmed '+JSON.stringify(trim(value));if(k==='mixed'){const r=report.numericRules[j];evidence+='; '+r.numeric+'/'+r.present+' non-empty cells numeric ('+Math.round(r.ratio*100)+'%).'}if(k==='outliers'){const f=report.numericRules[j].fences;evidence+='; lower fence '+f.low+', upper fence '+f.high+'.'}}
   yield {category:k,stage:'Current assessment',source,column,header:j==null?'':headers[j],evidence,reason:c.reason};
  }
 }
}
function countFindings(report,importFindings){const counts={};Object.keys(CATEGORIES).forEach(k=>counts[k]=report[k]?.size||0);for(const f of importFindings)counts[f.category]=(counts[f.category]||0)+1;return counts}
function totalCounts(counts){return Object.values(counts).reduce((a,b)=>a+b,0)}
function findingRecord(f){const c=CATEGORIES[f.category];return [f.stage,c.group,c.name,f.source??'',f.column??'',f.header??'',f.evidence,f.reason,'Needs human review']}
async function unzip(buf){
 const d=new DataView(buf),bytes=new Uint8Array(buf),dec=new TextDecoder(),map=new Map();let eoc=-1;
 for(let i=buf.byteLength-22;i>=Math.max(0,buf.byteLength-65557);i--)if(d.getUint32(i,true)===0x06054b50){eoc=i;break}
 if(eoc<0)throw Error('Invalid XLSX archive.');
 const n=d.getUint16(eoc+10,true),cdSize=d.getUint32(eoc+12,true),cdStart=d.getUint32(eoc+16,true);
 if(d.getUint16(eoc+4,true)||d.getUint16(eoc+6,true)||n>1000||cdStart+cdSize>eoc)throw Error('Unsupported or invalid workbook ZIP directory.');
 let pos=cdStart,expanded=0;
 for(let i=0;i<n;i++){
  if(pos+46>eoc||d.getUint32(pos,true)!==0x02014b50)throw Error('Invalid ZIP directory.');
  const flags=d.getUint16(pos+8,true),method=d.getUint16(pos+10,true),size=d.getUint32(pos+20,true),rawSize=d.getUint32(pos+24,true),len=d.getUint16(pos+28,true),extra=d.getUint16(pos+30,true),comment=d.getUint16(pos+32,true),off=d.getUint32(pos+42,true);
  if(flags&1||pos+46+len+extra+comment>eoc||off+30>cdStart)throw Error('Encrypted or invalid workbook entry.');
  const name=dec.decode(bytes.slice(pos+46,pos+46+len));
  expanded+=rawSize;if(expanded>MAX_EXPANDED)throw Error('Workbook expands beyond 40 MB.');
  if(map.has(name))throw Error('Workbook contains duplicate ZIP entry names.');
  map.set(name,{method,size,rawSize,off});pos+=46+len+extra+comment;
 }
 return async name=>{const x=map.get(name);if(!x)return null;if(d.getUint32(x.off,true)!==0x04034b50)throw Error('Invalid ZIP entry.');
 const start=x.off+30+d.getUint16(x.off+26,true)+d.getUint16(x.off+28,true);
 if(start+x.size>cdStart)throw Error('ZIP entry exceeds archive data boundary.');
 let b=bytes.slice(start,start+x.size);
 if(x.method===8){if(typeof DecompressionStream==='undefined')throw Error('This browser cannot expand XLSX; export the worksheet as CSV instead.');
 const reader=new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),parts=[];let total=0;
 while(true){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>x.rawSize||total>MAX_EXPANDED){await reader.cancel();throw Error('Invalid expanded workbook size.')}parts.push(value)}
 b=new Uint8Array(await new Blob(parts).arrayBuffer());
 }else if(x.method!==0)throw Error('Unsupported XLSX compression.');
 if(b.length!==x.rawSize)throw Error('Workbook entry length mismatch.');
 return dec.decode(b)};
}
const tags=(node,t)=>Array.from(node.getElementsByTagNameNS('*',t));
function xml(s){if(!s)throw Error('Workbook entry missing.');if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('External XML definitions not supported.');let doc=new DOMParser().parseFromString(s,'application/xml');if(doc.querySelector('parsererror'))throw Error('Invalid workbook XML.');return doc}
function workbookPath(target){if(!target||/^[a-z]+:/i.test(target))throw Error('Unsupported worksheet path.');const parts=[];for(const p of (target.startsWith('/')?target.slice(1):'xl/'+target).split('/')){if(p==='..'){if(!parts.length)throw Error('Invalid worksheet path.');parts.pop()}else if(p!=='.'&&p!=='')parts.push(p)}return parts.join('/')}
async function openWorkbook(buf){
 const read=await unzip(buf),wb=xml(await read('xl/workbook.xml')),rels=xml(await read('xl/_rels/workbook.xml.rels')),relations=tags(rels,'Relationship');
 const sheets=tags(wb,'sheet').map((s,i)=>{const rel=s.getAttribute('r:id')||s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');const r=relations.find(r=>r.getAttribute('Id')===rel);return {name:s.getAttribute('name')||'Sheet '+(i+1),target:r?.getAttribute('Target'),supported:!!r&&r.getAttribute('TargetMode')!=='External'&&/\/worksheet$/.test(r.getAttribute('Type')||'')}});
 if(!sheets.length)throw Error('No worksheet found.');
 const st=await read('xl/sharedStrings.xml'),strings=st?tags(xml(st),'si').map(si=>tags(si,'t').map(t=>t.textContent).join('')):[];
 const stylesXml=await read('xl/styles.xml'),styles=stylesXml?xml(stylesXml):null,xfs=styles?tags(tags(styles,'cellXfs')[0]||styles,'xf'):[],formats=xfs.map(x=>Number(x.getAttribute('numFmtId')||0));
 return {read,sheets,strings,formats};
}
async function parseWorksheet(workbook,index=0){
 const {read,sheets,strings,formats}=workbook,sheet=sheets[index];if(!sheet?.supported)throw Error('Selected sheet is not a supported worksheet.');
 const doc=xml(await read(workbookPath(sheet.target))),raw=[],sourceIds=[],importFindings=[];
 function flag(category,source,column,evidence){importFindings.push({category,source,column,evidence,reason:CATEGORIES[category].reason});}
 flag('xlsxSheet',null,null,'Selected “'+sheet.name+'” (sheet '+(index+1)+' of '+sheets.length+'). Other sheets not included: '+sheets.filter((_,i)=>i!==index).map(s=>s.name).join(', '));
 const physicalRows=tags(doc,'row');if(physicalRows.length>MAX_ROWS+1)throw Error('Too many worksheet rows.');
 let prev=0;
 for(const row of physicalRows){const output=[],rowNumber=Number(row.getAttribute('r')||prev+1);
 if(!Number.isInteger(rowNumber)||rowNumber<=prev||rowNumber>1048576)throw Error('Invalid worksheet row numbering.');
 if(rowNumber>prev+1)flag('xlsxGap',(prev+1)+'–'+(rowNumber-1),null,(rowNumber-prev-1)+' omitted physical row(s).');
 prev=rowNumber;
 for(const cell of tags(row,'c')){
 let ref=cell.getAttribute('r')||'',letters=ref.match(/^[A-Z]+/i)?.[0]||'',col=0;for(const ch of letters.toUpperCase())col=col*26+ch.charCodeAt(0)-64;col=letters?col-1:output.length;if(col>=MAX_COLS||col<0)throw Error('Too many worksheet columns.');
 if(output[col]!==undefined)throw Error('Duplicate cell position in worksheet.');
 let type=cell.getAttribute('t'),v=tags(cell,'v')[0]?.textContent??'',formula=tags(cell,'f')[0],stored=v;
 if(type==='s'){const i=Number(v);if(v===''||!Number.isInteger(i)||strings[i]===undefined)throw Error('Invalid shared string reference in '+ref);v=strings[i]}
 if(type==='inlineStr')v=tags(cell,'t').map(t=>t.textContent).join('');if(type==='b')v=v==='1'?'TRUE':'FALSE';
 if(type==='e')flag('xlsxError',rowNumber,col+1,'Stored error value '+JSON.stringify(v));
 if(formula)flag(stored===''?'xlsxUncached':'xlsxCached',rowNumber,col+1,'Formula '+JSON.stringify(formula.textContent)+'; stored result '+JSON.stringify(stored));
 const styleIndex=Number(cell.getAttribute('s')||0),formatId=formats[styleIndex]||0;
 if((!type||type==='n')&&v!==''&&numeric(v)&&formatId!==0)flag('xlsxFormat',rowNumber,col+1,'Raw value '+JSON.stringify(v)+'; number format ID '+formatId+'.');
 output[col]=v;
 }
 raw.push(Array.from({length:output.length},(_,i)=>output[i]??''));sourceIds.push(rowNumber);
 }
 return {raw,sheet:sheet.name,sourceIds,importFindings,isSpreadsheet:true};
}
async function parseXlsx(buf,index=0){return parseWorksheet(await openWorkbook(buf),index)}
