"use server";

import { searchRecords, searchRecordsSchema } from "@/features/admins/search";
import { adminActionClient } from "@/lib/safe-action";

export const adminSearchRecordsAction = adminActionClient
  .inputSchema(searchRecordsSchema)
  .action(({ parsedInput }) => searchRecords(parsedInput.query));
