// Persist submission intent before invoking the billable service.
export async function prepareMusic(job, {save, invoke, wait, operation, now=Date.now}) {
  if (!job.music_config?.enabled || job.music_url) return;
  try {
    if (!job.music_attempted) {
      job.music_attempted = true;
      await save({music_attempted:true});
      const result = await operation("Generating background music", () => invoke("generate-music", {
        prompt:job.music_brief || "Very quiet sparse instrumental ambience beneath narration, no vocals.",
        duration:Math.min(job.seconds,47),
      }));
      job.music_job_id=result.job_id;
      job.music_url=result.audio_url;
      await save({music_job_id:job.music_job_id,...(job.music_url?{music_url:job.music_url}:{}),operation:null});
    }
    const deadline=now()+180000;
    while(job.music_job_id && !job.music_url && now()<deadline){
      await wait(5000);
      const result=await invoke("generate-music",{job_id:job.music_job_id});
      job.music_url=result.audio_url;
      await save({...(job.music_url?{music_url:job.music_url}:{}),progress:"Preparing background music"});
    }
    if(!job.music_url)throw new Error("Music unavailable; delivering narration only.");
  }catch(error){
    await save({operation:null,music_note:String(error.message).slice(0,450)});
  }
}
