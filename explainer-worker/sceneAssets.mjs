// One durable operation field protects a bounded batch of billable submissions.
// Save each receipt and its remaining ambiguous requests together, in completion order.
async function runBatch(tasks, scenes, save, operation) {
  const pending = new Set(tasks.filter(task => task.billable).map(task => task.label));
  const marker = () => pending.size ? [...pending].join(", ") : null;
  let checkpoint = Promise.resolve();

  async function dispatch() {
    const results = await Promise.allSettled(tasks.map(async task => {
      const patch = await task.request();
      checkpoint = checkpoint.then(async () => {
        Object.assign(task.scene, patch);
        pending.delete(task.label);
        await save({ scenes, operation: marker() });
      });
      await checkpoint;
    }));
    const failed = results.find(result => result.status === "rejected");
    if (failed) throw failed.reason;
  }

  if (pending.size) await operation(marker(), dispatch);
  else await dispatch();
}

export async function prepareSceneAssets({ scenes, data = false, comic, image, speech, save, operation, wait }) {
  const tasks = [];
  function imageTask(scene, number, secondPanel) {
    return {
      scene, billable: true, label: (secondPanel ? "Panel " : "Image ") + number,
      async request() {
        const { image_url } = await image(scene, secondPanel);
        if (!image_url) throw new Error("Missing illustration for scene " + number);
        return secondPanel ? { endImage: image_url } : { image: image_url };
      },
    };
  }
  function speechTask(scene, number) {
    return {
      scene, billable: !scene.job_id, label: "Voice " + number,
      async request() {
        const result = await speech(scene);
        if (result.audio_url) return { audio: result.audio_url };
        if (!result.job_id) throw new Error("Missing narration for scene " + number);
        return { job_id: result.job_id, endpoint_id: result.endpoint_id ?? scene.endpoint_id };
      },
    };
  }
  for (const [index, scene] of scenes.entries()) {
    if (scene.saved) continue;
    const number = index + 1;
    scene.image ??= scene.image_url;
    if (!scene.image && !(data && scene.chart?.series?.length)) tasks.push(imageTask(scene, number, false));
    if (!scene.audio) tasks.push(speechTask(scene, number));
    if (comic && !scene.endImage) tasks.push(imageTask(scene, number, true));
  }
  async function run(tasks) {
    const concurrency = 4;
    for (let i = 0; i < tasks.length; i += concurrency) {
      await runBatch(tasks.slice(i, i + concurrency), scenes, save, operation);
    }
  }
  await run(tasks);
  for (;;) {
    const polls = scenes.flatMap((scene, i) => scene.saved || scene.audio ? [] : [speechTask(scene, i + 1)]);
    if (!polls.length) return;
    await wait(3000);
    await run(polls);
  }
}
