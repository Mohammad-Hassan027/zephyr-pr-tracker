import {
  ADMIN_SESSION_COOKIE,
  getSessionToken,
  proxyBackendRequest,
} from "@/lib/server-auth";

async function handlePromote(
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return proxyBackendRequest(
    `/registrations/${encodeURIComponent(id)}/promote`,
    await getSessionToken(ADMIN_SESSION_COOKIE),
    { method: "POST", revalidateCatalog: true },
  );
}

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handlePromote(context);
}

export async function PATCH(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handlePromote(context);
}
