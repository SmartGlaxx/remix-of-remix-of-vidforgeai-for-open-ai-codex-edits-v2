export interface CaptionConfig {
  enabled: boolean;
  fontSize: 28 | 36 | 46;
  fontFamily: "sans" | "serif" | "display";
  placement: "bottom" | "center";
  style: "pill" | "shadow" | "plain";
  burnIn: boolean;
  highlight?: boolean;
}
export const defaultCaptions: CaptionConfig = {enabled:false,fontSize:36,fontFamily:"sans",placement:"bottom",style:"shadow",burnIn:false};
export function drawCaption(ctx:CanvasRenderingContext2D,line:string,p:number,c:CaptionConfig){
  if(!line.trim())return;
  const words=line.trim().split(/\s+/);
  const start=Math.floor(Math.min(words.length-1,Math.floor(p*words.length))/5)*5;
  const text=words.slice(start,start+5).join(" ");
  const y=c.placement==="bottom"?658:360;
  ctx.save();ctx.textAlign="center";
  ctx.font=(c.fontFamily==="display"?"bold ":"")+c.fontSize+"px "+(c.fontFamily==="serif"?"serif":"sans-serif");
  const width=Math.min(1160,ctx.measureText(text).width+36);
  if(c.style==="pill"){ctx.fillStyle="#07121ed9";ctx.beginPath();ctx.roundRect(640-width/2,y-c.fontSize,width,c.fontSize+16,16);ctx.fill();}
  if(c.style==="shadow"){ctx.shadowColor="#000";ctx.shadowBlur=5;ctx.shadowOffsetY=2;}
  const scale=Math.min(1,1124/Math.max(1,ctx.measureText(text).width));
  ctx.translate(640,y);ctx.scale(scale,1);
  ctx.fillStyle="white";ctx.fillText(text,0,0);
  if(c.highlight){
    const active=Math.max(0,Math.min(words.length-1,Math.floor(p*words.length)));
    const prefix=words.slice(start,active).join(" ");
    const offset=ctx.measureText(prefix+(prefix?" ":"")).width-ctx.measureText(text).width/2;
    ctx.textAlign="left";ctx.fillStyle="#4de1b8";
    ctx.fillText(words[active],offset,0);
  }
  ctx.restore();
}
