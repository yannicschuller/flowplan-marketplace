import { handle } from "@/lib/http";
import { directCors, directPreflight, directSubmitRoute } from "@/lib/routes";

export const POST = (request: Request) => handle(() => directSubmitRoute(request), { cors: directCors(request) });
export const OPTIONS = directPreflight;
