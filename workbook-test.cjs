// Node fixture test of the real ZIP/decompression and XLSX reader.
// The tiny XML adapter only mimics DOMParser methods on the known synthetic
// fixture. Real production parsing uses the browser DOMParser.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function decode(s){return s.replace(/&(?:amp|lt|gt|quot|apos);/g,x=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[x]))}
class Node {
 constructor(tag='',attrs={}){this.tag=tag.split(':').at(-1);this.attrs=attrs;this.children=[];this.text=''}
 get textContent(){return this.text+this.children.map(x=>x.textContent).join('')}
 getAttribute(k){return this.attrs[k]??null}
 getAttributeNS(_,k){return this.attrs['r:'+k]??this.attrs[k]??null}
 getElementsByTagNameNS(_,t){let x=[];for(const c of this.children){if(c.tag===t)x.push(c);x.push(...c.getElementsByTagNameNS(_,t))}return x}
 querySelector(){return null}
}
class FixtureDOMParser{parseFromString(xml){const root=new Node(),stack=[root];for(const token of xml.match(/<[^>]+>|[^<]+/g)||[]){if(token.startsWith('<?')||token.startsWith('<!'))continue;if(token.startsWith('</')){stack.pop();continue}if(token.startsWith('<')){const name=token.match(/^<([^\s/>]+)/)[1],attrs={};for(const m of token.matchAll(/([\w:.-]+)="([^"]*)"/g))attrs[m[1]]=decode(m[2]);const n=new Node(name,attrs);stack.at(-1).children.push(n);if(!token.endsWith('/>'))stack.push(n)}else stack.at(-1).text+=decode(token)}return root}}
const html=fs.readFileSync(__dirname+'/index.html','utf8'),code=html.match(/<script>([\s\S]*?)<\/script>/)[1].split('const $=')[0];
const ctx=vm.createContext({console,DOMParser:FixtureDOMParser,DataView,Uint8Array,TextDecoder,Blob,DecompressionStream});vm.runInContext(code+';globalThis.api={openWorkbook,parseWorksheet,parseXlsx,normalise}',ctx);const E=ctx.api;
test('real archive expands and both worksheets can be selected with source IDs and import reasons',async()=>{
 const b=fs.readFileSync(__dirname+'/test-workbook.xlsx'),buf=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
 const wb=await E.openWorkbook(buf);assert.deepEqual(Array.from(wb.sheets,x=>x.name),['Main','Second']);
 const main=await E.parseWorksheet(wb,0),first=E.normalise(main.raw,main);assert.deepEqual(Array.from(first.sourceIds),[2,5]);
 assert.equal(first.rows[0][4],'123');assert.equal(first.rows[0][3],'');assert.equal(first.rows[1][0],'later');
 for(const k of ['xlsxGap','xlsxUncached','xlsxFormat','xlsxError','xlsxSheet'])assert.ok(first.importFindings.some(f=>f.category===k),k);
 const second=await E.parseWorksheet(wb,1),data=E.normalise(second.raw,second);assert.deepEqual(Array.from(data.headers),['Code','Price']);assert.deepEqual(Array.from(data.rows[0]),['Q','5']);
});
test('invalid XLSX rejected',async()=>assert.rejects(()=>E.openWorkbook(new Uint8Array([1,2,3]).buffer),/Invalid XLSX archive/));
