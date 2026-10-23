/* Dependency-free PDF core. Canvases supply JPEG pages; selected originals
   may be embedded as supplementary PDF attachments (not public URLs).
   All content is prepared in the authenticated staff browser session. */
export const PACKET_PAGE_WIDTH=612;
export const PACKET_PAGE_HEIGHT=792;

const PRIVATE_KEYS=new Set([
  "id","applicationid","displayid","personid","userid","packetid",
  "createdby","regionid","districtid","hintedregioncode",
  "workflowstate","storagepath","access_token","token","tokenhash",
  "ssn","socialsecuritynumber","taxpayeridentificationnumber","taxid",
  "driverlicensenumber","passportnumber","stateidnumber"
]);
export function packetPublicFields(value, prefix="", level=0) {
  if(!value || typeof value!=="object" || level>8)return [];
  if(Array.isArray(value)) {
    return value.flatMap((item,index)=>{
      if(item && typeof item==="object")return packetPublicFields(item,prefix+" "+(index+1),level+1);
      return item===null||item===""?[]:[{label:prefix+" "+(index+1),value:String(item)}];
    });
  }
  const result=[];
  for(const [key,item] of Object.entries(value)) {
    const normalized=key.toLowerCase().replace(/[^a-z0-9]/g,"");
    if(PRIVATE_KEYS.has(normalized)||!key||key.startsWith("_")||/(?:ssn|socialsecurity|taxpayer|passport|driverlicense|identitydocument)/i.test(normalized))continue;
    if(item===null||item===undefined||item===""||(Array.isArray(item)&&item.length===0))continue;
    const title=key.replace(/([a-z0-9])([A-Z])/g,"$1 $2").replace(/[_-]+/g," ").replace(/\b\w/g,x=>x.toUpperCase());
    const label=prefix?prefix+" · "+title:title;
    if(typeof item==="object") result.push(...packetPublicFields(item,label,level+1));
    else result.push({label,value:packetPublicValue(item)});
  }
  return result;
}
export function packetPublicValue(value) {
  if(typeof value==="boolean")return value?"Yes":"No";
  if(value===null||value===undefined)return "Not provided";
  const s=String(value);
  if(/^\d{4}-\d\d-\d\dT/.test(s)){
    const parsed=new Date(s);
    if(Number.isFinite(parsed.getTime()))return parsed.toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short"});
  }
  if(/^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/.test(s))return s.replace(/_/g," ").replace(/\b\w/g,x=>x.toUpperCase());
  return s;
}
export function eligiblePacketDocuments(documents) {
  return (Array.isArray(documents)?documents:[]).filter(doc =>
    ["photo","resume","transcripts"].includes(doc?.kind) &&
    typeof doc?.storagePath==="string" && doc.storagePath.length>0
  );
}
export function safePacketFilename(packet) {
  const applicant=packet?.snapshot?.applicant||{};
  function part(value,fallback) {
    return String(value||fallback).normalize("NFKC")
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g,"")
      .replace(/\s+/g," ").replace(/\.+$/,"").trim().slice(0,85)||fallback;
  }
  return part(applicant.legalName||applicant.name,"Applicant")+" - "+
    part(applicant.region,"Region")+" - Credentialing.pdf";
}
function asciiBytes(text) {
  const bytes=new Uint8Array(text.length);
  for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i)&255;
  return bytes;
}
function concatParts(parts) {
  const total=parts.reduce((n,part)=>n+part.length,0);
  const result=new Uint8Array(total);
  let at=0;
  for(const part of parts){result.set(part,at);at+=part.length;}
  return result;
}
function pdfLiteral(value) {
  return "(" + String(value).normalize("NFKD").replace(/[\u0300-\u036f]/g,"")
    .replace(/[^\x20-\x7e]/g,"_").replace(/[\\()]/g,"\\$&") + ")";
}
function asBytes(value){
  return value instanceof Uint8Array?value:new Uint8Array(value);
}

/** Assemble a self-contained, downloadable letter-size PDF.
 * page.jpeg is a JPEG-encoded 1224x1584 (or proportional) canvas image.
 * Embedded supplementary files are genuine PDF EmbeddedFile objects.
 */
