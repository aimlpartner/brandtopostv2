import { inngest, REGISTERED_TASKS } from "@brandtopost/jobs";
import { serve } from "inngest/next";
import { connection, type NextRequest } from "next/server";

const signingKey = process.env.INNGEST_SIGNING_KEY?.trim();

const inngestHandler = serve({
  client: inngest,
  functions: [...REGISTERED_TASKS],
  ...(signingKey ? { signingKey } : {}),
});

export async function GET(request: NextRequest, context: unknown) {
  await connection();
  return inngestHandler.GET(request, context);
}

export async function POST(request: NextRequest, context: unknown) {
  return inngestHandler.POST(request, context);
}

export async function PUT(request: NextRequest, context: unknown) {
  return inngestHandler.PUT(request, context);
}
