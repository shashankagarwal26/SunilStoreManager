import { Alert } from "./Alert";

/** Renders the `?notice=` / `?error=` flash messages used after redirects. */
export function PageFlash({ notice, error }: { notice?: string; error?: string }) {
  if (!notice && !error) return null;
  return (
    <div className="mb-5 space-y-2">
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
    </div>
  );
}
