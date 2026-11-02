export type ReferenceCheck = {
  collection: string;
  relation: string;
  documents: { id: string; ref: string | null }[];
  existingIds: ReadonlySet<string>;
};

export type BrokenReference = {
  collection: string;
  documentId: string;
  relation: string;
  missingId: string;
};

export function findBrokenReferences(
  checks: ReferenceCheck[],
): BrokenReference[] {
  return checks.flatMap(({ collection, relation, documents, existingIds }) =>
    documents.flatMap(({ id, ref }) =>
      ref === null || existingIds.has(ref)
        ? []
        : [{ collection, documentId: id, relation, missingId: ref }],
    ),
  );
}

export function formatBrokenReference({
  collection,
  documentId,
  relation,
  missingId,
}: BrokenReference) {
  return `${collection} ${documentId} -> ${relation} ${missingId}`;
}
