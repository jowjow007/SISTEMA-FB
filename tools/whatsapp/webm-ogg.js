// Converte a gravação do navegador (WebM com áudio Opus, formato do Chrome/Edge) para OGG/Opus,
// que é o formato exigido pelo WhatsApp para mensagem de voz. Só troca o "envelope": os pacotes
// de áudio são os mesmos, sem recodificar. Sem dependências; funciona no navegador e no Node.
const MASTER=new Set([0x18538067,0x1F43B675,0x1654AE6B,0xAE,0xA0,0xE1,0x1549A966]);
function vint(b,p,keepMarker){
 const first=b[p];if(first===undefined)throw new Error('WebM truncado');
 let len=1,mask=0x80;while(len<=8&&!(first&mask)){mask>>=1;len++;}
 if(len>8)throw new Error('WebM inválido');
 let v=keepMarker?first:first&(mask-1),allOnes=(first&(mask-1))===mask-1;
 for(let i=1;i<len;i++){const x=b[p+i];if(x===undefined)throw new Error('WebM truncado');v=v*256+x;if(x!==0xFF)allOnes=false;}
 return {v,len,unknown:allOnes};
}
function opusSamples(pkt){
 if(!pkt.length)return 0;
 const toc=pkt[0],cfg=toc>>3;
 const ms=cfg<12?[10,20,40,60][cfg%4]:cfg<16?[10,20][cfg%2]:[2.5,5,10,20][cfg%4];
 const c=toc&3,frames=c===0?1:c<3?2:(pkt[1]&0x3F);
 return Math.round(frames*ms*48);
}
export function parseWebmOpus(buf){
 const b=new Uint8Array(buf);let p=0,codec='',priv=null,channels=1,track=null,delay=0;const packets=[];
 while(p<b.length){
  const id=vint(b,p,true);p+=id.len;const size=vint(b,p,false);p+=size.len;
  if(MASTER.has(id.v))continue; // entra no elemento (inclusive tamanho desconhecido do Chrome)
  if(size.unknown)throw new Error('WebM inválido');
  const end=p+size.v,data=b.subarray(p,Math.min(end,b.length));
  if(id.v===0x86)codec=new TextDecoder().decode(data);
  else if(id.v===0x63A2)priv=data.slice();
  else if(id.v===0x9F)channels=data[0]||1;
  else if(id.v===0xD7&&track===null)track=data.reduce((a,x)=>a*256+x,0);
  else if(id.v===0x56AA)delay=data.reduce((a,x)=>a*256+x,0);
  else if(id.v===0xA3||id.v===0xA1){
   const t=vint(data,0,false);
   const flags=data[t.len+2];
   if(flags&0x06)throw new Error('WebM com lacing não suportado');
   if(track===null||t.v===track)packets.push(data.slice(t.len+3));
  }
  p=end;
 }
 if(codec&&codec!=='A_OPUS')throw new Error('A gravação não está em Opus');
 if(!packets.length)throw new Error('Gravação vazia');
 return {packets,priv,channels,preSkip:delay?Math.round(delay*48000/1e9):312};
}
const CRC=(()=>{const t=new Uint32Array(256);for(let i=0;i<256;i++){let r=i<<24;for(let k=0;k<8;k++)r=r&0x80000000?(r<<1)^0x04C11DB7:r<<1;t[i]=r>>>0;}return t;})();
function crc(bytes){let c=0;for(const x of bytes)c=((c<<8)^CRC[((c>>>24)^x)&0xFF])>>>0;return c;}
function page(packets,granule,serial,seq,flags){
 const lace=[];for(const pk of packets){let n=pk.length;while(n>=255){lace.push(255);n-=255;}lace.push(n);}
 const body=packets.reduce((a,x)=>a+x.length,0),out=new Uint8Array(27+lace.length+body),v=new DataView(out.buffer);
 out.set([0x4F,0x67,0x67,0x53,0,flags]);
 v.setUint32(6,granule%0x100000000,true);v.setUint32(10,Math.floor(granule/0x100000000),true);
 v.setUint32(14,serial,true);v.setUint32(18,seq,true);out[26]=lace.length;out.set(lace,27);
 let o=27+lace.length;for(const pk of packets){out.set(pk,o);o+=pk.length;}
 v.setUint32(22,crc(out),true);return out;
}
export function webmToOgg(buf,serial=0x46425341){
 const {packets,priv,channels,preSkip}=parseWebmOpus(buf);
 let head=priv&&priv.length>=19&&new TextDecoder().decode(priv.subarray(0,8))==='OpusHead'?priv:null;
 if(!head){head=new Uint8Array(19);const v=new DataView(head.buffer);head.set(new TextEncoder().encode('OpusHead'));head[8]=1;head[9]=channels;v.setUint16(10,preSkip,true);v.setUint32(12,48000,true);}
 const vendor=new TextEncoder().encode('FB SAC'),tags=new Uint8Array(8+4+vendor.length+4),tv=new DataView(tags.buffer);
 tags.set(new TextEncoder().encode('OpusTags'));tv.setUint32(8,vendor.length,true);tags.set(vendor,12);
 const pages=[page([head],0,serial,0,0x02),page([tags],0,serial,1,0)];
 let seq=2,granule=0,group=[],segs=0;
 const flush=last=>{if(!group.length)return;pages.push(page(group,granule,serial,seq++,last?0x04:0));group=[];segs=0;};
 packets.forEach((pk,i)=>{
  const need=Math.floor(pk.length/255)+1;
  if(segs+need>255||group.length>=50)flush(false);
  group.push(pk);segs+=need;granule+=opusSamples(pk);
  if(i===packets.length-1)flush(true);
 });
 const total=pages.reduce((a,x)=>a+x.length,0),out=new Uint8Array(total);let o=0;for(const pg of pages){out.set(pg,o);o+=pg.length;}
 return out;
}
