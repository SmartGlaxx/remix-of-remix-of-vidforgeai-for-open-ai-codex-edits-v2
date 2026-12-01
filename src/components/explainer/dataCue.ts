// Resolve a spoken phrase against word or phrase subtitles, in scene-local seconds.
export function dataCueSeconds(srt:string, phrase:string):number|undefined {
  const words=(s:string)=>s.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
  const desired=words(phrase);
  if(!desired.length)return;
  const tokens:{word:string;time:number}[]=[];
  for(const block of srt.trim().split(/\r?\n\s*\r?\n/)){
    const m=block.match(/(\d+):(\d+):(\d+)[,.](\d+) --> [^\n]+\n([\s\S]+)/);
    if(!m)continue;
    const time=+m[1]*3600 + +m[2]*60 + +m[3] + Number("0."+m[4]);
    for(const word of words(m[5]))tokens.push({word,time});
  }
  return tokens.find((_,i)=>desired.every((word,j)=>tokens[i+j]?.word===word))?.time;
}
