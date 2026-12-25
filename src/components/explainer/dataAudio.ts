import { barWindows } from "./chartMath";
import type { planDataCue } from "./dataCue";
import type { Chart } from "./drawChart";

type Timeline = ReturnType<typeof planDataCue>;
export function chartSoundEvents(chart: Chart, timeline: Timeline) {
  const span = timeline.cueEnd - timeline.cueStart;
  if (chart.type === "metric_counter" || chart.type === "donut") {
    const count = Math.min(8, Math.max(1, Math.floor(span / .055)));
    return Array.from({ length: count }, (_, i) => ({
      kind: "tally" as const, time: timeline.cueStart + span * .82 * (i / count) ** 1.7,
    }));
  }
  if (chart.type === "bar" || chart.type === "comparison") {
    return barWindows(chart.series.length, span).filter((_, i) => chart.series[i].value !== 0).map(({ end }) => ({
      kind: "apex" as const, time: timeline.cueStart + end,
    }));
  }
  return [];
}

export function chartFoley(ctx: Pick<BaseAudioContext, "createBuffer">, chart: Chart, timeline: Timeline) {
  const events = chartSoundEvents(chart, timeline);
  if (!events.length) return;
  const rate = 16000, tail = .15;
  const length = Math.min(timeline.duration, events[events.length - 1].time + tail);
  const buffer = ctx.createBuffer(1, Math.ceil(length * rate), rate);
  const samples = buffer.getChannelData(0);
  let noise = 2181;
  for (const { kind, time } of events) {
    const click = kind === "tally", offset = Math.round(time * rate);
    const frames = Math.min(samples.length - offset, Math.ceil((click ? .023 : .105) * rate));
    const volume = time < timeline.speechEnd ? .36 : 1;
    let lowPass = 0;
    for (let i = 0; i < frames; i++) {
      const t = i / rate, attack = Math.min(1, i / 24);
      noise = Math.imul(noise, 1664525) + 1013904223 | 0;
      const random = noise / 2147483648;
      lowPass += .08 * (random - lowPass);
      const tone = click
        ? (.55 * Math.sin(t * 19000) + .45 * random) * Math.exp(-t * 245) * .018
        : (.74 * Math.sin(t * 670) + .26 * lowPass) * Math.exp(-t * 59) * .024;
      samples[offset + i] += volume * attack * tone;
    }
  }
  return buffer;
}
