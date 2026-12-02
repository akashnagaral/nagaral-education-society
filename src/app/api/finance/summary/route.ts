import { getSummary } from "@/lib/finance";
import { financeRoute } from "@/lib/finance-api";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return financeRoute(
    request,
    async (user) => {
      const year = new URL(request.url).searchParams.get("year") ?? "";
      return { summary: await getSummary(user, year) };
    },
    { ceoOnly: true },
  );
}
