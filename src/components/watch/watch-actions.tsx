"use client";

import { Bell, Bookmark, Columns3, Watch as WatchIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { addToWatchlist } from "@/app/actions/watchlist";
import { createAlert } from "@/app/actions/alerts";
import { saveCollectionItem } from "@/app/actions/collection";
import { Field, NativeSelect, TextArea, TextInput } from "@/components/forms/fields";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { CONDITIONS } from "@/lib/domain/types";
import { humanize } from "@/lib/format";
import { addToCompare } from "@/lib/compare-store";
import { cn } from "@/lib/utils";
import { ActionForm } from "./action-form";
import { AlertFields } from "./alert-fields";

interface Props {
  watchId: string;
  watchSlug: string;
  watchName: string;
  lowestPrice: number | null;
  signedIn: boolean;
  authAvailable: boolean;
  watchlists: Array<{ id: string; name: string }>;
}

export function WatchActions(p: Props) {
  const router = useRouter();
  const [open, setOpen] = useState<null | "watchlist" | "alert" | "collection">(null);
  const close = () => setOpen(null);

  const compare = (
    <Button
      variant="outline"
      onClick={() => {
        addToCompare(p.watchSlug);
        router.push("/compare");
      }}
    >
      <Columns3 className="size-4" /> Compare
    </Button>
  );

  if (!p.signedIn) {
    const href = `/login?next=${encodeURIComponent(`/watches/${p.watchSlug}`)}`;
    return (
      <div className="flex flex-wrap gap-2">
        <Link href={href} className={cn(buttonVariants())}><Bookmark className="size-4" /> Save to watchlist</Link>
        <Link href={href} className={cn(buttonVariants({ variant: "outline" }))}><Bell className="size-4" /> Price alert</Link>
        {compare}
        <Link href={href} className={cn(buttonVariants({ variant: "outline" }))}><WatchIcon className="size-4" /> Add to collection</Link>
        {!p.authAvailable && <p className="w-full text-xs text-muted-foreground">Watchlists, alerts and collections need accounts, which are not enabled on this deployment.</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Dialog open={open === "watchlist"} onOpenChange={(o) => setOpen(o ? "watchlist" : null)}>
        <DialogTrigger render={<Button />}><Bookmark className="size-4" /> Save to watchlist</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save to watchlist</DialogTitle>
            <DialogDescription>{p.watchName}</DialogDescription>
          </DialogHeader>
          <ActionForm action={addToWatchlist} submitLabel="Save" onDone={close}>
            <input type="hidden" name="watchId" value={p.watchId} />
            {p.watchlists.length > 0 ? (
              <Field label="List" htmlFor="wl-list">
                <NativeSelect id="wl-list" name="watchlistId" defaultValue={p.watchlists[0].id}>
                  {p.watchlists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </NativeSelect>
              </Field>
            ) : (
              <Field label="New list name" htmlFor="wl-new" hint="Your first list.">
                <TextInput id="wl-new" name="newListName" defaultValue="Wishlist" maxLength={60} />
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Target price (USD)" htmlFor="wl-target" hint={p.lowestPrice ? `Lowest ask now: $${p.lowestPrice.toLocaleString()}` : undefined}>
                <TextInput id="wl-target" name="targetPrice" inputMode="decimal" placeholder="Optional" />
              </Field>
              <Field label="Priority" htmlFor="wl-priority">
                <NativeSelect id="wl-priority" name="priority" defaultValue="2">
                  <option value="1">High</option>
                  <option value="2">Medium</option>
                  <option value="3">Low</option>
                </NativeSelect>
              </Field>
            </div>
            <Field label="Notes" htmlFor="wl-notes">
              <TextArea id="wl-notes" name="notes" maxLength={2000} placeholder="Private notes" />
            </Field>
          </ActionForm>
        </DialogContent>
      </Dialog>

      <Dialog open={open === "alert"} onOpenChange={(o) => setOpen(o ? "alert" : null)}>
        <DialogTrigger render={<Button variant="outline" />}><Bell className="size-4" /> Price alert</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create price alert</DialogTitle>
            <DialogDescription>{p.watchName}</DialogDescription>
          </DialogHeader>
          <ActionForm action={createAlert} submitLabel="Create alert" onDone={close}>
            <input type="hidden" name="watchId" value={p.watchId} />
            <AlertFields lowestPrice={p.lowestPrice} />
          </ActionForm>
        </DialogContent>
      </Dialog>

      {compare}

      <Dialog open={open === "collection"} onOpenChange={(o) => setOpen(o ? "collection" : null)}>
        <DialogTrigger render={<Button variant="outline" />}><WatchIcon className="size-4" /> Add to collection</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add to my collection</DialogTitle>
            <DialogDescription>{p.watchName} · private to you</DialogDescription>
          </DialogHeader>
          <ActionForm action={saveCollectionItem} submitLabel="Add" onDone={close}>
            <input type="hidden" name="watchId" value={p.watchId} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Purchase price (USD)" htmlFor="c-price"><TextInput id="c-price" name="purchasePrice" inputMode="decimal" /></Field>
              <Field label="Purchase date" htmlFor="c-date"><TextInput id="c-date" name="purchaseDate" type="date" /></Field>
              <Field label="Purchased from" htmlFor="c-loc"><TextInput id="c-loc" name="purchaseLocation" maxLength={120} /></Field>
              <Field label="Condition" htmlFor="c-cond">
                <NativeSelect id="c-cond" name="condition" defaultValue="new">
                  {CONDITIONS.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
                </NativeSelect>
              </Field>
              <Field label="Warranty expires" htmlFor="c-warranty"><TextInput id="c-warranty" name="warrantyExpiresOn" type="date" /></Field>
            </div>
            <Field label="Notes" htmlFor="c-notes"><TextArea id="c-notes" name="notes" maxLength={4000} /></Field>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </div>
  );
}
