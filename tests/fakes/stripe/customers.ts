import {
  asArray,
  asRecord,
  asString,
  asStringRecord,
  type FormValue,
} from "../encoding";
import { STRIPE_ROUTES } from "../routes";
import type { RouteHandlers } from "../service";
import { idempotentPosts } from "./idempotency";
import {
  invalidRequest,
  list,
  nowInSeconds,
  ok,
  resourceMissing,
  withRecord,
} from "./shared";
import type { StripeStore } from "./store";

/**
 * Customers and the tax ids that hang off them. The app creates customers both
 * on the platform (brands) and on connected accounts (the platform-as-buyer
 * customer for self-billed invoices); the fake keeps them in one namespace and
 * records the Stripe-Account header at the transport layer instead.
 */

export interface AddressRecord {
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string | null;
}

export interface CustomerRecord {
  id: string;
  created: number;
  name: string | null;
  email: string | null;
  address: AddressRecord | null;
  metadata: Record<string, string>;
}

export interface TaxIdRecord {
  id: string;
  customer: string;
  type: string;
  value: string;
  created: number;
}

export interface StripeCustomerSeed {
  id?: string;
  name?: string | null;
  email?: string | null;
  address?: Partial<AddressRecord> | null;
  metadata?: Record<string, string>;
  taxIds?: { type: string; value: string }[];
}

type CustomerRoutes = RouteHandlers<
  | typeof STRIPE_ROUTES.createCustomer
  | typeof STRIPE_ROUTES.getCustomer
  | typeof STRIPE_ROUTES.updateCustomer
  | typeof STRIPE_ROUTES.listTaxIds
  | typeof STRIPE_ROUTES.deleteTaxId
  | typeof STRIPE_ROUTES.createTaxId
>;

function toAddress(value: Partial<AddressRecord> | null): AddressRecord | null {
  if (!value) {
    return null;
  }

  return {
    line1: value.line1 ?? null,
    line2: value.line2 ?? null,
    city: value.city ?? null,
    state: value.state ?? null,
    postal_code: value.postal_code ?? null,
    country: value.country ?? null,
  };
}

function addressFromInput(value: FormValue | undefined): AddressRecord | null {
  if (value === undefined) {
    return null;
  }

  const record = asRecord(value);
  return {
    line1: asString(record.line1) ?? null,
    line2: asString(record.line2) ?? null,
    city: asString(record.city) ?? null,
    state: asString(record.state) ?? null,
    postal_code: asString(record.postal_code) ?? null,
    country: asString(record.country) ?? null,
  };
}

const ADDRESS_FIELDS = [
  "line1",
  "line2",
  "city",
  "state",
  "postal_code",
  "country",
] as const;

function mergeAddressInput(
  existing: AddressRecord | null,
  value: FormValue,
): AddressRecord | null {
  if (value === "") {
    return null;
  }

  const record = asRecord(value);
  const merged = toAddress(existing ?? {}) ?? toAddress({});
  if (!merged) {
    return null;
  }
  for (const field of ADDRESS_FIELDS) {
    const input = asString(record[field]);
    if (input !== undefined) {
      merged[field] = input === "" ? null : input;
    }
  }
  return merged;
}

function createTaxIdRecord(
  store: StripeStore,
  customerId: string,
  type: string,
  value: string,
): TaxIdRecord {
  const taxId: TaxIdRecord = {
    id: store.nextId("txi"),
    customer: customerId,
    type,
    value,
    created: nowInSeconds(),
  };
  store.taxIds.set(taxId.id, taxId);
  return taxId;
}

export function seedCustomer(
  store: StripeStore,
  seed: StripeCustomerSeed = {},
): string {
  const id = seed.id ?? store.nextId("cus");

  store.customers.set(id, {
    id,
    created: nowInSeconds(),
    name: seed.name ?? null,
    email: seed.email ?? null,
    address: toAddress(seed.address ?? null),
    metadata: seed.metadata ?? {},
  });

  for (const taxId of seed.taxIds ?? []) {
    createTaxIdRecord(store, id, taxId.type, taxId.value);
  }

  return id;
}

