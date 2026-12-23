import { handle } from "@/lib/http";
import { directCors, directDisconnectRoute, directGrantRoute, directPreflight } from "@/lib/routes";

export const GET = (request: Request) => handle(() => directGrantRoute(request), { cors: directCors(request) });
export const DELETE = (request: Request) => handle(() => directDisconnectRoute(request), { cors: directCors(request) });
export const OPTIONS = directPreflight;
