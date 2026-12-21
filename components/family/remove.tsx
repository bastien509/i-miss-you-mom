"use client";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api, type FamilyMemorial } from "@/lib/api";
import { Panel, useAction } from "./shared";

export function Remove({ m, onGone }: { m: FamilyMemorial; onGone: () => void }) {
  const a = useAction();
  const remove = () =>
    a.run(async () => {
      await api(`/m/${m.id}`, { method: "DELETE" });
      onGone();
    });
  return (
    <Panel id="remove" title="Let it go" intro={<p>You can delete everything whenever you are ready. There is no wrong time.</p>}>
      <Dialog>
        <DialogTrigger render={<Button variant="line" size="big" />}>
          <Trash2 /> Delete her page
        </DialogTrigger>
        <DialogContent className="gap-6 p-7 text-lg sm:max-w-lg" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle className="text-3xl leading-tight font-bold">Delete everything?</DialogTitle>
            <DialogDescription className="text-lg">
              Her voice copy, the photos and every memory will be deleted. This can&apos;t be undone. {m.twilio ? "Your Twilio number goes back to what it did before. " : ""}Your own files stay with you.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-3">
            <Button size="mid" className="bg-destructive text-white hover:bg-destructive/85" disabled={a.busy} onClick={() => void remove()}>{a.busy ? "Deleting…" : "Delete everything"}</Button>
            <DialogClose render={<Button size="mid" variant="line" />}>Keep her page</DialogClose>
          </div>
          {a.line}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
