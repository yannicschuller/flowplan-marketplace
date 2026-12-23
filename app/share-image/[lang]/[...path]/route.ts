import { handle } from "@/lib/http";
import { shareImageRoute } from "@/lib/marketplace-share-image";

// The preview images named in the pages' metadata (lib/marketplace-share-image.ts).
export const GET = async (request: Request, ctx: { params: Promise<{ lang: string; path: string[] }> }) => {
  const { lang, path } = await ctx.params;
  return handle(() => shareImageRoute(request, lang, path));
};
