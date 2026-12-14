"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="flex flex-col items-center justify-center border border-dashed px-6 py-20 text-center">
      <p className="eyebrow mb-3">Something went wrong</p>
      <h1 className="font-serif text-2xl">This page couldn’t load</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        A data source may be temporarily unavailable. Nothing you saved has been lost.
        {error.digest && <span className="mt-2 block font-mono text-[0.7rem]">Reference: {error.digest}</span>}
      </p>
      <Button className="mt-6" onClick={reset}>Try again</Button>
    </div>
  );
}
