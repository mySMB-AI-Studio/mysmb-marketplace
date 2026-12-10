import { describe, it, expect, vi } from "vitest";
// Our Xero server's tests for this calculation, moved here with the code
// (myhub-mcp-servers tests/integrations/xero-accounting/api/expense-reimbursement-batches.test.ts).
// Only the imports changed.
import { xeroCalc } from "../plugins/xero-accounting/widget-elements/src/index";
type XeroClient = any;
const { getExpenseReimbursementBatches } = xeroCalc.expenseReimbursementBatches;

const REIMBURSEMENT_CODE = "463";
const OTHER_CODE = "400";

// list_invoices' own response never carries LineItems (confirmed live) --
// only get_invoice's single-ID detail fetch does. `summaries` stands in for
// the list response (just enough to drive the per-ID detail fetch);
// `detailsById` stands in for what get_invoice returns for each one.
function makeClient(summaries: Array<{ InvoiceID: string }>, detailsById: Record<string, unknown>) {
  const get = vi.fn(async (path: string) => {
    if (path === "/Invoices") return { Invoices: summaries };
    const id = path.replace("/Invoices/", "");
    if (detailsById[id]) return { Invoices: [detailsById[id]] };
    throw new Error(`Unexpected path: ${path}`);
  });
  const stub = { get, post: vi.fn(), put: vi.fn(), delete: vi.fn() };
  return { stub, client: stub as unknown as XeroClient };
}

