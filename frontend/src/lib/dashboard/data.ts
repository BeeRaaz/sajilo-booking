import "server-only";

import { cache } from "react";

import { unwrap } from "@/lib/api/client";
import { readAsUser } from "@/lib/auth/authed";

// Each function is remembered for the rest of the request, so a layout and the
// page under it can both ask without calling the API twice.

export const listBusinesses = cache(() =>
  readAsUser((api) => unwrap(api.GET("/businesses"))),
);

export const getBusiness = cache((businessId: string) =>
  readAsUser((api) =>
    unwrap(
      api.GET("/businesses/{business_id}", {
        params: { path: { business_id: businessId } },
      }),
    ),
  ),
);

export const listServices = cache((businessId: string) =>
  readAsUser((api) =>
    unwrap(
      api.GET("/businesses/{business_id}/services", {
        params: { path: { business_id: businessId } },
      }),
    ),
  ),
);

export const getService = cache((businessId: string, serviceId: string) =>
  readAsUser((api) =>
    unwrap(
      api.GET("/businesses/{business_id}/services/{service_id}", {
        params: { path: { business_id: businessId, service_id: serviceId } },
      }),
    ),
  ),
);
