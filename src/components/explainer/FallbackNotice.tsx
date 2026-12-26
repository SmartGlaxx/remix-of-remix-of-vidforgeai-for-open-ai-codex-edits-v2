export default function FallbackNotice({reason, ready}:{reason?:string; ready:boolean}) {
  if (!reason) return null;
  return <p role="status" className="rounded-xl border border-primary/25 bg-primary/5 p-3 text-sm">{ready ? "This saved video used a previous engine." : "This attempt was started on a previous engine."}</p>;
}
