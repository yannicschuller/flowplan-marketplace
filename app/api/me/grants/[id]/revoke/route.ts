import { handle } from "@/lib/http";
import { revokeGrantRoute } from "@/lib/routes";

export const POST = async (request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  return handle(() => revokeGrantRoute(request, id));
};
