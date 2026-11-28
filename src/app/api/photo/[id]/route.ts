import { auth } from "@/auth";
import { getPhoto } from "@/lib/fieldops";

export const dynamic = "force-dynamic";

/** Job photos are private: only signed-in staff and technicians can fetch them, and they are never served inline as anything but an image. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (!role) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const p = await getPhoto(id);
  if (!p) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(p.bytes), {
    headers: { "content-type": p.mime, "content-length": String(p.sizeBytes), "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" },
  });
}
