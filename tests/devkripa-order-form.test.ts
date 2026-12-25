import fs from "fs";
import path from "path";
import HandlebarsRuntime from "handlebars/runtime";
import fixture from "./fixtures/devkripa-order-form.json";
import { normalizeInvoiceTemplateState } from "../src/main/invoiceTemplateNormalization";
import template from "../src/templates/devkripa-order-form/template.hbs";
import {
  buildDevKripaView,
  registerDevKripaHelpers,
} from "../src/templates/devkripa-order-form/helpers";
import taxSummaryPartial from "../src/widgets/tax-summary/TaxSummaryTable.hbs";
import hsnSummaryPartial from "../src/widgets/hsn-summary/HsnSummaryTable.hbs";
import paymentTablePartial from "../src/widgets/payment-table/PaymentTable.hbs";
import invoiceStatusPartial from "../src/widgets/invoice-status/InvoiceStatus.hbs";
import { computeTaxSummary } from "../src/widgets/tax-summary/utils";
import { computeHsnSummary } from "../src/widgets/hsn-summary/utils";
import { computePaymentColumns } from "../src/widgets/payment-table/utils";
import brandingPartial from "../src/widgets/refrens-branding/RefrensBranding.hbs";
import ceresImagePartial from "../src/widgets/image/CeresImage.hbs";
import registerFormatCurrencyHelper from "../src/widgets/shared/registerFormatCurrencyHelper";
import registerTaxFlagHelpers from "../src/widgets/shared/registerTaxFlagHelpers";

type Json = Record<string, any>;

const TEMPLATE_DIR = path.join(
  __dirname,
  "../src/templates/devkripa-order-form"
);

const state = (edit?: (invoice: Json) => void): Json => {
  const copy = JSON.parse(JSON.stringify(fixture));
  if (edit) edit(copy.invoice);
  return normalizeInvoiceTemplateState(copy as never) as unknown as Json;
};

const render = (edit?: (invoice: Json) => void): string =>
  template(state(edit));

const view = (edit?: (invoice: Json) => void) =>
  buildDevKripaView(state(edit)) as Json;

beforeAll(() => {
  registerDevKripaHelpers(HandlebarsRuntime);
  registerFormatCurrencyHelper(HandlebarsRuntime);
  registerTaxFlagHelpers(HandlebarsRuntime);
  HandlebarsRuntime.registerHelper(
    "formatPhoneNumber",
    (value: unknown) => `tel(${String(value ?? "")})`
  );
  HandlebarsRuntime.registerHelper(
    "prepareMarkdownViewerData",
    (content: unknown) => ({ content })
  );
  HandlebarsRuntime.registerPartial(
    "MarkdownViewer",
    (context: { content?: string }) =>
      `<div class="md">${context.content}</div>`
  );
  HandlebarsRuntime.registerPartial("TaxSummaryTable", taxSummaryPartial);
  HandlebarsRuntime.registerHelper(
    "computeTaxSummary",
    (items: unknown, options: { hash?: Json }) =>
      computeTaxSummary(Array.isArray(items) ? items : [], {
        isIgst: !!options?.hash?.isIgst,
        isUtgst: !!options?.hash?.isUtgst,
      })
  );
  HandlebarsRuntime.registerPartial("HsnSummaryTable", hsnSummaryPartial);
  HandlebarsRuntime.registerHelper(
    "computeHsnSummary",
    (items: unknown, options: { hash?: Json }) =>
      computeHsnSummary(Array.isArray(items) ? items : [], {
        isIgst: !!options?.hash?.isIgst,
        isUtgst: !!options?.hash?.isUtgst,
      })
  );
  HandlebarsRuntime.registerHelper("amountInWords", () => "words");
  HandlebarsRuntime.registerPartial("PaymentTable", paymentTablePartial);
  HandlebarsRuntime.registerHelper(
    "computePaymentColumns",
    (payments: unknown, options: { hash?: Json }) =>
      computePaymentColumns(Array.isArray(payments) ? payments : [], {
        businessCurrency: options?.hash?.businessCurrency,
        currency: options?.hash?.currency,
      })
  );
  HandlebarsRuntime.registerPartial("RefrensBranding", brandingPartial);
  HandlebarsRuntime.registerPartial("CeresImage", ceresImagePartial);
  HandlebarsRuntime.registerPartial("InvoiceStatus", invoiceStatusPartial);
  HandlebarsRuntime.registerHelper("computeInvoiceStatus", (invoice: Json) => ({
    tags: [
      {
        text: invoice?.status === "PAID" ? "Paid" : "Unpaid",
        finalClass: "invoice-tag",
      },
    ],
  }));
});

