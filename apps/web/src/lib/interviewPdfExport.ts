import {requireSupabase} from "./supabase";
import type {FrozenInterviewPacket,PacketDocument} from "./interviewPackets";
import {
  PACKET_PAGE_HEIGHT,PACKET_PAGE_WIDTH,
  buildRasterPdf,eligiblePacketDocuments,packetPublicFields,packetPublicValue,safePacketFilename
} from "@shared/interview-pdf-core.js";

type DrawingImage=CanvasImageSource & {width:number;height:number};
type LoadedDocument={meta:PacketDocument;image:DrawingImage|null;blob:Blob};

const PAGE_W=PACKET_PAGE_WIDTH, PAGE_H=PACKET_PAGE_HEIGHT;
const COLORS={
  ink:"#20313B", muted:"#5C6E77", navy:"#283F4B", orange:"#A75B16",
  line:"#DDE3E6", paper:"#FFFFFF", warm:"#F9F3E8", background:"#F7F8F9",
  warning:"#8F4D19"
};
function isImage(filename:string,contentType:string) {
  return /^image\/(?:jpeg|png|webp|gif|avif|bmp)$/i.test(contentType) ||
    /\.(?:jpe?g|png|webp|gif|avif|bmp)$/i.test(filename);
}
function isJpegSource(filename:string){return /\.jpe?g$/i.test(filename);}
function sourceWidth(image:DrawingImage){return image.width;}
function sourceHeight(image:DrawingImage){return image.height;}
function fileTitle(meta:PacketDocument){
  const names:Record<string,string>={photo:"Applicant photo",resume:"Ministerial résumé",transcripts:"Transcripts / certificates"};
  return names[meta.kind]||"Supporting document";
}
function fileLabel(doc:PacketDocument) {
  return (doc.filename||doc.kind||"Supporting file").replace(/[<>]/g,"");
}
async function decodeImage(blob:Blob):Promise<DrawingImage> {
  if(typeof createImageBitmap==="function") {
    try {return (await createImageBitmap(blob)) as DrawingImage;}
    catch { /* Safari fallback below */ }
  }
  const url=URL.createObjectURL(blob);
  try {
    return await new Promise<DrawingImage>((resolve,reject)=>{
      const image=new Image();
      image.onload=()=>resolve(image as DrawingImage);
      image.onerror=()=>reject(new Error("Unable to open an image attachment."));
      image.src=url;
    });
  } finally {setTimeout(()=>URL.revokeObjectURL(url),5000);}
}
async function loadSourceDocuments(packet:FrozenInterviewPacket,onProgress?:(s:string)=>void) {
  const sources=eligiblePacketDocuments(packet.snapshot.documents);
  const storage=requireSupabase().storage.from("credentialing-uploads");
  const results:LoadedDocument[]=[];
  for(let i=0;i<sources.length;i++){
    const document=sources[i];
    onProgress?.("Retrieving private documents ("+(i+1)+" of "+sources.length+")…");
    const {data,error}=await storage.download(document.storagePath);
    if(error||!data)throw new Error("Could not include "+fileTitle(document)+". "+
      (error?.message||"The original file is no longer available.")+
      " No partial packet was downloaded.");
    let image:DrawingImage|null=null;
    if(isImage(document.filename,data.type)){
      try {image=await decodeImage(data);}
      catch {image=null;}
    }
    results.push({meta:document,image,blob:data});
  }
  return results;
}
function wrap(ctx:CanvasRenderingContext2D,value:string,width:number) {
  const output:string[]=[];
  for(const paragraph of String(value).replace(/\r/g,"").split("\n")){
    if(paragraph.length===0){output.push("");continue;}
    let line="";
    for(const token of paragraph.split(/\s+/)) {
      const attempt=line?line+" "+token:token;
      if(ctx.measureText(attempt).width<=width){line=attempt;continue;}
      if(line){output.push(line);line="";}
      if(ctx.measureText(token).width<=width){line=token;continue;}
      let chunk="";
      for(const letter of token) {
        if(chunk && ctx.measureText(chunk+letter).width>width){output.push(chunk);chunk=letter;}
        else chunk+=letter;
      }
      line=chunk;
    }
    if(line)output.push(line);
  }
  return output;
}
function printFont(size:number,bold=false) {
  return (bold?"700 ":"400 ")+size+"px Arial, Helvetica, sans-serif";
}
function fit(ctx:CanvasRenderingContext2D,value:string,x:number,y:number,w:number,size:number,color:string,bold=false,lineHeight=size*1.45) {
  ctx.fillStyle=color;ctx.font=printFont(size,bold);ctx.textBaseline="top";
  const lines=wrap(ctx,value,w);
  lines.forEach((line,index)=>ctx.fillText(line,x,y+index*lineHeight));
  return lines.length*lineHeight;
}
function drawFittedImage(ctx:CanvasRenderingContext2D,image:DrawingImage,x:number,y:number,w:number,h:number,crop=false) {
  const iw=sourceWidth(image),ih=sourceHeight(image);
  if(!iw||!ih)return;
  const factor=crop?Math.max(w/iw,h/ih):Math.min(w/iw,h/ih);
  const sw=iw*factor,sh=ih*factor;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x,y,w,h);
  ctx.clip();
  ctx.drawImage(image,x+(w-sw)/2,y+(h-sh)/2,sw,sh);
  ctx.restore();
}
class PacketPainter {
  pages:HTMLCanvasElement[]=[];
  ctx!:CanvasRenderingContext2D;
  y=86;
  version:number;
  name:string;
  region:string;
  constructor(packet:FrozenInterviewPacket) {
    this.version=packet.version;
    this.name=String(packet.snapshot.applicant.name||packet.snapshot.applicant.legalName||"Applicant");
    this.region=String(packet.snapshot.applicant.region||"Region pending");
  }
  newPage(cover=false) {
    const canvas=document.createElement("canvas");
    canvas.width=1224;canvas.height=1584;
    const ctx=canvas.getContext("2d",{alpha:false});
    if(!ctx)throw new Error("This browser cannot create the PDF. Please try another supported browser.");
    ctx.scale(2,2);
    ctx.fillStyle="#FFFFFF";ctx.fillRect(0,0,PAGE_W,PAGE_H);
    this.ctx=ctx;
    this.pages.push(canvas);
    this.y=86;
    if(!cover)this.header();
  }
  header() {
    const ctx=this.ctx;
    ctx.fillStyle=COLORS.navy;ctx.fillRect(44,34,25,3);
    fit(ctx,"OPEN BIBLE CHURCHES  ·  EAST REGION",80,26,390,9,COLORS.navy,true);
    fit(ctx,"CONFIDENTIAL",482,26,95,9,COLORS.orange,true);
    ctx.strokeStyle=COLORS.line;ctx.lineWidth=.8;
    ctx.beginPath();ctx.moveTo(44,57);ctx.lineTo(568,57);ctx.stroke();
  }
  ensure(height:number) {
    if(this.y+height>735)this.newPage();
  }
  title(value:string) {
    this.ensure(71);
    this.y+=10;
    this.y+=fit(this.ctx,value,48,this.y,516,18,COLORS.navy,true,23);
    this.y+=8;
    const ctx=this.ctx;ctx.strokeStyle=COLORS.line;ctx.beginPath();
    ctx.moveTo(48,this.y);ctx.lineTo(563,this.y);ctx.stroke();this.y+=16;
  }
  heading(value:string) {
    this.ensure(58);
    this.y+=10;
    this.y+=fit(this.ctx,value,49,this.y,510,13,COLORS.navy,true,18);
    this.y+=7;
  }
  paragraph(value:string,color=COLORS.ink,size=10.2) {
    if(!value)return;
    this.ctx.font=printFont(size);
    for(const line of wrap(this.ctx,value,510)){
      this.ensure(size*1.45+4);
      this.ctx.fillStyle=color;
      this.ctx.font=printFont(size);
      this.ctx.textBaseline="top";
      this.ctx.fillText(line,50,this.y);
      this.y+=size*1.45;
    }
    this.y+=8;
  }
  field(entry:{label:string;value:string},x=50,width=510) {
    this.ctx.font=printFont(10.7);
    const ls=wrap(this.ctx,entry.value,width-4);
    const min=Math.min(ls.length,2);
    this.ensure(20+min*16+14);
    this.ctx.fillStyle=COLORS.muted;this.ctx.font=printFont(8.1,true);
    this.ctx.fillText(entry.label.toUpperCase(),x,this.y);this.y+=14;
    for(const line of ls){
      this.ensure(19);
      this.ctx.fillStyle=COLORS.ink;this.ctx.font=printFont(10.5);
      this.ctx.fillText(line,x,this.y);this.y+=15.8;
    }
    this.y+=6;
    this.ctx.strokeStyle=COLORS.line;this.ctx.lineWidth=.55;
    this.ctx.beginPath();this.ctx.moveTo(x,this.y);this.ctx.lineTo(x+width-6,this.y);this.ctx.stroke();
    this.y+=9;
  }
  pair(entries:Array<{label:string;value:string}>) {
    // Full-width detail fields keep narrative answers readable.
    for(let i=0;i<entries.length;i++) {
      const entry=entries[i];
      const next=entries[i+1];
      const short=(e:{label:string;value:string})=>
        e.value.length<76&&!e.value.includes("\n")&&e.label.length<39;
      if(next&&short(entry)&&short(next)){
        const ctx=this.ctx,yy=this.y;
        ctx.font=printFont(10.5);
        const lines1=wrap(ctx,entry.value,238).length,lines2=wrap(ctx,next.value,238).length;
        const rowH=32+Math.max(lines1,lines2)*15.8;
        this.ensure(rowH+8);
        const start=this.y;
        const draw=(e:{label:string;value:string},x:number)=>{
          ctx.fillStyle=COLORS.muted;ctx.font=printFont(8,true);
          ctx.fillText(e.label.toUpperCase(),x,start);
          ctx.font=printFont(10.5);ctx.fillStyle=COLORS.ink;
          wrap(ctx,e.value,238).forEach((line,j)=>ctx.fillText(line,x,start+16+j*15.8));
          ctx.strokeStyle=COLORS.line;ctx.lineWidth=.55;ctx.beginPath();
          ctx.moveTo(x,start+rowH-6);ctx.lineTo(x+237,start+rowH-6);ctx.stroke();
        };
        draw(entry,50);draw(next,326);
        this.y=start+rowH+6;
        i++;
      }else this.field(entry);
    }
  }
  sectionFromRecord(label:string,object:unknown) {
    this.title(label);
    const entries=packetPublicFields(object) as Array<{label:string;value:string}>;
    if(entries.length===0)this.paragraph("No submitted details in this packet version.",COLORS.muted);
    else this.pair(entries);
  }
  checklist(packet:FrozenInterviewPacket) {
    this.title("Packet readiness");
    this.paragraph("Snapshot of requirements at the time this version was created. External requirements must still be verified.",COLORS.muted,9.5);
    for(const item of packet.snapshot.readiness){
      const hasNote=Boolean(item.note), height=hasNote?57:43;
      this.ensure(height+4);
      const ctx=this.ctx,x=49,top=this.y;
      ctx.fillStyle=COLORS.background;ctx.fillRect(x,top,513,height);
      ctx.fillStyle=item.complete?COLORS.navy:COLORS.orange;
      ctx.font=printFont(13,true);ctx.fillText(item.tracked===false?"◇":item.complete?"✓":"○",61,top+13);
      fit(ctx,item.label,88,top+10,360,10.5,COLORS.ink,true,13);
      const status=item.tracked===false?"VERIFY":item.complete?"COMPLETE":"MISSING";
      fit(ctx,status,468,top+12,86,8.6,COLORS.muted,true);
      if(hasNote)fit(ctx,String(item.note),88,top+28,467,8.8,COLORS.muted,false,12);
      this.y+=height+6;
    }
  }
  documentList(documents:LoadedDocument[]) {
    this.title("Supporting documents");
    if(!documents.length){this.paragraph("No packet-eligible documents were captured in this version.");return;}
    this.paragraph("The applicant photo appears on the cover. Uploaded images are reproduced in the appendix. PDF and other source files are included as embedded attachments.",COLORS.muted,9.4);
    for(const item of documents)this.field({label:fileTitle(item.meta),value:fileLabel(item.meta)});
  }
  references(rows:Array<Record<string,unknown>>) {
    this.title("References");
    if(!rows?.length){this.paragraph("No submitted references were captured in this packet.",COLORS.muted);return;}
    for(const row of rows){
      this.heading(String(row.recipientName||"Reference"));
      this.paragraph([row.referenceType,row.relationshipCapacity,row.organizationName].filter(Boolean).join(" · "),COLORS.muted,9.5);
      const flags=packetPublicFields(row.flags||{}) as Array<{label:string;value:string}>;
      if(flags.filter(x=>x.value==="Yes").length){
        this.ensure(28);
        this.paragraph("ATTENTION: "+flags.filter(x=>x.value==="Yes").map(x=>x.label).join("; "),COLORS.warning,10);
      }
      this.pair(packetPublicFields(row.answers||{}) as Array<{label:string;value:string}>);
    }
  }
  preparation(packet:FrozenInterviewPacket) {
    this.title("Interview preparation");
    this.paragraph(packet.snapshot.interviewPreparation?.instructions||"Review the packet and note areas needing clarification.");
    for(const focus of packet.snapshot.interviewPreparation?.focusAreas||[])
      this.paragraph("• "+focus,COLORS.ink,10);
    this.heading("Committee notes and questions");
    for(let i=0;i<9;i++){this.ensure(29);this.ctx.strokeStyle=COLORS.line;this.ctx.beginPath();this.ctx.moveTo(50,this.y+18);this.ctx.lineTo(560,this.y+18);this.ctx.stroke();this.y+=29;}
  }
  privacy(packet:FrozenInterviewPacket) {
    this.title("Privacy and source-record boundaries");
    this.paragraph(packet.snapshot.privacy.reason||"Restricted documents remain in protected workflows.");
    for(const item of packet.snapshot.privacy.excluded||[])this.paragraph("• "+item);
    this.paragraph("This is a frozen review copy. Source records remain authoritative.",COLORS.muted);
  }
  cover(packet:FrozenInterviewPacket,photo:DrawingImage|null,brand:DrawingImage|null) {
    const ctx=this.ctx;
    ctx.fillStyle=COLORS.navy;ctx.fillRect(0,0,612,13);
    if(brand){
      drawFittedImage(ctx,brand,46,37,221,57,false);
    } else {
      fit(ctx,"OPEN BIBLE CHURCHES",46,50,340,16,COLORS.navy,true);
      fit(ctx,"EAST REGION",46,73,340,9,COLORS.orange,true);
    }
    ctx.strokeStyle=COLORS.line;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(46,117);ctx.lineTo(565,117);ctx.stroke();
    fit(ctx,"CONFIDENTIAL  ·  PRE-INTERVIEW",48,149,330,10,COLORS.orange,true);
    fit(ctx,"CREDENTIALING",46,192,335,29,COLORS.navy,true,34);
    fit(ctx,"INTERVIEW PACKET",46,230,338,25,COLORS.navy,true,31);
    if(photo) {
      ctx.fillStyle=COLORS.warm;ctx.fillRect(393,155,172,206);
      drawFittedImage(ctx,photo,399,161,160,194,true);
      ctx.strokeStyle=COLORS.line;ctx.lineWidth=2;ctx.strokeRect(393,155,172,206);
      fit(ctx,"APPLICANT PHOTO",403,369,155,8,COLORS.muted,true);
    } else {
      ctx.fillStyle=COLORS.warm;ctx.fillRect(405,173,154,174);
      fit(ctx,"No photo in this",415,244,132,10,COLORS.muted,true);
      fit(ctx,"packet version",415,262,132,10,COLORS.muted);
    }
    ctx.strokeStyle=COLORS.line;ctx.beginPath();ctx.moveTo(47,400);ctx.lineTo(562,400);ctx.stroke();
    const applicant=packet.snapshot.applicant||{};
    fit(ctx,"APPLICANT",47,423,410,9,COLORS.muted,true);
    fit(ctx,String(applicant.legalName||applicant.name||"Applicant"),47,443,510,21,COLORS.navy,true,26);
    fit(ctx,"REGION",47,509,240,9,COLORS.muted,true);
    fit(ctx,String(applicant.region||"Region pending"),47,527,260,13,COLORS.ink,true);
    fit(ctx,"CREDENTIAL",314,509,240,9,COLORS.muted,true);
    fit(ctx,String(applicant.credentialType||"Credentialing"),314,527,236,13,COLORS.ink,true);
    ctx.fillStyle=COLORS.warm;ctx.fillRect(47,605,518,105);
    fit(ctx,"PACKET VERSION",60,621,150,8.5,COLORS.muted,true);
    fit(ctx,String(packet.version),60,641,145,13,COLORS.navy,true);
    fit(ctx,"CREATED",202,621,170,8.5,COLORS.muted,true);
    fit(ctx,new Date(packet.createdAt).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}),202,641,160,11,COLORS.navy,true);
    fit(ctx,"STATUS",401,621,142,8.5,COLORS.muted,true);
    fit(ctx,packet.ready?"Interview-ready":"Review copy",401,641,138,11,COLORS.navy,true);
    fit(ctx,"Prepared for authorized credentialing reviewers only.",47,739,518,9,COLORS.muted);
  }
  addImageAppendix(meta:PacketDocument,image:DrawingImage) {
    this.newPage();
    this.title("Supporting document  ·  "+fileTitle(meta));
    this.paragraph(fileLabel(meta),COLORS.muted,9.2);
    const boxY=this.y+10, boxH=Math.max(130,690-boxY);
    this.ctx.fillStyle=COLORS.background;this.ctx.fillRect(46,boxY,520,boxH);
    drawFittedImage(this.ctx,image,54,boxY+9,504,boxH-18,false);
    this.y=boxY+boxH;
  }
  footer() {
    for(let i=0;i<this.pages.length;i++){
      if(i===0)continue;
      const canvas=this.pages[i];
      const ctx=canvas.getContext("2d");
      if(!ctx)continue;
      ctx.save();
      ctx.scale(2,2);
      ctx.strokeStyle=COLORS.line;ctx.beginPath();ctx.moveTo(46,751);ctx.lineTo(564,751);ctx.stroke();
      fit(ctx,"CONFIDENTIAL · "+this.region,49,763,310,8.2,COLORS.muted);
      fit(ctx,"Version "+this.version+"   ·   Page "+(i+1)+" of "+this.pages.length,414,763,148,8.2,COLORS.muted);
      ctx.restore();
    }
  }
  jpegs() {
    return this.pages.map(page=>{
      const data=page.toDataURL("image/jpeg",.88).split(",")[1];
      const binary=atob(data),bytes=new Uint8Array(binary.length);
      for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
      return {jpeg:bytes,width:page.width,height:page.height};
    });
  }
}
async function brandImage() {
  try {
    const response=await fetch("/brand/obe-east-wordmark.webp",{cache:"force-cache"});
    if(!response.ok)return null;
    return await decodeImage(await response.blob());
  } catch{return null;}
}
export async function createInterviewPacketPdf(packet:FrozenInterviewPacket,onProgress?:(value:string)=>void):Promise<Blob> {
  if(!packet?.snapshot)throw new Error("This frozen packet cannot be downloaded.");
  const docs=await loadSourceDocuments(packet,onProgress);
  onProgress?.("Preparing the interview packet…");
  const painter=new PacketPainter(packet);
  const photos=docs.filter(item=>item.meta.kind==="photo"&&item.image);
  const photo=photos[photos.length-1]?.image||null;
  painter.newPage(true);
  painter.cover(packet,photo,await brandImage());
  painter.newPage();
  painter.checklist(packet);
  painter.sectionFromRecord("Applicant profile",packet.snapshot.applicant);
  painter.sectionFromRecord("Getting Acquainted",packet.snapshot.gettingAcquainted);
  painter.sectionFromRecord("Application for Ministerial Credentials",packet.snapshot.credentialApplication);
  painter.documentList(docs);
  painter.references(packet.snapshot.references);
  painter.sectionFromRecord("Doctrinal assessment",packet.snapshot.doctrine);
  painter.sectionFromRecord("Background check review",packet.snapshot.backgroundCheck);
  painter.sectionFromRecord("Divorce & Remarriage review",packet.snapshot.divorceRemarriage);
  painter.sectionFromRecord("Secular Income Tithe Waiver",packet.snapshot.sitWaiver);
  painter.preparation(packet);
  painter.privacy(packet);
  const embedded:Array<{name:string;bytes:Uint8Array}>=[];
  for(const doc of docs) {
    if(doc.image && doc.meta.kind==="photo")continue;
    if(doc.image) {
      painter.addImageAppendix(doc.meta,doc.image);
    }else{
      // PDF, DOC(X), and browser-unsupported image formats remain embedded in
      // the PDF as their original bytes. They are never omitted silently.
      const label=fileLabel(doc.meta);
      painter.newPage();
      painter.title("Embedded supporting document  ·  "+fileTitle(doc.meta));
      painter.paragraph(label,COLORS.ink,12);
      painter.paragraph("The complete original file is embedded inside this PDF as a supporting attachment. Open this packet in a PDF reader that supports embedded-file attachments (such as Adobe Acrobat) to view the original.",COLORS.muted);
      embedded.push({name:label,bytes:new Uint8Array(await doc.blob.arrayBuffer())});
    }
  }
  painter.footer();
  onProgress?.("Finalizing PDF download…");
  const bytes=buildRasterPdf(painter.jpegs(),embedded);
  for(const item of docs){
    if(item.image&&"close" in item.image) (item.image as ImageBitmap).close();
  }
  return new Blob([bytes as BlobPart],{type:"application/pdf"});
}
export async function downloadInterviewPacketPdf(packet:FrozenInterviewPacket,onProgress?:(value:string)=>void) {
  const blob=await createInterviewPacketPdf(packet,onProgress);
  const url=URL.createObjectURL(blob);
  const anchor=document.createElement("a");
  anchor.href=url;
  anchor.download=safePacketFilename(packet);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
