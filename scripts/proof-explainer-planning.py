"""Offline smoke test of the shipped browser renderer, using original geometric test plates.
Requires Playwright (Python), Chromium and FFmpeg. Run from the repository root.
"""
import base64
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

out = Path(sys.argv[1]).resolve()
out.mkdir(parents=True, exist_ok=True)
formats = {"illustrated":"inspect","whiteboard":"trace_down","comic":"discovery","silhouette":"negative_space",
           "papercut":"paper_slide","motiongraphics":"connect","data":"evidence","kinetic":"phrase_reveal","maps":"route_trace","scientific":"assemble","parallax":"push_depth"}

def plate(light):
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720">
    <rect width="1280" height="720" fill="#506c83"/><circle cx="970" cy="136" r="57" fill="#f0d7a8"/>
    <path fill="#293e50" d="M0 465Q220 410 430 478T900 460T1280 450V720H0Z"/>
    <path fill="#172530" d="M0 580L270 495L590 530L800 630L1280 655V720H0Z"/>
    <path fill="#f2dfbb" d="M310 490L338 245H392L425 502Z"/>
    <path fill="#ab614a" d="M327 342H402L410 404H320Z"/>
    <path fill="#25333d" d="M321 243V235H405V243ZM319 190L363 152L407 190Z"/>
    <rect x="340" y="190" width="50" height="45" fill="{light}"/></svg>'''
    return "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    bundle=Path(tmp)/"bundle.js"
    subprocess.run(["node_modules/.bin/esbuild","src/components/explainer/renderFilm.ts","--bundle","--global-name=Studio","--outfile="+str(bundle)],check=True)
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--autoplay-policy=no-user-gesture-required"])
    for fmt, treatment in formats.items():
        page=browser.new_page()
        page.add_script_tag(path=str(bundle))
        scene=dict(line="",label="Signal",image=plate("#fff29a"),direction=dict(purpose="Find the signal",
            subject="lamp",location="harbour",before="dark",after="lit",treatment=treatment,
            focus=[.285,.30],destination=[.76,.18],sound="silence",seconds=2))
        if fmt=="comic": scene.update(image=plate("#1f2938"),endImage=plate("#fff29a"))
        if fmt=="scientific": scene["technical"]={"title":"Wind turbine","parts":[{"id":"blade","label":"Blade","shape":"blade","x":.3,"y":.4},{"id":"shaft","label":"Shaft","shape":"pipe","x":.65,"y":.4}],"links":[{"from":"blade","to":"shaft"}]}
        if fmt=="parallax": scene["depth"]={"planes":[{"kind":"ridge","color":"#294956","height":.3,"offset":.2},{"kind":"foliage","color":"#152e39","height":.55,"offset":.4}]}
        if fmt=="kinetic": scene.update(line="Find the signal",typography={"text":"Find the signal"})
        if fmt=="maps": scene["map"]={"kind":"route","points":[{"label":"Pier","x":.2,"y":.5},{"label":"Light","x":.65,"y":.3}]}
        if fmt=="data": scene["chart"]=dict(type="comparison",title="Signals counted",cue_phrase="",series=[dict(label="West",value=4),dict(label="East",value=6)])
        encoded=page.evaluate("""async ([s,f])=>{
          const blob=await Studio.renderFilm([s],()=>{},new AbortController().signal,f,2,{enabled:false});
          return new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(';base64,')[1]);r.readAsDataURL(blob)});
        }""",[scene,fmt])
        raw=Path(tmp)/"raw";raw.write_bytes(base64.b64decode(encoded))
        file=out/(fmt+".mp4")
        subprocess.run(["ffmpeg","-loglevel","error","-y","-i",str(raw),"-c:v","libx264","-pix_fmt","yuv420p","-c:a","aac",str(file)],check=True)
        probe=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(file)]))
        assert {s["codec_type"] for s in probe["streams"]}=={"audio","video"}
        page.close()
    browser.close()
