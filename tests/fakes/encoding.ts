/**
 * The Stripe SDK sends `application/x-www-form-urlencoded` bodies with bracket
 * notation (`metadata[campaign_id]=c1`, `expand[0]=destination_payment`) and
 * the same style in the query string for GET. v2 endpoints send JSON bodies but
 * still bracket-encode their GET query (`include[0]=identity`).
 *
 * `FormValue` is wide enough to hold parsed JSON as well, so both surfaces read
 * their parameters through one set of accessors: form decoding only ever yields
 * strings, and the extra scalars are what JSON adds.
 */

export type FormValue =
  | string
  | number
  | boolean
  | null
  | FormValue[]
  | { [key: string]: FormValue };

type FormObject = { [key: string]: FormValue };

const SEGMENT_PATTERN = /[^[\]]+/g;

function keyPath(key: string): string[] {
  return key.match(SEGMENT_PATTERN) ?? [];
}

function setPath(root: FormObject, path: string[], value: string): void {
  let node = root;

  for (let index = 0; index < path.length - 1; index++) {
    const segment = path[index];
    const existing = node[segment];

    if (
      typeof existing === "object" &&
      existing !== null &&
      !Array.isArray(existing)
    ) {
      node = existing;
      continue;
    }

    const created: FormObject = {};
    node[segment] = created;
    node = created;
  }

  node[path[path.length - 1]] = value;
}

/**
 * Turns objects whose keys are all numeric into arrays, so `expand[0]=tax_ids`
 * decodes to `{ expand: ["tax_ids"] }` rather than `{ expand: { 0: "tax_ids" } }`.
 */
function normalize(value: FormValue): FormValue {
  if (typeof value !== "object" || value === null) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map(normalize);
  }

  const entries = Object.entries(value).map(
    ([key, nested]) => [key, normalize(nested)] as const,
  );

  const isArrayLike =
    entries.length > 0 && entries.every(([key]) => /^\d+$/.test(key));

  if (isArrayLike) {
    return [...entries]
      .sort(([left], [right]) => Number(left) - Number(right))
      .map(([, nested]) => nested);
  }

  return Object.fromEntries(entries);
}

/** Decodes a form-encoded body or query string into a nested structure. */
export function parseFormEncoded(raw: string): FormObject {
  const root: FormObject = {};

  for (const [key, value] of new URLSearchParams(raw)) {
    const path = keyPath(key);
    if (path.length > 0) {
      setPath(root, path, value);
    }
  }

  const normalized = normalize(root);
  return typeof normalized === "object" &&
    normalized !== null &&
    !Array.isArray(normalized)
    ? normalized
    : {};
}

/** Widens parsed JSON into the same shape decoded form data has. */
export function toFormValue(value: unknown): FormValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map(toFormValue);
  }

  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [key, toFormValue(nested)]),
    );
  }

  return null;
}

export function asString(value: FormValue | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function asNumber(value: FormValue | undefined): number | undefined {
  if (typeof value === "number") {
    return Number.isNaN(value) ? undefined : value;
  }
  if (typeof value !== "string" || value.trim() === "") {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

export function asBoolean(value: FormValue | undefined): boolean | undefined {
  if (typeof value === "boolean") {
    return value;
  }
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  return undefined;
}

export function asArray(value: FormValue | undefined): FormValue[] {
  if (Array.isArray(value)) {
    return value;
  }
  return value === undefined ? [] : [value];
}

export function asRecord(value: FormValue | undefined): FormObject {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value;
  }
  return {};
}

/** Flattens a nested value into the `Record<string, string>` Stripe metadata is. */
export function asStringRecord(
  value: FormValue | undefined,
): Record<string, string> {
  const result: Record<string, string> = {};

  for (const [key, nested] of Object.entries(asRecord(value))) {
    if (typeof nested === "string") {
      result[key] = nested;
    }
  }

  return result;
}

export function asStringArray(value: FormValue | undefined): string[] {
  return asArray(value).filter(
    (entry): entry is string => typeof entry === "string",
  );
}
