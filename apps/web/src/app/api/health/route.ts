import { NextResponse } from "next/server";
import { getServerlessStats } from "@/lib/serverlessAgent";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "cmdline-web-api",
    database: "in-memory-fallback",
    cache: getServerlessStats(),
    timestamp: new Date().toISOString(),
  });
}
