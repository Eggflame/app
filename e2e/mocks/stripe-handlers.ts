import { http, HttpResponse } from "msw";

const log = (msg: string) => console.log(`[stripe-mock] ${msg}`);

let counter = 0;
const nextId = (prefix: string) => `${prefix}_mock_${++counter}`;

// ── Accounts v2 ─────────────────────────────────────────────

const accounts = new Map<string, Record<string, unknown>>();

function makeAccount(overrides: Record<string, unknown> = {}) {
  const id = nextId("acct");
  const account = {
    id,
    object: "v2.core.account",
    applied_configurations: ["recipient"],
    contact_email: "test@example.com",
    dashboard: "express",
    display_name: "Test Account",
    metadata: {},
    requirements: { entries: [] },
    ...overrides,
  };
  accounts.set(id, account);
  return account;
}

// ── Customers ───────────────────────────────────────────────

const customers = new Map<string, Record<string, unknown>>();

function makeCustomer(overrides: Record<string, unknown> = {}) {
  const id = nextId("cus");
  const customer = {
    id,
    object: "customer",
    email: "test@example.com",
    name: "Test Customer",
    address: null,
    metadata: {},
    ...overrides,
  };
  customers.set(id, customer);
  return customer;
}

// ── Invoices ────────────────────────────────────────────────

function makeInvoice(overrides: Record<string, unknown> = {}) {
  return {
    id: nextId("in"),
    object: "invoice",
    status: "draft",
    customer: null,
    currency: "eur",
    amount_due: 0,
    amount_paid: 0,
    collection_method: "send_invoice",
    hosted_invoice_url: "https://invoice.stripe.com/mock",
    ...overrides,
  };
}

// ── Invoice Items ───────────────────────────────────────────

function makeInvoiceItem(overrides: Record<string, unknown> = {}) {
  return {
    id: nextId("ii"),
    object: "invoiceitem",
    amount: 0,
    currency: "eur",
    customer: null,
    invoice: null,
    description: null,
    ...overrides,
  };
}

// ── Transfers ───────────────────────────────────────────────

function makeTransfer(overrides: Record<string, unknown> = {}) {
  return {
    id: nextId("tr"),
    object: "transfer",
    amount: 0,
    currency: "eur",
    destination: null,
    metadata: {},
    ...overrides,
  };
}

// ── Handlers ────────────────────────────────────────────────

export const stripeHandlers = [
  // Accounts v2 — create
  http.post("https://api.stripe.com/v2/core/accounts", async ({ request }) => {
    log("POST /v2/core/accounts");
    const body = await request.json().catch(() => ({}));
    const account = makeAccount(body as Record<string, unknown>);
    return HttpResponse.json(account, { status: 200 });
  }),

  // Accounts v2 — retrieve
  http.get(
    "https://api.stripe.com/v2/core/accounts/:id",
    ({ params }) => {
      const stored = accounts.get(params.id as string);
      if (stored) return HttpResponse.json(stored);
      return HttpResponse.json(makeAccount({ id: params.id }));
    },
  ),

  // Customers — create
  http.post("https://api.stripe.com/v1/customers", async ({ request }) => {
    log("POST /v1/customers");
    const body = await parseFormBody(request);
    const customer = makeCustomer(body);
    return HttpResponse.json(customer);
  }),

  // Customers — retrieve
  http.get("https://api.stripe.com/v1/customers/:id", ({ params }) => {
    log(`GET /v1/customers/${params.id}`);
    const stored = customers.get(params.id as string);
    if (stored) return HttpResponse.json(stored);
    return HttpResponse.json(makeCustomer({ id: params.id }));
  }),

  // Customers — update
  http.post(
    "https://api.stripe.com/v1/customers/:id",
    async ({ params, request }) => {
      const body = await parseFormBody(request);
      const stored = customers.get(params.id as string) ?? { id: params.id };
      const updated = { ...makeCustomer(), ...stored, ...body };
      customers.set(params.id as string, updated);
      return HttpResponse.json(updated);
    },
  ),

  // Customers — create tax ID
  http.post(
    "https://api.stripe.com/v1/customers/:id/tax_ids",
    async ({ params, request }) => {
      const body = await parseFormBody(request);
      return HttpResponse.json({
        id: nextId("txi"),
        object: "tax_id",
        customer: params.id,
        type: body.type ?? "eu_vat",
        value: body.value ?? "DE123456789",
      });
    },
  ),

  // Invoices — create
  http.post("https://api.stripe.com/v1/invoices", async ({ request }) => {
    const body = await parseFormBody(request);
    return HttpResponse.json(makeInvoice(body));
  }),

  // Invoices — retrieve
  http.get("https://api.stripe.com/v1/invoices/:id", ({ params }) => {
    return HttpResponse.json(makeInvoice({ id: params.id, status: "open" }));
  }),

  // Invoices — finalize
  http.post(
    "https://api.stripe.com/v1/invoices/:id/finalize",
    ({ params }) => {
      return HttpResponse.json(
        makeInvoice({ id: params.id, status: "open" }),
      );
    },
  ),

  // Invoice items — create
  http.post("https://api.stripe.com/v1/invoiceitems", async ({ request }) => {
    const body = await parseFormBody(request);
    return HttpResponse.json(makeInvoiceItem(body));
  }),

  // Transfers — create
  http.post("https://api.stripe.com/v1/transfers", async ({ request }) => {
    const body = await parseFormBody(request);
    return HttpResponse.json(makeTransfer(body));
  }),

  // Transfers — retrieve
  http.get("https://api.stripe.com/v1/transfers/:id", ({ params }) => {
    return HttpResponse.json(makeTransfer({ id: params.id }));
  }),

  // Payouts — list
  http.get("https://api.stripe.com/v1/payouts", () => {
    return HttpResponse.json({
      object: "list",
      data: [],
      has_more: false,
      url: "/v1/payouts",
    });
  }),

  // Account Links v2 — create
  http.post(
    "https://api.stripe.com/v2/core/account_links",
    async ({ request }) => {
      const body = await request.json().catch(() => ({}));
      return HttpResponse.json({
        url: "https://connect.stripe.com/setup/mock_onboarding",
        ...(body as Record<string, unknown>),
      });
    },
  ),
];

// ── Helpers ─────────────────────────────────────────────────

/** Parse URL-encoded form body (Stripe SDK sends form-encoded, not JSON) */
async function parseFormBody(request: Request): Promise<Record<string, string>> {
  const text = await request.text();
  const params = new URLSearchParams(text);
  const result: Record<string, string> = {};
  params.forEach((value, key) => {
    result[key] = value;
  });
  return result;
}
