import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FinanceClient } from "@/components/finance/FinanceClient";
import { getVerifiedSessionUser } from "@/lib/portal-session";

export const metadata: Metadata = {
  title: "Fees & accounts",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function FinancePage() {
  const user = await getVerifiedSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ceo" && user.role !== "admin") redirect("/portal");
  return <FinanceClient />;
}
