import { lazy, Suspense, useId } from "react";
import { Images } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { characterImageStyle, type CharacterImageStyleId } from "../../../supabase/functions/_shared/characterImageStyles";

const CharacterImageStyleGallery = lazy(() => import("./CharacterImageStyleGallery"));

export default function CharacterImageStylePicker({ value, disabled, allowAuto = true, styles, onChange }: {
  value?: CharacterImageStyleId;
  disabled?: boolean;
  allowAuto?: boolean;
  styles?: readonly CharacterImageStyleId[];
  onChange: (value?: CharacterImageStyleId) => void;
}) {
  const id = useId();
  const selected = characterImageStyle(value);
  return <Dialog>
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">Image style</label>
      <DialogTrigger asChild>
        <Button id={id} type="button" variant="outline" disabled={disabled} className="flex w-full justify-start gap-2">
          <Images aria-hidden="true" className="h-4 w-4" />
          {selected?.name ?? "Auto · Follow the prompt"}
        </Button>
      </DialogTrigger>
    </div>
    <DialogContent className="max-h-[88dvh] w-[calc(100%-1.5rem)] max-w-5xl grid-rows-[auto_auto_minmax(0,1fr)] sm:p-5">
      <DialogHeader>
        <DialogTitle>{styles ? "Choose an image type" : "Character image styles"}</DialogTitle>
        <DialogDescription>The sample guides how each shot is drawn. Your prompt determines the characters, setting, and action.</DialogDescription>
      </DialogHeader>
      {allowAuto && <DialogClose asChild>
        <Button type="button" variant="outline" size="sm" aria-pressed={!value} onClick={() => onChange(undefined)} className="justify-self-start">
          Auto · Follow the prompt
        </Button>
      </DialogClose>}
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading style previews…</p>}>
        <CharacterImageStyleGallery styles={styles} value={value} onChange={onChange} />
      </Suspense>
    </DialogContent>
  </Dialog>;
}
