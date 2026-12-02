import { createSalary, listSalaries } from "@/lib/finance";
import { financeRoute, readBody } from "@/lib/finance-api";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return financeRoute(request, async (user) => {
    const params = new URL(request.url).searchParams;
    const college = params.get("college") ?? user.college ?? "";
    return { salaries: await listSalaries(user, college, params.get("year") ?? "") };
  });
}

export function POST(request: Request) {
  return financeRoute(request, async (user) => {
    const body = await readBody(request);
    return { salary: await createSalary(user, body) };
  });
}
