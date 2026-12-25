import { isPictureUpload, pictureMaxBytes, pictureReferenceLimit, scenePicture } from "./explainerPictures.mjs";

type Storage = {
  from(bucket: string): {
    download(path: string): PromiseLike<{ data: Blob | null }>;
    exists(path: string): PromiseLike<{ data: boolean }>;
    upload(path: string, image: Blob, options: { contentType: string; upsert: boolean }): PromiseLike<{ error: unknown }>;
    createSignedUrl(path: string, seconds: number, options: { download: string }): PromiseLike<{ data: { signedUrl: string } | null; error: unknown }>;
  };
};
type Picture = NonNullable<ReturnType<typeof scenePicture>>;

export async function readExplainerPicture(storage: Storage, picture: Picture) {
  const { data } = await storage.from(picture.bucket).download(picture.path);
  if (!data || !data.size || data.size > pictureMaxBytes) throw new Error("A reference image is missing or exceeds 10 MB.");
  const signature = new Uint8Array(await data.slice(0, 12).arrayBuffer());
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => signature[i] === byte);
  const jpeg = signature[0] === 255 && signature[1] === 216 && signature[2] === 255;
  const webp = [82, 73, 70, 70].every((byte, i) => signature[i] === byte)
    && [87, 69, 66, 80].every((byte, i) => signature[i + 8] === byte);
  if (!png && !jpeg && !webp) throw new Error("Choose a valid PNG, JPG, or WebP reference image.");
  const mime = png ? "image/png" : jpeg ? "image/jpeg" : "image/webp";
  return { image: data.slice(0, data.size, mime), extension: png ? "png" : jpeg ? "jpg" : "webp" };
}

export async function pictureDownloadUrl(storage: Storage, picture: Picture, owner: string, exportId: string, filename: string) {
  const bucket = storage.from("film-media");
  let path = picture.path;
  if (picture.bucket === "visuals") {
    // Older exports point at generated public artwork. Cache an owner-scoped
    // copy of that exact file for the private attachment URL.
    path = `${owner}/${exportId}/picture-${picture.path.split("/").pop()}`;
    if (!(await bucket.exists(path)).data) {
      const { data: image } = await storage.from("visuals").download(picture.path);
      if (!image) throw new Error("The saved picture was not found.");
      const { error } = await bucket.upload(path, image, { contentType: "image/png", upsert: false });
      if (error && !(await bucket.exists(path)).data) throw error;
    }
  }
  const ext = path.split(".").at(-1);
  const { data, error } = await bucket.createSignedUrl(path, 900, { download: filename + "." + ext });
  if (error || !data?.signedUrl) throw new Error("The saved picture could not be downloaded.");
  return data.signedUrl;
}

export async function loadPictureRetake(storage: Storage, baseUrl: string, job: {
  id: string; owner_id: string; scenes?: unknown[] | null;
  edit_request?: { kind?: string; request_id?: string; emotion?: string; reference_path?: string; picture_indices?: number[] } | null;
} | null, requestId: string) {
  const edit = job?.edit_request;
  if (!job || edit?.kind !== "retake" || edit.request_id !== requestId || edit.emotion) {
    throw new Error("Picture replacement request not found.");
  }
  const numbers: number[] = edit.picture_indices ?? [];
  if (!Array.isArray(numbers) || numbers.length + Number(!!edit.reference_path) > pictureReferenceLimit) {
    throw new Error("Too many picture references.");
  }
  const sources: { picture: Picture; label: string }[] = [];
  if (edit.reference_path) {
    if (!isPictureUpload(edit.reference_path, job.owner_id, job.id)) throw new Error("Invalid uploaded reference path.");
    sources.push({ picture: { bucket: "film-media", path: edit.reference_path }, label: "the uploaded subject reference" });
  }
  for (const number of numbers) {
    if (!Number.isSafeInteger(number) || number < 1 || number > (job.scenes?.length ?? 0)) throw new Error("Invalid source scene number.");
    const picture = scenePicture(job.scenes?.[number - 1], job.owner_id, job.id, baseUrl);
    if (!picture) throw new Error(`Scene ${number} has no saved image yet.`);
    sources.push({ picture, label: `@picture${number} (scene ${number})` });
  }
  if (!sources.length) throw new Error("The replacement has no saved picture references.");
  return Promise.all(sources.map(async ({ picture, label }, index) => {
    const { image, extension } = await readExplainerPicture(storage, picture);
    return { image, label, name: `subject-${index + 1}.${extension}` };
  }));
}
