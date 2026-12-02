import { changeStudent } from "@/lib/finance";
import { financeRoute, readBody } from "@/lib/finance-api";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export function PATCH(request: Request, { params }: Ctx) {
  return financeRoute(request, async (user) => {
    const { id } = await params;
    const body = await readBody(request);
    return changeStudent(user, id, "update", body);
  });
}

export function DELETE(request: Request, { params }: Ctx) {
  return financeRoute(request, async (user) => {
    const { id } = await params;
    return changeStudent(user, id, "delete", {});
  });
}
