import { createStudent, listStudents } from "@/lib/finance";
import { financeRoute, readBody } from "@/lib/finance-api";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return financeRoute(request, async (user) => {
    const params = new URL(request.url).searchParams;
    const college = params.get("college") ?? user.college ?? "";
    const students = await listStudents(user, college, params.get("year") ?? "");
    return { students };
  });
}

export function POST(request: Request) {
  return financeRoute(request, async (user) => {
    const body = await readBody(request);
    return { student: await createStudent(user, body) };
  });
}
