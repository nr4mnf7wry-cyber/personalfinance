import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { isAdminEmail } from "@/lib/admin";
import { authOptions } from "@/lib/auth";
import { safeGet } from "@/lib/server/readError";

async function getHandler() {
  const session = await getServerSession(authOptions);
  return NextResponse.json({ isAdmin: isAdminEmail(session?.user?.email) });
}

export const GET = safeGet("/api/admin/is-admin", getHandler);
