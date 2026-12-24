import { isAxiosError } from "axios";
import { NextRequest, NextResponse } from "next/server";
import { api } from "@/src/lib/axios";

const EXPORTS: Record<string, string> = {
  workouts: "workouts.csv",
  "body-weight": "body-weight.csv",
  routines: "routines.csv",
};

/** Only the routines export narrows to one item, by `?routineId=`. */
function routineIdParam(kind: string, request: NextRequest) {
  const routineId = request.nextUrl.searchParams.get("routineId");
  if (kind !== "routines" || routineId === null) return null;
  return /^\d+$/.test(routineId) ? routineId : undefined;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ kind: string }> },
) {
  const { kind } = await params;
  const path = EXPORTS[kind];
  if (!path) return new NextResponse("Not found", { status: 404 });

  const routineId = routineIdParam(kind, request);
  if (routineId === undefined) {
    return new NextResponse("Not found", { status: 404 });
  }

  try {
    const response = await api.get<string>(`/export/${path}`, {
      responseType: "text",
      params: routineId ? { routineId } : undefined,
    });
    // The backend names a single routine's file after the routine.
    const disposition =
      response.headers["content-disposition"] ??
      `attachment; filename="gains-${path}"`;
    return new NextResponse(response.data, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": disposition,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const status = isAxiosError(err) ? (err.response?.status ?? 502) : 502;
    return new NextResponse("Could not export your data.", { status });
  }
}
