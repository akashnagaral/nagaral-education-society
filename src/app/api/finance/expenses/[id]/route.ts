import { changeExpense } from "@/lib/finance";
import { financeRoute, readBody } from "@/lib/finance-api";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export function PATCH(request: Request, { params }: Ctx) {
  return financeRoute(request, async (user) => {
    const { id } = await params;
    return changeExpense(user, id, "update", await readBody(request));
  });
}

export function DELETE(request: Request, { params }: Ctx) {
  return financeRoute(request, async (user) => {
    const { id } = await params;
    return changeExpense(user, id, "delete", {});
  });
}
