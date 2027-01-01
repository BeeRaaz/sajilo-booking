import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";

import { unwrap } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";

/**
 * A business's public page, for the server to render. No login involved.
 * Remembered for the rest of the request, so the page and its title share one call.
 */
export const getPublicBusiness = cache(async (slug: string) => {
  try {
    return await unwrap(
      serverApi().GET("/public/businesses/{slug}", {
        params: { path: { slug } },
      }),
    );
  } catch (error) {
    // A slug nobody has, or one that is not even shaped like a slug.
    if (
      error instanceof ApiError &&
      (error.status === 404 || error.status === 422)
    ) {
      notFound();
    }
    throw error;
  }
});
