import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { LiveRefresh } from "@/components/LiveRefresh";
import { requireUser } from "@/lib/auth/session";

/**
 * Protected shell for every signed-in page. requireUser() redirects to /login
 * when the session is missing, expired or the user has been deactivated.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  return (
    <AppShell user={user}>
      <LiveRefresh />
      {children}
    </AppShell>
  );
}