describe("devkripa-order-form", () => {
  it("keeps only the allowed template files", () => {
    expect(fs.readdirSync(TEMPLATE_DIR).sort()).toEqual([
      "helpers.ts",
      "index.ts",
      "samples.json",
      "styles.css",
      "template.hbs",
      "version.json",
    ]);
  });

  it("prints the document title as typed", () => {
    expect(render()).toContain(">Order-Form</h1>");
  });

  it("prints this business as the header: invocation, name, subtitle, GSTIN, its fields", () => {
    const html = render();
    expect(html).toContain("|| श्री गणेशाय नमः ||");
    expect(html).toContain(
      '<p class="df-brand-name" dir="auto">DevKripa Tex</p>'
    );
    expect(html).toContain("Pure Viscose Jacquard &amp; Designer Fabric");
    expect(html).toMatch(
      /GSTIN :<\/span> <span class="df-num">24CIGPS1173N1ZV/
    );
    expect(html.match(/df-contact-label">Sales :/g)).toHaveLength(2);
    expect(html).toContain('df-contact-label">Accounts :');
    // The GSTIN prints under the name only, not again on the right.
    expect(html).not.toContain('df-contact-label">GSTIN');
    // The address in two lines: the street, then the city, state, PIN and country.
    expect(html).toMatch(
      /<span class="df-brand-address-line">[^<]*Udhana<\/span><span class="df-brand-address-line">Surat, Gujarat/
    );
  });

  it("puts the buyer and custom fields left, number, date and Mobile right", () => {
    const v = view();
    expect((v.orderLeft as Json[]).map((c) => [c.label, c.value])).toEqual([
      ["M/s", "RADHIKA BOUTIQUE"],
      ["City", "HYDRABAD"],
      // No street: the state and country still print, under the city.
      ["Address", "Telangana, India"],
      ["Transport", "NA"],
      ["Agent", "NA"],
    ]);
    expect(
      (v.orderRight as Json[]).filter((c) => !c.isHidden).map((c) => c.label)
    ).toEqual(["Order No.", "Order Date", "Mobile"]);
  });

  it("prints the buyer's street address and its tax number", () => {
    const left = view((invoice) => {
      invoice.billedTo.address = "12 Market Road";
      invoice.billedTo.pincode = "500001";
      invoice.billedTo.gstin = "36AAAAA0000A1Z5";
    }).orderLeft as Json[];
    const labels = left.map((c) => c.label);
    expect(labels).toContain("Address");
    expect(labels).toContain("GSTIN");
    expect(left.find((c) => c.label === "Address")?.value).toContain(
      "12 Market Road"
    );
  });

  it("prints the item table without a serial column, Sub Total and taxes inside it", () => {
    const html = render();
    expect(html).not.toContain("df-col-serial");
    const v = view();
    expect((v.sumRows as Json[]).map((r) => r.label)).toEqual([
      "Amount",
      "IGST",
    ]);
    expect(v.sumGapSpan).toBe((v.table as Json).colspan - 2);
    expect(html).toContain('class="df-sum ceres-subtotal"');
  });

  it("prints the item's description in its own column beside the name", () => {
    const html = render((inv) => {
      inv.items[0].description = "Soft **viscose** jacquard";
    });
    const cell = html.match(
      /<td[^>]*data-testid="item-description"[^>]*>([\s\S]*?)<\/td>/
    );
    expect(cell && cell[1]).toContain("viscose");
    expect(html).not.toContain("data-ceres-description-inline");
    // Without the business's own Description column, one is added after the name.
    const v = view((inv) => {
      inv.columns = inv.columns.filter((c: Json) => c.label !== "Description");
    });
    const labels = ((v.table as Json).header as Json[]).map((h) => h.key);
    expect(labels.slice(0, 2)).toEqual(["name", "itemDescription"]);
  });

  it("prints the grand total under the fixed Remark box", () => {
    const html = render();
    expect(html.indexOf("Remark:")).toBeLessThan(
      html.indexOf('data-testid="grand-total"')
    );
    expect((view().grand as Json).label).toBe("Total (INR)");
    expect(render((invoice) => delete invoice.notes)).toContain("Remark:");
  });

  it("prints the document notes in the Remark box", () => {
    const html = render();
    expect(html).toMatch(
      /class="df-remark-label">Remark:<\/span>\s*<div class="df-remark-body">(<div class="md">)?THIS IS AN ESTIMATE/
    );
    const empty = render((invoice) => delete invoice.notes);
    expect(empty).toContain("Remark:");
    expect(empty).not.toContain("df-remark-body");
  });

  it("ends with the fixed Notes line, whatever the notes", () => {
    const fixed =
      '<span class="df-notes-label">Notes:</span> <span class="df-notes-body">THIS IS AN ESTIMATE ORDER FORM, AND NOT AN INVOICE.</span>';
    const html = render((invoice) => {
      invoice.notes = "Deliver by Friday";
      invoice.terms = [{ label: "Terms", terms: ["Shown term"] }];
    });
    expect(html).toContain(fixed);
    expect(html.indexOf(fixed)).toBeGreaterThan(html.indexOf("Shown term"));
    expect(render((invoice) => delete invoice.notes)).toContain(fixed);
  });

  it("keeps the stretch space after the totals", () => {
    const html = render();
    expect(html.indexOf('class="df-tail"')).toBeGreaterThan(
      html.indexOf('class="df-sum ceres-subtotal"')
    );
  });

  it("keeps this business in the header on a purchase order and an expenditure (user, 2026-12-15)", () => {
    const vendor = { name: "Om Creation", country: "IN", city: "Sachin" };
    const own = { name: "DevKripa Tex", country: "IN", city: "Surat" };
    // Refrens keeps a sales document this way round: the business is Billed By.
    const sales = view((invoice) => {
      invoice.billType = "QUOTATION";
      invoice.billedBy = own;
      invoice.billedTo = vendor;
    });
    expect(sales.brand.name).toBe("DevKripa Tex");
    expect(sales.buyer.name).toBe("Om Creation");
    // A purchase order and an expenditure keep the vendor in Billed By: the header is still
    // this business, and the vendor is the M/s party.
    const order = view((invoice) => {
      invoice.billType = "PURCHASEORDER";
      invoice.billedBy = vendor;
      invoice.billedTo = own;
    });
    expect(order.brand.name).toBe("DevKripa Tex");
    expect(order.headerAddress).toContain("Surat");
    expect(order.buyer.name).toBe("Om Creation");
    expect(
      order.orderLeft.find((row: Json) => row.key === "buyerName").value
    ).toBe("Om Creation");
    const expense = view((invoice) => {
      invoice.billType = "INVOICE";
      invoice.isExpenditure = true;
      invoice.billedBy = vendor;
      invoice.billedTo = own;
    });
    expect(expense.brand.name).toBe("DevKripa Tex");
    expect(expense.buyer.name).toBe("Om Creation");
  });

  it("prints an expenditure's own number (expenseNumber), labelled as Refrens labels it", () => {
    const cells = (
      view((invoice) => {
        invoice.billType = "INVOICE";
        invoice.isExpenditure = true;
        invoice.expenseNumber = "A00025";
        invoice.invoiceNumber = "";
        invoice.customLabels = {
          ...(invoice.customLabels || {}),
          expenseNumber: "Expense No",
        };
      }).orderRight as Json[]
    ).map((cell) => [cell.key, cell.label, cell.value]);
    expect(cells).toContainEqual(["expenseNumber", "Expense No", "A00025"]);
    // Not on any other document type: an order form keeps its own number.
    expect(
      (view().orderRight as Json[]).some((cell) => cell.key === "expenseNumber")
    ).toBe(false);
  });

  it("fills the header from the business profile when a purchase order carries only a name (user, 2026-12-15)", () => {
    const v = view((invoice) => {
      invoice.billType = "PURCHASEORDER";
      invoice.billedBy = { name: "Om Creation", country: "IN" };
      invoice.billedTo = { name: "DevKripa Tex", country: "IN" };
      invoice.clientProfile = {
        name: "DevKripa Tex",
        country: "IN",
        billedTo: {
          name: "DevKripa Tex",
          address: "Shop 12, Textile Market, Ring Road",
          city: "Surat",
          state: "Gujarat",
          country: "IN",
          gstin: "24AAAAA0000A1Z5",
        },
      };
    });
    expect(v.brand.name).toBe("DevKripa Tex");
    expect(v.headerAddress).toContain("Shop 12, Textile Market, Ring Road");
    expect(JSON.stringify(v.sellerIds)).toContain("24AAAAA0000A1Z5");
    // What the document itself carries always wins over the profile.
    const typed = view((invoice) => {
      invoice.billType = "PURCHASEORDER";
      invoice.billedTo = { name: "DevKripa Tex", city: "Navsari" };
      invoice.clientProfile = { billedTo: { city: "Surat" } };
    });
    expect(typed.headerAddress).toContain("Navsari");
    expect(typed.headerAddress).not.toContain("Surat");
  });

  it("maps the rest: shipping, terms, signature, due date", () => {
    const html = render((invoice) => {
      invoice.dueDate = "2026-09-20";
      invoice.shippedTo = {
        name: "Godown Two",
        country: "IN",
        city: "Hyderabad",
      };
      invoice.terms = [{ label: "Terms", terms: ["Shown term"] }];
      invoice.items[0].description = "Shown description";
      invoice.signature = "https://example.com/sign.png";
    });
    expect(html).toContain("Shown term");
    expect(html).toContain("Shown description");
    expect(html).toContain("example.com/sign.png");
    expect(html).toContain("df-meta-dueDate");
    expect(html).toContain("Godown Two");
  });
});
