import { z } from "zod";
import { insertSettingsSchema, settings, trades } from "./schema";

export const errorSchemas = {
  validation: z.object({
    message: z.string(),
    field: z.string().optional(),
  }),
  internal: z.object({
    message: z.string(),
  }),
};

export const api = {
  settings: {
    get: {
      method: "GET" as const,
      path: "/api/settings" as const,
      responses: {
        200: z.custom<typeof settings.$inferSelect>(),
        404: z.object({ message: z.string() })
      },
    },
    update: {
      method: "POST" as const,
      path: "/api/settings" as const,
      input: insertSettingsSchema,
      responses: {
        200: z.custom<typeof settings.$inferSelect>(),
        400: errorSchemas.validation,
      },
    },
  },
  trades: {
    list: {
      method: "GET" as const,
      path: "/api/trades" as const,
      responses: {
        200: z.array(z.custom<typeof trades.$inferSelect>()),
      },
    },
    stats: {
      method: "GET" as const,
      path: "/api/trades/stats" as const,
      responses: {
        200: z.object({
          totalTrades: z.number(),
          successfulTrades: z.number(),
          totalProfit: z.string(),
        })
      }
    }
  },
};

export function buildUrl(path: string, params?: Record<string, string | number>): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (url.includes(`:${key}`)) {
        url = url.replace(`:${key}`, String(value));
      }
    });
  }
  return url;
}