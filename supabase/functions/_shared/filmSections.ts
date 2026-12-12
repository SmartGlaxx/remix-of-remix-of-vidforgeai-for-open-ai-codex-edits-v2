import type { Assembly } from "./filmWorkflow.ts";
import { NARRATION_FPS } from "./narratedCuts.ts";

// Speed plans have a fixed ten-second slot count. Only read a slot once its
// real directed shot, saved video and scene recording all exist.
export function filmSections(slots: number, count: number): Assembly[] {
  const n = Math.min(slots, count);
  return Array.from({length:n}, (_,i)=>{
    const first=Math.floor(i*slots/n);
    const end=Math.floor((i+1)*slots/n);
    return {key:"section-"+i,state:"pending",indices:Array.from({length:end-first},(_,k)=>first+k)};
  });
}

function pcm(bytes:ArrayBuffer) {
  const v=new DataView(bytes);
  const tag=(offset:number)=>v.getUint32(offset,false);
  if(bytes.byteLength<44 || tag(0)!==0x52494646 || tag(8)!==0x57415645) throw Error("Expected saved WAV narration.");
  let rate=0,channels=0;
  for(let pos=12;pos+8<=bytes.byteLength;) {
    const size=v.getUint32(pos+4,true);
    if(tag(pos)===0x666d7420 && size>=16 && pos+24<=bytes.byteLength) {
      if(v.getUint16(pos+8,true)!==1 || v.getUint16(pos+22,true)!==16) throw Error("Section narration needs PCM16 WAV.");
      rate=v.getUint32(pos+12,true);
      channels=v.getUint16(pos+10,true);
    }
    if(tag(pos)===0x64617461 && rate && channels) {
      const data=new Uint8Array(bytes,pos+8,Math.min(size,bytes.byteLength-pos-8));
      if(!data.length || data.length%(channels*2)) throw Error("Incomplete scene audio.");
      return {rate,channels,data};
    }
    pos+=8+size+size%2;
  }
  throw Error("Saved narration has no readable samples.");
}

// Copy native samples, padding at most a frame per line. No resampling,
// re-synthesis or clipping of the last spoken word.
export function sectionWav(recordings:ArrayBuffer[]) {
  const parts=recordings.map(pcm);
  const {rate,channels}=parts[0];
  const stride=channels*2;
  const frames=parts.map(part=>{
    if (part.rate!==rate || part.channels!==channels) throw Error("Section recordings have different formats.");
    return Math.ceil(part.data.length*NARRATION_FPS/(stride*rate));
  });
  const size=Math.round(frames.reduce((a,b)=>a+b,0)*rate/NARRATION_FPS)*stride;
  const bytes=new Uint8Array(44+size);
  const header=new DataView(bytes.buffer);
  for (const [pos,tag] of [[0,"RIFF"],[8,"WAVEfmt "],[36,"data"]] as const) bytes.set(new TextEncoder().encode(tag),pos);
  for(const [pos,value] of [[4,size+36],[16,16],[24,rate],[28,rate*stride],[40,size]]) header.setUint32(pos,value,true);
  for(const [pos,value] of [[20,1],[22,channels],[32,stride],[34,16]]) header.setUint16(pos,value,true);
  let offset=0;
  parts.forEach((part,i)=>{
    bytes.set(part.data,44+Math.round(offset*rate/NARRATION_FPS)*stride);
    offset+=frames[i];
  });
  return {bytes,frames};
}
