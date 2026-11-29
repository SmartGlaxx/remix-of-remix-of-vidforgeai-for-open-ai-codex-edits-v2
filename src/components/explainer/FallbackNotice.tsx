export default function FallbackNotice({reason, ready}:{reason?:string; ready:boolean}) {
  if (!reason) return null;
  return <p role="status" className="rounded-xl border border-primary/25 bg-primary/5 p-3 text-sm">{ready ? "Main engine unavailable — generated on the backup engine (LTX-2.3)." : "Main engine unavailable — using the backup engine (LTX-2.3)."} {reason}.</p>;
}