export function buildRasterPdf(pages,files=[]) {
  if(!Array.isArray(pages)||!pages.length)throw new Error("Cannot export an empty interview packet.");
  if(pages.length>200)throw new Error("Packet has too many pages to export.");
  const validPages=pages.map(page=>{
    const jpeg=asBytes(page.jpeg);
    if(jpeg.length<4||jpeg[0]!==255||jpeg[1]!==216)
      throw new Error("A packet page could not be encoded as a JPEG.");
    return {jpeg,width:Number(page.width)||1224,height:Number(page.height)||1584};
  });
  const attachments=files.map((file,index)=>({
    name:String(file.name||"Supplement-"+(index+1)).slice(0,150),
    data:asBytes(file.bytes)
  }));
  if(attachments.some(x=>x.data.length>35*1024*1024))throw new Error("One supporting document exceeds the 35 MB PDF export limit.");
  const objects=[null];
  const reserve=()=>{objects.push(null);return objects.length-1;};
  const catalog=reserve(),pageRoot=reserve();
  const items=validPages.map(page=>({page,image:reserve(),stream:reserve(),pageId:reserve()}));
  const embeds=attachments.map(file=>({file,stream:reserve(),spec:reserve()}));
  const header=asciiBytes("%PDF-1.7\n%\xE2\xE3\xCF\xD3\n");
  function streamObject(dictionary,data){
    return [asciiBytes(dictionary+" /Length "+data.length+" >>\nstream\n"),data,asciiBytes("\nendstream")];
  }
  for(const item of items) {
    const p=item.page;
    objects[item.image]=streamObject("<< /Type /XObject /Subtype /Image /Width "+p.width+
      " /Height "+p.height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode",p.jpeg);
    const instructions=asciiBytes("q "+PACKET_PAGE_WIDTH+" 0 0 "+PACKET_PAGE_HEIGHT+" 0 0 cm /Im0 Do Q\n");
    objects[item.stream]=streamObject("<<",instructions);
    objects[item.pageId]=asciiBytes("<< /Type /Page /Parent "+pageRoot+" 0 R"+
      " /MediaBox [0 0 "+PACKET_PAGE_WIDTH+" "+PACKET_PAGE_HEIGHT+"]"+
      " /Resources << /XObject << /Im0 "+item.image+" 0 R >> >>"+
      " /Contents "+item.stream+" 0 R >>");
  }
  for(const item of embeds) {
    objects[item.stream]=streamObject("<< /Type /EmbeddedFile",item.file.data);
    const name=pdfLiteral(item.file.name);
    objects[item.spec]=asciiBytes("<< /Type /Filespec /F "+name+" /UF "+name+
      " /EF << /F "+item.stream+" 0 R /UF "+item.stream+" 0 R >> /AFRelationship /Supplement >>");
  }
  objects[pageRoot]=asciiBytes("<< /Type /Pages /Kids ["+items.map(x=>x.pageId+" 0 R").join(" ")+
    "] /Count "+items.length+" >>");
  let extra="";
  if(embeds.length) {
    extra=" /Names << /EmbeddedFiles << /Names ["+
      embeds.map(x=>pdfLiteral(x.file.name)+" "+x.spec+" 0 R").join(" ")+
      "] >> >> /AF ["+embeds.map(x=>x.spec+" 0 R").join(" ")+"]";
  }
  objects[catalog]=asciiBytes("<< /Type /Catalog /Pages "+pageRoot+" 0 R"+extra+" >>");

  const chunks=[header],offsets=[0];
  let length=header.length;
  function append(piece){chunks.push(piece);length+=piece.length;}
  for(let i=1;i<objects.length;i++){
    offsets[i]=length;
    append(asciiBytes(i+" 0 obj\n"));
    const raw=objects[i];
    if(Array.isArray(raw))raw.forEach(append);
    else append(raw);
    append(asciiBytes("\nendobj\n"));
  }
  const xrefOffset=length;
  append(asciiBytes("xref\n0 "+objects.length+"\n0000000000 65535 f \n"));
  for(let i=1;i<objects.length;i++)append(asciiBytes(String(offsets[i]).padStart(10,"0")+" 00000 n \n"));
  append(asciiBytes("trailer\n<< /Size "+objects.length+" /Root "+catalog+" 0 R >>\nstartxref\n"+
    xrefOffset+"\n%%EOF\n"));
  return concatParts(chunks);
}
