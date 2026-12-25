import { handle } from "@/lib/http";
import { githubPackageRoute } from "@/lib/routes";

export const POST = (request: Request) => handle(() => githubPackageRoute(request));