export function taxIdsFor(
  store: StripeStore,
  customerId: string,
): TaxIdRecord[] {
  return [...store.taxIds.values()].filter(
    (taxId) => taxId.customer === customerId,
  );
}

export function serializeTaxId(taxId: TaxIdRecord): Record<string, unknown> {
  return {
    id: taxId.id,
    object: "tax_id",
    created: taxId.created,
    customer: taxId.customer,
    country: null,
    type: taxId.type,
    value: taxId.value,
    livemode: false,
    owner: { type: "customer", customer: taxId.customer },
    verification: {
      status: "verified",
      verified_address: null,
      verified_name: null,
    },
  };
}

function serializeCustomer(customer: CustomerRecord): Record<string, unknown> {
  return {
    id: customer.id,
    object: "customer",
    created: customer.created,
    name: customer.name,
    email: customer.email,
    description: null,
    address: customer.address,
    metadata: customer.metadata,
    currency: null,
    delinquent: false,
    discount: null,
    livemode: false,
  };
}

function taxIdsUrl(customerId: string): string {
  return `/v1/customers/${customerId}/tax_ids`;
}

export function customerRoutes(store: StripeStore): CustomerRoutes {
  return idempotentPosts(store.idempotency, {
    [STRIPE_ROUTES.createCustomer]: (request) => {
      const id = store.nextId("cus");
      const customer: CustomerRecord = {
        id,
        created: nowInSeconds(),
        name: asString(request.input.name) ?? null,
        email: asString(request.input.email) ?? null,
        address: addressFromInput(request.input.address),
        metadata: asStringRecord(request.input.metadata),
      };
      store.customers.set(id, customer);

      for (const entry of asArray(request.input.tax_id_data)) {
        const datum = asRecord(entry);
        const type = asString(datum.type);
        const value = asString(datum.value);
        if (type && value) {
          createTaxIdRecord(store, id, type, value);
        }
      }

      return ok(serializeCustomer(customer));
    },

    [STRIPE_ROUTES.getCustomer]: (request) =>
      withRecord(store.customers, request.params.id, "customer", (customer) =>
        ok(serializeCustomer(customer)),
      ),

    [STRIPE_ROUTES.updateCustomer]: (request) =>
      withRecord(store.customers, request.params.id, "customer", (customer) => {
        const name = asString(request.input.name);
        const email = asString(request.input.email);

        if (name !== undefined) {
          customer.name = name;
        }
        if (email !== undefined) {
          customer.email = email;
        }
        if (request.input.address !== undefined) {
          customer.address = mergeAddressInput(
            customer.address,
            request.input.address,
          );
        }
        if (request.input.metadata !== undefined) {
          customer.metadata = {
            ...customer.metadata,
            ...asStringRecord(request.input.metadata),
          };
        }

        return ok(serializeCustomer(customer));
      }),

    [STRIPE_ROUTES.listTaxIds]: (request) =>
      withRecord(
        store.customers,
        request.params.customer,
        "customer",
        (customer) =>
          ok(
            list(
              taxIdsFor(store, customer.id).map(serializeTaxId),
              taxIdsUrl(customer.id),
            ),
          ),
      ),

    [STRIPE_ROUTES.createTaxId]: (request) => {
      const owner = asRecord(request.input.owner);
      const customerId = asString(owner.customer);
      const type = asString(request.input.type);
      const value = asString(request.input.value);

      if (!type || !value) {
        return invalidRequest("Missing required param: type or value.");
      }
      if (!customerId) {
        return invalidRequest("Missing required param: owner[customer].");
      }

      return withRecord(store.customers, customerId, "customer", (customer) =>
        ok(serializeTaxId(createTaxIdRecord(store, customer.id, type, value))),
      );
    },

    [STRIPE_ROUTES.deleteTaxId]: (request) =>
      withRecord(store.taxIds, request.params.id, "tax id", (taxId) => {
        if (taxId.customer !== request.params.customer) {
          return resourceMissing(`No such tax id: '${taxId.id}'`);
        }

        store.taxIds.delete(taxId.id);

        return ok({ id: taxId.id, object: "tax_id", deleted: true });
      }),
  });
}
