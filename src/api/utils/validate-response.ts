import { type ZodType, z } from "zod";
import { logger } from "@/lib/logger";

export const validateResponse = <T>(data: unknown, schema: ZodType<T>): T => {
  const result = schema.safeParse(data);

  if (!result.success) {
    const cause = z.flattenError(result.error);

    logger.error(`Response validation failed: ${JSON.stringify(cause)}`);

    throw new Error(`Response validation failed: ${JSON.stringify(cause)}`);
  }

  return result.data;
};
