import { useEffect, useId, useRef, useState } from "react";
import { ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { pictureMaxBytes, pictureNumbers, pictureProblem, pictureReferenceLimit, pictureTypes } from "../../../supabase/functions/_shared/explainerPictures.mjs";

type Picture = { bucket: string; path: string };
type Source = { label: string; picture?: Picture };

export default function ExplainerPictureRetake({ scenes, disabled, allowReferences, onRetake }: {
  scenes: Source[];
  disabled?: string;
  allowReferences: boolean;
  onRetake: (prompt: string, reference: File | null) => void;
}) {
  const [instruction, setInstruction] = useState("");
  const [mention, setMention] = useState<{ start: number; end: number; digits: string }>();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [fileError, setFileError] = useState("");
  const [privateThumbnails, setPrivateThumbnails] = useState<Record<string, string>>({});
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const blockedId = useId();
  const numbers = pictureNumbers(instruction);
  const problems = numbers.length && !allowReferences ? ["This scene does not use a replaceable image."] :
    numbers.map(number => pictureProblem(number, scenes.length, !!scenes[number - 1]?.picture)).filter(Boolean);
  const overLimit = numbers.length + Number(!!file) > pictureReferenceLimit;
  const reason = disabled ?? problems[0] ?? (overLimit ? `Choose up to ${pictureReferenceLimit} references at a time, including the upload.` : undefined);
  const suggestions = mention && !disabled && allowReferences
    ? scenes.map((scene, index) => ({ ...scene, number: index + 1 }))
      .filter(scene => String(scene.number).startsWith(mention.digits))
    : [];
  const shown = suggestions.slice(0, 12);
  const privatePaths = JSON.stringify(shown.flatMap(scene => scene.picture?.bucket === "film-media" ? [scene.picture.path] : []));

  useEffect(() => {
    const url = file && typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : "";
    setPreview(url);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [file]);

  useEffect(() => {
    const paths: string[] = JSON.parse(privatePaths);
    if (!paths.length) return;
    let live = true;
    void supabase.storage.from("film-media").createSignedUrls(paths, 900).then(({ data }) => {
      if (live && data) setPrivateThumbnails(Object.fromEntries(data.flatMap(item => item.path && item.signedUrl ? [[item.path, item.signedUrl]] : [])));
    });
    return () => { live = false; };
  }, [privatePaths]);

  function updateMention(value: string, caret: number) {
    if (!allowReferences) return;
    const match = value.slice(0, caret).match(/@([a-z]*)(\d*)$/i);
    if (!match || !"picture".startsWith(match[1].toLowerCase())) { setMention(undefined); return; }
    const suffix = value.slice(caret).match(/^[a-z\d]*/i)?.[0] ?? "";
    setMention({ start: caret - match[0].length, end: caret + suffix.length, digits: match[2] });
  }

  function choose(number: number) {
    if (!mention) return;
    const tag = `@picture${number} `;
    const updated = instruction.slice(0, mention.start) + tag + instruction.slice(mention.end).trimStart();
    if (updated.length > 600) return;
    setInstruction(updated);
    setMention(undefined);
    input.current?.focus();
    const caret = mention.start + tag.length;
    requestAnimationFrame(() => input.current?.setSelectionRange(caret, caret));
  }

  function pick(candidate?: File) {
    if (!candidate) return;
    if (!Object.prototype.hasOwnProperty.call(pictureTypes, candidate.type)) {
      setFileError("Choose a PNG, JPG, or WebP image.");
      return;
    }
    if (!candidate.size || candidate.size > pictureMaxBytes) {
      setFileError("Choose an image under 10 MB.");
      return;
    }
    setFileError("");
    setFile(candidate);
  }

  function thumbnail(picture?: Picture) {
    if (!picture) return;
    return picture.bucket === "visuals"
      ? supabase.storage.from("visuals").getPublicUrl(picture.path).data.publicUrl
      : privateThumbnails[picture.path];
  }

  return <div className="space-y-3 rounded-lg bg-muted/30 p-3">
    <h6 className="text-sm font-semibold">Picture</h6>
    <label className="block text-sm font-medium">Direction for the replacement
      <Input ref={input} value={instruction} maxLength={600} disabled={!!disabled} aria-describedby={hintId}
        onChange={event => {
          setInstruction(event.target.value);
          updateMention(event.target.value, event.target.selectionStart ?? event.target.value.length);
        }}
        onClick={event => updateMention(event.currentTarget.value, event.currentTarget.selectionStart ?? instruction.length)}
        onKeyDown={event => {
          if (event.key === "Escape" && mention) { event.stopPropagation(); setMention(undefined); }
          if (event.key === "Enter" && mention) {
            const first = shown.find(scene => scene.picture);
            if (first) { event.preventDefault(); choose(first.number); }
          }
        }}
        placeholder={allowReferences ? "Put the person from @picture5 by the window" : "Describe how to change the visual treatment"}/>
    </label>
    <p id={hintId} className="text-xs text-muted-foreground">{allowReferences
      ? "Upload a reference for a specific person or object, or type @picture5 to borrow a subject or layout from scene 5. Your video’s style still applies."
      : "This scene uses generated graphics and cannot take picture references."}</p>
    {mention && !disabled && <div role="group" aria-label="Picture references" className="max-h-56 space-y-1 overflow-y-auto rounded-md border bg-background p-1">
      {!shown.length && <p className="p-2 text-xs text-muted-foreground">No scenes match that number.</p>}
      {shown.map(scene => {
        const image = thumbnail(scene.picture);
        return <button key={scene.number} type="button" disabled={!scene.picture}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(scene.number)}
          className="flex w-full items-center gap-2 rounded p-1 text-left text-sm hover:bg-muted disabled:opacity-60">
          {image ? <img src={image} alt="" loading="lazy" className="aspect-video w-12 rounded object-cover"/>
            : <ImageIcon aria-hidden className="mx-3 size-5 shrink-0 text-muted-foreground"/>}
          <span><strong>Scene {scene.number}</strong> · {scene.label}{!scene.picture && " · No saved image"}</span>
        </button>;
      })}
      {suggestions.length > shown.length && <p className="p-1 text-xs text-muted-foreground">Type a scene number to narrow the list.</p>}
    </div>}
    {!!numbers.length && <ul aria-label="Selected picture references" className="flex flex-wrap gap-1">
      {numbers.map(number => <li key={number} className="ws-mono rounded-full border px-2 py-1 text-xs">
        @picture{number}{scenes[number - 1]?.picture && ` · ${scenes[number - 1].label}`}
      </li>)}
    </ul>}
    {!!problems.length && <p role="alert" className="text-xs text-destructive">{problems.join(" ")}</p>}
    {allowReferences && <><label className="block text-sm font-medium">Upload reference image
      <input type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" disabled={!!disabled}
        className="mt-1 block w-full text-xs file:mr-2 file:rounded file:border-0 file:bg-muted file:px-2 file:py-1"
        onChange={event => { pick(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
    </label>
    {file && <div className="flex items-center gap-2 rounded-md border p-2">
      {preview && <img src={preview} alt="Uploaded reference preview" className="size-10 rounded object-cover"/>}
      <span className="min-w-0 flex-1 truncate text-xs">{file.name}</span>
      <Button type="button" size="sm" variant="ghost" disabled={!!disabled} onClick={() => { setFile(null); setFileError(""); }}>Remove</Button>
    </div>}
    {fileError && <p role="alert" className="text-xs text-destructive">{fileError}</p>}</>}
    <Button variant="outline" disabled={!!reason} aria-describedby={reason ? blockedId : undefined}
      onClick={() => onRetake(instruction.trim() || "Create a distinct visual take of this scene", file)}>Regenerate this scene</Button>
    <p id={blockedId} className="text-xs text-muted-foreground">{reason ?? (allowReferences ? "PNG, JPG or WebP up to 10 MB. Use up to three references total. Picture retakes keep the saved narration and may use image credits." : "Regeneration keeps the saved narration.")}</p>
  </div>;
}
