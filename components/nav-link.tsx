"use client";
// A link of the header that is marked while the visitor is on its page
// (`at`, or below it). The header sits in the root layout, which is not
// rendered again when a link changes the page: the address comes from the
// router, not from the request.
import type { ComponentProps } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ at, ...props }: ComponentProps<typeof Link> & { at: string }) {
  const path = usePathname() ?? "";
  return <Link {...props} aria-current={path === at || path.startsWith(`${at}/`) ? "page" : undefined} />;
}
