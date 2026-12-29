import { createInvoiceAdapter } from "../src/invoice.js";
export { createInvoiceAdapter };

// Preserve the original Invoice 201 API and its deployment.
export const { invoiceQuote, checkOrder, replacement, nextAction } = createInvoiceAdapter("experimental");
