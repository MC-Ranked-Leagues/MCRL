import type { APIRoute } from "astro";
import { createFromSource } from "fumadocs-core/search/server";
import { docsSource } from "@/lib/docsSource";

// Keep unlisted alpha docs out of the public search index.
const publicDocsSource = {
  ...docsSource,
  getPages: () =>
    docsSource.getPages().filter((page) => page.url !== "/info/api"),
};

const server = createFromSource(publicDocsSource, { language: "english" });

// The search index of the info pages, which the search dialog downloads.
export const GET: APIRoute = () => server.staticGET();