describe("getExpenseReimbursementBatches", () => {
  it("groups multiple bills for the same employee into one total with every bill's detail collected", async () => {
    const { client } = makeClient(
      [{ InvoiceID: "inv-1" }, { InvoiceID: "inv-2" }],
      {
        "inv-1": {
          InvoiceID: "inv-1", InvoiceNumber: "BILL-1", Total: 45.5, AmountDue: 45.5,
          Contact: { ContactID: "emp-1", Name: "Jordan Lee" },
          LineItems: [{ AccountCode: REIMBURSEMENT_CODE, LineAmount: 45.5 }],
        },
        "inv-2": {
          InvoiceID: "inv-2", InvoiceNumber: "BILL-2", Total: 12.25, AmountDue: 12.25,
          Contact: { ContactID: "emp-1", Name: "Jordan Lee" },
          LineItems: [{ AccountCode: REIMBURSEMENT_CODE, LineAmount: 12.25 }],
        },
      },
    );

    const result = (await getExpenseReimbursementBatches(client, { accountCode: REIMBURSEMENT_CODE })) as Record<string, unknown>;
    const employees = result.employees as Array<Record<string, unknown>>;

    expect(result.employeeCount).toBe(1);
    expect(employees[0]).toMatchObject({
      contactId: "emp-1", contactName: "Jordan Lee", total: 57.75, amountDueTotal: 57.75, billCount: 2, hasOtherCharges: false,
      bills: [
        { invoiceId: "inv-1", invoiceNumber: "BILL-1", lineAmount: 45.5, amountDue: 45.5, hasOtherCharges: false },
        { invoiceId: "inv-2", invoiceNumber: "BILL-2", lineAmount: 12.25, amountDue: 12.25, hasOtherCharges: false },
      ],
    });
    expect(result.grandTotal).toBe(57.75);
    expect(result.grandAmountDueTotal).toBe(57.75);
  });

  it("does NOT flag hasOtherCharges just from GST -- a single reimbursement line with tax still has amountDue > lineAmount", async () => {
    // Confirmed live: a real $45.50 single-line reimbursement bill came back
    // with AmountDue 50.05 purely from GST. That's not "other charges".
    const { client } = makeClient(
      [{ InvoiceID: "inv-1" }],
      {
        "inv-1": {
          InvoiceID: "inv-1", Total: 50.05, AmountDue: 50.05,
          Contact: { ContactID: "emp-1", Name: "Jordan Lee" },
          LineItems: [{ AccountCode: REIMBURSEMENT_CODE, LineAmount: 45.5 }],
        },
      },
    );
    const result = (await getExpenseReimbursementBatches(client, { accountCode: REIMBURSEMENT_CODE })) as Record<string, unknown>;
    const employees = result.employees as Array<Record<string, unknown>>;
    expect(employees[0].hasOtherCharges).toBe(false);
    expect((employees[0].bills as Array<Record<string, unknown>>)[0]).toMatchObject({ lineAmount: 45.5, amountDue: 50.05, hasOtherCharges: false });
  });

  it("flags hasOtherCharges when a bill has a line item on a different account, regardless of amounts", async () => {
    const { client } = makeClient(
      [{ InvoiceID: "inv-1" }],
      {
        "inv-1": {
          InvoiceID: "inv-1", InvoiceNumber: "BILL-1", Total: 110, AmountDue: 110,
          Contact: { ContactID: "emp-1", Name: "Jordan Lee" },
          LineItems: [
            { AccountCode: REIMBURSEMENT_CODE, LineAmount: 30 },
            { AccountCode: OTHER_CODE, LineAmount: 70 },
          ],
        },
      },
    );
    const result = (await getExpenseReimbursementBatches(client, { accountCode: REIMBURSEMENT_CODE })) as Record<string, unknown>;
    const employees = result.employees as Array<Record<string, unknown>>;
    expect(employees[0]).toMatchObject({ total: 30, amountDueTotal: 110, hasOtherCharges: true });
    expect((employees[0].bills as Array<Record<string, unknown>>)[0]).toMatchObject({ lineAmount: 30, amountDue: 110, hasOtherCharges: true });
  });

  it("keeps separate employees separate and sorts by total descending", async () => {
    const { client } = makeClient(
      [{ InvoiceID: "inv-1" }, { InvoiceID: "inv-2" }],
      {
        "inv-1": { InvoiceID: "inv-1", Contact: { ContactID: "emp-1", Name: "Small Claim" }, LineItems: [{ AccountCode: REIMBURSEMENT_CODE, LineAmount: 10 }] },
        "inv-2": { InvoiceID: "inv-2", Contact: { ContactID: "emp-2", Name: "Big Claim" }, LineItems: [{ AccountCode: REIMBURSEMENT_CODE, LineAmount: 500 }] },
      },
    );
    const result = (await getExpenseReimbursementBatches(client, { accountCode: REIMBURSEMENT_CODE })) as Record<string, unknown>;
    const employees = result.employees as Array<Record<string, unknown>>;
    expect(employees.map((e) => e.contactName)).toEqual(["Big Claim", "Small Claim"]);
    expect(result.grandTotal).toBe(510);
  });

  it("ignores bills whose line items are coded to a different account", async () => {
    const { client } = makeClient(
      [{ InvoiceID: "inv-1" }],
      { "inv-1": { InvoiceID: "inv-1", Contact: { ContactID: "emp-1", Name: "Jordan Lee" }, LineItems: [{ AccountCode: OTHER_CODE, LineAmount: 999 }] } },
    );
    const result = (await getExpenseReimbursementBatches(client, { accountCode: REIMBURSEMENT_CODE })) as Record<string, unknown>;
    expect(result.employeeCount).toBe(0);
    expect(result.grandTotal).toBe(0);
  });

  it("only sums line items on the matching account when a bill mixes multiple accounts", async () => {
    const { client } = makeClient(
      [{ InvoiceID: "inv-1" }],
      {
        "inv-1": {
          InvoiceID: "inv-1", Contact: { ContactID: "emp-1", Name: "Jordan Lee" },
          LineItems: [
            { AccountCode: REIMBURSEMENT_CODE, LineAmount: 30 },
            { AccountCode: OTHER_CODE, LineAmount: 70 },
          ],
        },
      },
    );
    const result = (await getExpenseReimbursementBatches(client, { accountCode: REIMBURSEMENT_CODE })) as Record<string, unknown>;
    const employees = result.employees as Array<Record<string, unknown>>;
    expect(employees[0].total).toBe(30);
  });

  it("skips a matching bill with no Contact (can't attribute it to an employee)", async () => {
    const { client } = makeClient(
      [{ InvoiceID: "inv-1" }],
      { "inv-1": { InvoiceID: "inv-1", LineItems: [{ AccountCode: REIMBURSEMENT_CODE, LineAmount: 100 }] } },
    );
    const result = (await getExpenseReimbursementBatches(client, { accountCode: REIMBURSEMENT_CODE })) as Record<string, unknown>;
    expect(result.employeeCount).toBe(0);
  });

  it("skips an invoice whose detail fetch fails, without failing the whole summary", async () => {
    const { client } = makeClient(
      [{ InvoiceID: "inv-bad" }, { InvoiceID: "inv-good" }],
      { "inv-good": { InvoiceID: "inv-good", Contact: { ContactID: "emp-1", Name: "Jordan Lee" }, LineItems: [{ AccountCode: REIMBURSEMENT_CODE, LineAmount: 40 }] } },
    );
    const result = (await getExpenseReimbursementBatches(client, { accountCode: REIMBURSEMENT_CODE })) as Record<string, unknown>;
    expect(result.grandTotal).toBe(40);
  });

  it("requests only AUTHORISED ACCPAY bills", async () => {
    const { stub, client } = makeClient([], {});
    await getExpenseReimbursementBatches(client, { accountCode: REIMBURSEMENT_CODE });
    expect(stub.get).toHaveBeenCalledWith("/Invoices", expect.objectContaining({ where: 'Type=="ACCPAY"&&Status=="AUTHORISED"' }));
  });

  it("makes no write calls -- only GET requests", async () => {
    const { stub, client } = makeClient([], {});
    await getExpenseReimbursementBatches(client, { accountCode: REIMBURSEMENT_CODE });
    expect(stub.post).not.toHaveBeenCalled();
    expect(stub.put).not.toHaveBeenCalled();
    expect(stub.delete).not.toHaveBeenCalled();
  });
});
