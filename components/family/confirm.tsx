"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** Asks once more before something that can't be undone. */
export function Confirm({ ask, title, yes, no, onYes, children }: { ask: string; title: string; yes: string; no: string; onYes: () => Promise<boolean>; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="line" size="mid" />}>{ask}</DialogTrigger>
      <DialogContent className="gap-6 p-7 text-lg sm:max-w-lg" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="text-3xl leading-tight font-bold">{title}</DialogTitle>
          <DialogDescription className="text-lg">{children}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-3">
          <Button
            size="mid" className="bg-destructive text-white hover:bg-destructive/85" disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onYes();
              setBusy(false);
              setOpen(false);
            }}
          >
            {busy ? "Deleting…" : yes}
          </Button>
          <DialogClose render={<Button size="mid" variant="line" />}>{no}</DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
