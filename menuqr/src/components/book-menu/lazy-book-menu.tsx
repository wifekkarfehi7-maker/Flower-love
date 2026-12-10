"use client";

import dynamic from "next/dynamic";

/**
 * The book, split into its own chunk. Declared in a client module on purpose:
 * a dynamic import written in the server page did not split the bundle, and a
 * classic menu — most venues — should not download page-turning code, styles
 * or fonts it never shows.
 */
export const LazyBookMenuEntry = dynamic(() => import("./book-menu-entry").then((module) => module.BookMenuEntry));
