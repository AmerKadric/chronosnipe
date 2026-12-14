"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#141311", color: "#ece6da", display: "grid", placeItems: "center", minHeight: "100dvh", margin: 0 }}>
        <div style={{ textAlign: "center" }}>
          <h1 style={{ fontWeight: 500 }}>ChronoSniper hit an unexpected error</h1>
          <button onClick={reset} style={{ marginTop: 16, padding: "8px 16px", border: "1px solid #6b6457", background: "transparent", color: "inherit", borderRadius: 4, cursor: "pointer" }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
