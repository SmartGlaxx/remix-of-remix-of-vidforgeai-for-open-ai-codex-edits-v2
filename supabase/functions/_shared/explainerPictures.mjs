// Shared by the editor, the authenticated edit endpoint and the export worker.
export const pictureMaxBytes = 10_000_000;
export const pictureReferenceLimit = 3;
export const pictureTypes = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const guid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
export const pictureUuid = new RegExp(`^${guid}$`, "i");
const uploadedImage = new RegExp(`^ref-${guid}\\.(png|jpg|jpeg|webp)$`, "i");
const generatedImage = new RegExp(`^generated/\\d+-${guid}\\.png$`, "i");
const savedImage = /^[a-z0-9_-]+\.(png|jpg|jpeg|webp)$/i;

export function isPictureUpload(path, owner, exportId) {
  const prefix = `${owner}/${exportId}/`;
  return typeof path === "string" && path.startsWith(prefix) && uploadedImage.test(path.slice(prefix.length));
}

export function scenePicture(scene, owner, exportId, baseUrl) {
  const prefix = `${owner}/${exportId}/`;
  const storage = baseUrl?.replace(/\/$/, "") + "/storage/v1/object/";
  for (const value of [scene?.image, scene?.image_url, scene?.image_path]) {
    if (typeof value !== "string") continue;
    if (value.startsWith(prefix) && savedImage.test(value.slice(prefix.length))) {
      return { bucket: "film-media", path: value };
    }
    if (!baseUrl || !value.startsWith(storage)) continue;
    const route = value.slice(storage.length).split(/[?#]/, 1)[0];
    const publicPrefix = "public/visuals/";
    if (route.startsWith(publicPrefix) && generatedImage.test(route.slice(publicPrefix.length))) {
      return { bucket: "visuals", path: route.slice(publicPrefix.length) };
    }
    for (const access of ["sign", "authenticated", "public"]) {
      const scoped = access + "/film-media/" + prefix;
      if (route.startsWith(scoped) && savedImage.test(route.slice(scoped.length))) {
        return { bucket: "film-media", path: route.slice((access + "/film-media/").length) };
      }
    }
  }
}

export function normalizePictureMentions(prompt) {
  return prompt.replace(/@picture(\d+)\b/gi, (_, number) => `@picture${Number(number)}`);
}

export function pictureNumbers(prompt) {
  return [...new Set(Array.from(prompt.matchAll(/@picture(\d+)\b/gi), match => Number(match[1])))];
}

export function pictureProblem(number, count, hasPicture) {
  if (!Number.isSafeInteger(number) || number < 1 || number > count) return `@picture${number} is out of range. Choose scene 1–${count}.`;
  if (!hasPicture) return `Scene ${number} has no saved image yet.`;
}

export function supportsPictureReferences(scene, format) {
  return !scene?.technical && !(format === "data" && scene?.chart && scene.presentation?.family !== "illustration");
}

export function pictureRetakeRequest(job, edit) {
  if (!edit.reference_path && !edit.picture_indices?.length) return {};
  for (const number of edit.picture_indices ?? []) {
    const source = job.scenes?.[number - 1];
    if (!source || ![source.image, source.image_url, source.image_path].some(value => typeof value === "string" && value.trim())) {
      throw new Error(`Scene ${number} has no saved image yet.`);
    }
  }
  // The private files are opened by the authenticated image endpoint using
  // the saved edit, so the worker passes only the identity of that edit.
  return { picture_retake: { export_id: job.id, request_id: edit.request_id } };
}
