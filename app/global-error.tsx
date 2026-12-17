"use client";

/** Last resort when the root layout itself fails. It renders its own document, without the app's styles. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "48px 24px", maxWidth: 560, margin: "0 auto", color: "#0e1726" }}>
        <title>RINQ: something went wrong</title>
        <h1 style={{ fontSize: 24 }}>RINQ didn&apos;t load.</h1>
        <p>It&apos;s usually a passing hiccup.</p>
        <button type="button" onClick={() => retry()} style={{ padding: "8px 16px", fontSize: 16 }}>Try again</button>
      </body>
    </html>
  );
}
