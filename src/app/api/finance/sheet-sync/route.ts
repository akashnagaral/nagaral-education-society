import { FinanceError } from "@/lib/finance";
import { financeRoute } from "@/lib/finance-api";
import { SheetSyncError, syncFinanceToSheet } from "@/lib/google-sheets";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function POST(request: Request) {
  return financeRoute(
    request,
    async () => {
      try {
        return { result: await syncFinanceToSheet() };
      } catch (e) {
        if (e instanceof SheetSyncError) throw new FinanceError(e.message, 503);
        throw e;
      }
    },
    { ceoOnly: true },
  );
}
