"use client";

import { useSearchParams } from "next/navigation";

import { MenuExperience } from "@/components/public-menu/menu-experience";
import type { PublicMenu } from "@/lib/menu/get-public-menu";
import { BookMenu } from "./book-menu";

/**
 * A venue that chose the book still has its list, at ?view=list: for a guest
 * who wants to search, and for anyone on a screen reader, for whom a list of
 * dishes is far easier than a book of pages.
 */
export function BookMenuEntry({ menu }: { menu: PublicMenu }) {
  const view = useSearchParams().get("view");
  return view === "list" ? <MenuExperience menu={menu} /> : <BookMenu menu={menu} />;
}
