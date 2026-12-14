"use client";

import { Camera, Pencil, Plus, Wrench } from "lucide-react";
import { useState } from "react";
import { addServiceRecord, saveCollectionItem, uploadCollectionPhoto } from "@/app/actions/collection";
import { Field, NativeSelect, TextArea, TextInput } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ActionForm } from "@/components/watch/action-form";
import { CONDITIONS, type ListingCondition } from "@/lib/domain/types";
import { humanize } from "@/lib/format";

export interface CatalogOption { id: string; label: string }
export interface EditableItem {
  id: string;
  watchId: string | null;
  customBrand: string | null;
  customModel: string | null;
  customReference: string | null;
  purchasePrice: number | null;
  purchaseDate: string | null;
  purchaseLocation: string | null;
  condition: ListingCondition;
  warrantyExpiresOn: string | null;
  notes: string | null;
}

export function CollectionItemDialog({ catalog, item, label }: { catalog: CatalogOption[]; item?: EditableItem; label?: string }) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<"catalog" | "custom">(item && !item.watchId ? "custom" : "catalog");
  const k = item?.id.slice(0, 8) ?? "new";
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {item ? (
        <DialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Edit ${label ?? "watch"}`} />}><Pencil className="size-3.5" /></DialogTrigger>
      ) : (
        <DialogTrigger render={<Button />}><Plus className="size-4" /> Add a watch</DialogTrigger>
      )}
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{item ? "Edit watch" : "Add to collection"}</DialogTitle>
          <DialogDescription>Private to you. Purchase details are never shared.</DialogDescription>
        </DialogHeader>
        <ActionForm action={saveCollectionItem} submitLabel={item ? "Save changes" : "Add watch"} onDone={() => setOpen(false)}>
          {item && <input type="hidden" name="id" value={item.id} />}
          <div role="radiogroup" aria-label="Watch source" className="flex gap-4 text-sm">
            {(["catalog", "custom"] as const).map((s) => (
              <label key={s} className="flex cursor-pointer items-center gap-2">
                <input type="radio" name="_source" checked={source === s} onChange={() => setSource(s)} className="accent-[var(--gold)]" />
                {s === "catalog" ? "From the catalog" : "Not in the catalog"}
              </label>
            ))}
          </div>
          {source === "catalog" ? (
            <Field label="Watch" htmlFor={`${k}-watch`}>
              <NativeSelect id={`${k}-watch`} name="watchId" defaultValue={item?.watchId ?? catalog[0]?.id} required>
                {catalog.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </NativeSelect>
            </Field>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Brand" htmlFor={`${k}-brand`}><TextInput id={`${k}-brand`} name="customBrand" required maxLength={80} defaultValue={item?.customBrand ?? ""} /></Field>
              <Field label="Model" htmlFor={`${k}-model`}><TextInput id={`${k}-model`} name="customModel" required maxLength={120} defaultValue={item?.customModel ?? ""} /></Field>
              <Field label="Reference" htmlFor={`${k}-ref`} className="col-span-2"><TextInput id={`${k}-ref`} name="customReference" maxLength={60} defaultValue={item?.customReference ?? ""} placeholder="Optional" /></Field>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Purchase price (USD)" htmlFor={`${k}-price`}><TextInput id={`${k}-price`} name="purchasePrice" inputMode="decimal" defaultValue={item?.purchasePrice ?? ""} /></Field>
            <Field label="Purchase date" htmlFor={`${k}-date`}><TextInput id={`${k}-date`} name="purchaseDate" type="date" defaultValue={item?.purchaseDate ?? ""} /></Field>
            <Field label="Purchased from" htmlFor={`${k}-loc`}><TextInput id={`${k}-loc`} name="purchaseLocation" maxLength={120} defaultValue={item?.purchaseLocation ?? ""} /></Field>
            <Field label="Condition" htmlFor={`${k}-cond`}>
              <NativeSelect id={`${k}-cond`} name="condition" defaultValue={item?.condition ?? "new"}>
                {CONDITIONS.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Warranty expires" htmlFor={`${k}-warranty`}><TextInput id={`${k}-warranty`} name="warrantyExpiresOn" type="date" defaultValue={item?.warrantyExpiresOn ?? ""} /></Field>
          </div>
          <Field label="Notes" htmlFor={`${k}-notes`}><TextArea id={`${k}-notes`} name="notes" maxLength={4000} defaultValue={item?.notes ?? ""} /></Field>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}

export function ServiceDialog({ itemId, label }: { itemId: string; label: string }) {
  const [open, setOpen] = useState(false);
  const k = itemId.slice(0, 8);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="sm" />}><Wrench className="size-3.5" /> Log service</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Log a service</DialogTitle><DialogDescription>{label}</DialogDescription></DialogHeader>
        <ActionForm action={addServiceRecord} submitLabel="Add record" onDone={() => setOpen(false)}>
          <input type="hidden" name="itemId" value={itemId} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date" htmlFor={`${k}-sdate`}><TextInput id={`${k}-sdate`} name="date" type="date" required /></Field>
            <Field label="Cost (USD)" htmlFor={`${k}-scost`}><TextInput id={`${k}-scost`} name="cost" inputMode="decimal" placeholder="Optional" /></Field>
          </div>
          <Field label="What was done" htmlFor={`${k}-sdesc`}><TextInput id={`${k}-sdesc`} name="description" required minLength={2} maxLength={300} placeholder="Full service, new gaskets, regulated" /></Field>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}

export function PhotoDialog({ itemId, label }: { itemId: string; label: string }) {
  const [open, setOpen] = useState(false);
  const k = itemId.slice(0, 8);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="sm" />}><Camera className="size-3.5" /> Add photo</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Add a photo</DialogTitle><DialogDescription>{label}. JPEG, PNG or WebP up to 4 MB, 8 photos per watch. Stored privately.</DialogDescription></DialogHeader>
        <ActionForm action={uploadCollectionPhoto} submitLabel="Upload" onDone={() => setOpen(false)}>
          <input type="hidden" name="itemId" value={itemId} />
          <Field label="Photo" htmlFor={`${k}-photo`}><input id={`${k}-photo`} name="photo" type="file" accept="image/jpeg,image/png,image/webp" required className="text-sm file:mr-3 file:rounded-sm file:border file:bg-transparent file:px-2.5 file:py-1 file:text-sm" /></Field>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
