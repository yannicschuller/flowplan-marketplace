import { handle } from "@/lib/http";
import { createGrantRoute } from "@/lib/routes";

export const POST = (request: Request) => handle(() => createGrantRoute(request));
