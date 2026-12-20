import { useEffect, useRef, useState } from "react";
import { dataLooks, type DataLook } from "../../../supabase/functions/_shared/dataLooks";
import { drawChart, type Chart } from "./drawChart";

const sample = (type: Chart["type"], title: string, series: [string, number][], extra: Partial<Chart> = {}): Chart =>
  ({ type, title, cue_phrase: "", series: series.map(([label, value]) => ({ label, value })), ...extra });
const samples: Record<Exclude<DataLook, "mixed">, Chart> = {
  network: sample("network", "Cities on the network", [["Lagos", 9], ["Abuja", 5], ["Kano", 6], ["Ibadan", 4], ["Enugu", 3], ["Jos", 2]]),
  curve: sample("line", "Subscribers over time", [["2001", 1], ["2006", 32], ["2011", 95], ["2016", 154], ["2021", 195]], { unit: "m" }),
  bars: sample("bar", "Lines by operator", [["North", 82], ["West", 61], ["East", 44], ["South", 13]], { unit: "m" }),
  flow: sample("flow", "Where each call goes", [["Voice", 46], ["Data", 38], ["Messages", 16]], { unit: "%" }),
  dots: sample("dots", "Who is online", [["Mobile", 62], ["Fixed", 9], ["Offline", 29]], { unit: "%" }),
  rings: sample("donut", "Share of the market", [["First", 38], ["Second", 27], ["Third", 22], ["Others", 13]], { unit: "%" }),
  counter: sample("metric_counter", "Active lines", [["Lines connected", 222571568]]),
};
const order = Object.keys(samples) as (keyof typeof samples)[];
const draw = 2.4, loop = 4.4;

function Preview({ look, playing }: { look: DataLook; playing: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    // jsdom and very old browsers have no canvas; the card still names the look.
    let pen: CanvasRenderingContext2D | null = null;
    try { pen = canvas.current?.getContext("2d") ?? null; } catch { pen = null; }
    if (!pen) return;
    const paint = (seconds: number) => {
      const turn = Math.floor(seconds / loop), elapsed = seconds - turn * loop;
      const chart = samples[look === "mixed" ? order[turn % order.length] : look];
      pen!.setTransform(.5, 0, 0, .5, 0, 0);
      drawChart(pen!, chart, { progress: Math.min(1, elapsed / draw), setup: 1, elapsed, seconds: draw, effectEnd: draw }, turn, "dark");
    };
    if (!playing || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { paint(draw); return; }
    const began = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      // A frame can be stamped slightly before the effect started.
      paint(Math.max(0, now - began) / 1000);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [look, playing]);
  return <canvas ref={canvas} width={640} height={360} aria-hidden className="aspect-video w-full rounded-lg bg-black"/>;
}

/** The animation look of a Data Animation video; the picked card plays a live sample. */
export function DataLookPicker({ value, onChange }: { value: DataLook; onChange: (look: DataLook) => void }) {
  const [hovered, setHovered] = useState<DataLook | null>(null);
  return <fieldset className="space-y-2">
    <legend className="font-medium">Animation look</legend>
    <p className="text-sm text-muted-foreground">Every scene is drawn as moving diagrams on a dark canvas. Pick how the numbers should move.</p>
    <div role="radiogroup" aria-label="Animation look" className="grid grid-cols-2 gap-3">
      {(Object.keys(dataLooks) as DataLook[]).map(id => {
        const picked = id === value;
        return <button key={id} type="button" role="radio" aria-checked={picked} onClick={() => onChange(id)}
          onPointerEnter={() => setHovered(id)} onPointerLeave={() => setHovered(null)}
          className={`space-y-2 rounded-xl border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${picked ? "border-primary bg-primary/10" : "border-border bg-card hover:border-primary/60"}`}>
          <Preview look={id} playing={picked || hovered === id}/>
          <span className="block px-1"><strong className="block text-sm">{dataLooks[id].name}</strong><span className="block text-xs text-muted-foreground">{dataLooks[id].description}</span></span>
        </button>;
      })}
    </div>
  </fieldset>;
}
