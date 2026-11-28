export default function FallbackNotice({reason, ready}:{reason?:string; ready:boolean}) {
  if (!reason) return null;
  return <p role="status" className="rounded-xl border border-primary/25 bg-primary/5 p-3 text-sm">{ready ? "Replicate was unavailable, so this was generated with your LTX engine instead." : "Replicate was unavailable. This take switched to your LTX engine."} {reason}.</p>;
}
