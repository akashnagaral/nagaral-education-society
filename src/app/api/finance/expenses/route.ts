import { createExpense, listExpenses } from "@/lib/finance";
import { financeRoute, readBody } from "@/lib/finance-api";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return financeRoute(request, async (user) => {
    const year = new URL(request.url).searchParams.get("year") ?? "";
    return { expenses: await listExpenses(user, year) };
  });
}

export function POST(request: Request) {
  return financeRoute(request, async (user) => {
    const body = await readBody(request);
    return { expense: await createExpense(user, body) };
  });
}
