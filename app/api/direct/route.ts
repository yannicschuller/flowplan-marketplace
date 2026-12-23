import { corsPreflight, directInfoRoute } from "@/lib/routes";

export const dynamic = "force-dynamic";
export const GET = () => directInfoRoute();
export const OPTIONS = corsPreflight;
