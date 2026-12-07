"use server";

import { searchRecords, searchRecordsSchema } from "@/features/admins/search";
import { adminContextClient } from "@/lib/safe-action";

export const adminSearchRecordsAction = adminContextClient
  .inputSchema(searchRecordsSchema)
  .action(({ parsedInput }) => searchRecords(parsedInput.query));
