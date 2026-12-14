"use client";

import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { FilterPanel, type FacetData } from "./filter-panel";

export function MobileFilters({ facets, active }: { facets: FacetData; active: number }) {
  return (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" size="sm" className="lg:hidden" />}>
        <SlidersHorizontal className="size-3.5" /> Filters{active ? ` (${active})` : ""}
      </SheetTrigger>
      <SheetContent side="left" className="w-80 overflow-y-auto p-5">
        <SheetHeader className="p-0">
          <SheetTitle>Filter watches</SheetTitle>
        </SheetHeader>
        <FilterPanel facets={facets} />
      </SheetContent>
    </Sheet>
  );
}
