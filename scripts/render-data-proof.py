"""Run from repository root with FFmpeg (flite), @napi-rs/canvas and esbuild."""
import json, subprocess, sys, tempfile
from pathlib import Path

from contextlib import ExitStack

beats = json.loads(Path("src/test/fixtures/dataInterest.json").read_text())
output = Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as tmp, ExitStack() as stack:
    d = Path(tmp)
    def run(*args):
        subprocess.run(args, check=True)
    run("node_modules/.bin/esbuild","src/components/explainer/drawChart.ts","--bundle","--format=cjs","--outfile="+str(d/"chart.js"))
    history = []
    for i,beat in enumerate(beats):
        duration = beat["end"]-beat["start"]
        wav = bytearray()
        cue = 0
        for j,line in enumerate(beat["speech"]):
            if j: cue = len(wav)/32000
            (d/"line").write_text(line)
            run("ffmpeg","-loglevel","error","-y","-f","lavfi","-i","flite=textfile="+str(d/"line")+":voice=slt","-af","atempo=1.12","-ar","16000","-f","s16le",str(d/"voice"))
            wav.extend((d/"voice").read_bytes())
        if len(wav)>duration*32000: raise ValueError("Narration exceeds beat "+str(i))
        (d/"audio").write_bytes(wav.ljust(duration*32000,b'\0'))
        proc = subprocess.Popen(["ffmpeg","-loglevel","error","-y","-f","image2pipe","-framerate","30","-i","-","-f","s16le","-ar","16000","-ac","1","-i",str(d/"audio"),"-c:v","libx264","-preset","veryfast","-pix_fmt","yuv420p","-c:a","aac",str(d/f"{i}.mp4")],stdin=subprocess.PIPE)
        script = """
        const {createCanvas}=require('@napi-rs/canvas');
        const {drawOperations}=require(process.argv[1]);
        const [history,beat,cue,speechEnd]=JSON.parse(process.argv[2]);
        const canvas=createCanvas(1280,720), c=canvas.getContext('2d');
        for(let n=0;n<(beat.end-beat.start)*30;n++){
          const t=n/30;
          drawOperations(c,history,beat.operations,Math.max(0,Math.min(1,(t-cue)/1.2)),'$');
          const caption=t<speechEnd?beat.speech[cue && t>=cue?1:0]:'';
          c.save();c.fillStyle='#dde9ee'; c.textAlign='center'; c.font='26px sans-serif';
          c.fillText(caption,640,663,1180);c.restore();
          require('node:fs').writeFileSync(1,canvas.toBuffer('image/jpeg'));
        }
        """
        subprocess.run(["node","-e",script,str(d/"chart.js"),json.dumps([history,beat,cue,len(wav)/32000])],stdout=proc.stdin,check=True)
        proc.stdin.close()
        if proc.wait(): raise RuntimeError("encode failed")
        history.extend(beat["operations"])
    (d/"clips").write_text("".join(f"file '{i}.mp4'\n" for i in range(len(beats))))
    run("ffmpeg","-loglevel","error","-y","-f","concat","-safe","0","-i",str(d/"clips"),"-c:v","copy","-c:a","aac","-t","30","-movflags","+faststart",str(output))
