import type { Metadata } from "next";
import { pageT } from "@/lib/page";
import { LegalPage } from "@/components/legal-page";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await pageT();
  return { title: t("Nutzungsbedingungen", "Terms of use") };
}
export default function Page() {
  return <LegalPage />;
}
