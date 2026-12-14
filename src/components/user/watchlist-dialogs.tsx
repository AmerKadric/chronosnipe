"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { createWatchlist, updateWatchlistItem } from "@/app/actions/watchlist";
import { Field, NativeSelect, TextArea, TextInput } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ActionForm } from "@/components/watch/action-form";

export function NewListDialog() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}><Plus className="size-3.5" /> New list</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New watchlist</DialogTitle>
          <DialogDescription>Group watches however you like: a wishlist, a shortlist for a birthday, grails.</DialogDescription>
        </DialogHeader>
        <ActionForm action={createWatchlist} submitLabel="Create list" onDone={() => setOpen(false)}>
          <Field label="Name" htmlFor="nl-name"><TextInput id="nl-name" name="name" required maxLength={60} /></Field>
          <Field label="Description" htmlFor="nl-desc"><TextInput id="nl-desc" name="description" maxLength={280} placeholder="Optional" /></Field>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}

export function EditItemDialog({
  item,
  lists,
  watchName,
}: {
  item: { id: string; watchlistId: string; targetPrice: number | null; priority: 1 | 2 | 3; notes: string | null };
  lists: Array<{ id: string; name: string }>;
  watchName: string;
}) {
  const [open, setOpen] = useState(false);
  const p = item.id.slice(0, 8);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Edit ${watchName}`} />}><Pencil className="size-3.5" /></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit watchlist item</DialogTitle>
          <DialogDescription>{watchName}</DialogDescription>
        </DialogHeader>
        <ActionForm action={updateWatchlistItem} submitLabel="Save changes" onDone={() => setOpen(false)}>
          <input type="hidden" name="id" value={item.id} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Target price (USD)" htmlFor={`${p}-target`}>
              <TextInput id={`${p}-target`} name="targetPrice" inputMode="decimal" defaultValue={item.targetPrice ?? ""} placeholder="None" />
            </Field>
            <Field label="Priority" htmlFor={`${p}-prio`}>
              <NativeSelect id={`${p}-prio`} name="priority" defaultValue={String(item.priority)}>
                <option value="1">High</option><option value="2">Medium</option><option value="3">Low</option>
              </NativeSelect>
            </Field>
          </div>
          <Field label="List" htmlFor={`${p}-list`}>
            <NativeSelect id={`${p}-list`} name="watchlistId" defaultValue={item.watchlistId}>
              {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Notes" htmlFor={`${p}-notes`}><TextArea id={`${p}-notes`} name="notes" maxLength={2000} defaultValue={item.notes ?? ""} /></Field>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
