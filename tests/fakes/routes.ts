/**
 * Canonical route keys for the fake Stripe server, in the "METHOD pattern"
 * shape used by the fault and traffic APIs (failNext, requestCount,
 * lastRequest). One entry per endpoint the app actually calls; specs and fakes
 * reference these constants instead of re-declaring the strings.
 */

export const STRIPE_ROUTES = {
  createCustomer: "POST /v1/customers",
  getCustomer: "GET /v1/customers/:id",
  updateCustomer: "POST /v1/customers/:id",
  listTaxIds: "GET /v1/customers/:customer/tax_ids",
  deleteTaxId: "DELETE /v1/customers/:customer/tax_ids/:id",
  createTaxId: "POST /v1/tax_ids",
  createInvoice: "POST /v1/invoices",
  getInvoice: "GET /v1/invoices/:id",
  updateInvoice: "POST /v1/invoices/:id",
  deleteInvoice: "DELETE /v1/invoices/:id",
  finalizeInvoice: "POST /v1/invoices/:id/finalize",
  sendInvoice: "POST /v1/invoices/:id/send",
  voidInvoice: "POST /v1/invoices/:id/void",
  payInvoice: "POST /v1/invoices/:id/pay",
  createInvoiceItem: "POST /v1/invoiceitems",
  updateInvoiceItem: "POST /v1/invoiceitems/:id",
  deleteInvoiceItem: "DELETE /v1/invoiceitems/:id",
  listInvoicePayments: "GET /v1/invoice_payments",
  listTaxRates: "GET /v1/tax_rates",
  createTaxRate: "POST /v1/tax_rates",
  createTransfer: "POST /v1/transfers",
  listTransfers: "GET /v1/transfers",
  getTransfer: "GET /v1/transfers/:id",
  updateTransfer: "POST /v1/transfers/:id",
  getBalance: "GET /v1/balance",
  getBalanceTransaction: "GET /v1/balance_transactions/:id",
  getCharge: "GET /v1/charges/:id",
  createAccount: "POST /v2/core/accounts",
  getAccount: "GET /v2/core/accounts/:id",
  createAccountLink: "POST /v2/core/account_links",
  listWebhookEndpoints: "GET /v1/webhook_endpoints",
  updateWebhookEndpoint: "POST /v1/webhook_endpoints/:id",
  listEventDestinations: "GET /v2/core/event_destinations",
  updateEventDestination: "POST /v2/core/event_destinations/:id",
  listEvents: "GET /v1/events",
} as const;

type RouteValues<T> = T[keyof T];

export type RouteKey = RouteValues<typeof STRIPE_ROUTES>;
