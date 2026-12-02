import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PortalClient } from "@/components/PortalClient";
import { getVerifiedSessionUser } from "@/lib/portal-session";

export const metadata: Metadata = {
  title: "Portal",
  robots: { index: false, follow: false },
};

export default async function PortalPage() {
  const user = await getVerifiedSessionUser();
  if (!user) redirect("/login");
  if (user.role === "ceo") redirect("/finance");
  return <PortalClient />;
}
