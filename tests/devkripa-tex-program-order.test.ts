import fs from "fs";
import path from "path";
import HandlebarsRuntime from "handlebars/runtime";
import fixture from "./fixtures/devkripa-tex-program-order.json";
import { normalizeInvoiceTemplateState } from "../src/main/invoiceTemplateNormalization";
import template from "../src/templates/devkripa-tex-program-order/template.hbs";
import {
  buildDevKripaView,
  registerDevKripaHelpers,
} from "../src/templates/devkripa-tex-program-order/helpers";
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
  "../src/templates/devkripa-tex-program-order"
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

describe("devkripa-tex-program-order", () => {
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
    expect(render()).toContain(">PROGRAM ORDER</h1>");
    expect(
      render((invoice) => {
        invoice.invoiceTitle = "Program Order";
      })
    ).toContain(">Program Order</h1>");
  });

  it("puts custom fields first and the number and date last, with the document's labels", () => {
    const labels = (
      view((invoice) => {
        invoice.customHeaders.push({ label: "Party Ref", value: "R-1" });
        invoice.dueDate = "2026-09-20";
      }).detailCells as Json[]
    ).map((cell) => cell.label);
    expect(labels.slice(0, 2)).toEqual(["MP", "Party Ref"]);
    expect(labels.slice(-2)).toEqual(["Program No", "Program Date"]);
    expect(labels).toContain("Due Date");
  });

  it("prints each item's columns as cards, quantity with its unit", () => {
    const cards = (view().programItems as Json[])[0].cards as Json[];
    expect(cards.map((card) => [card.label, card.value])).toEqual([
      ["MP Design No", "5364(FBS) 5347(DPT) 30 PANNA"],
      ["Design Category", "Kurti + Dupatta 30 Panna"],
      ["Panna Width", "30"],
      ["Base Fabric", "Giraffe"],
      ["Design Type", "Other"],
      ["Order Quantity", "60"],
    ]);
    expect(cards[5].unit).toBe("Piece");
    expect(render()).not.toContain(">Rate:");
  });

  it("prints a configured unit's description, not its code", () => {
    // PCS → PIECES, as set in the business's units (user, 2026-12-14).
    const cards = (
      view((invoice) => {
        invoice.items[0].unit = "PCS";
        invoice.owner = invoice.owner || {};
        invoice.owner.configuration = {
          ...(invoice.owner.configuration || {}),
          units: [
            { key: "NOS", code: "NOS", desc: "NUMBERS" },
            { key: "PCS", code: "PCS", desc: "PIECES" },
          ],
        };
      }).programItems as Json[]
    )[0].cards as Json[];
    expect(cards[5].unit).toBe("PIECES");
  });

  it("draws no page border (user dropped it, 2026-12-14)", () => {
    expect(render()).not.toContain("dk-page-border");
  });

  it("shows only original images in the photo panel", () => {
    const items = view((invoice) => {
      invoice.items[0].originalImages = [];
    }).programItems as Json[];
    expect(items[0].photos).toEqual([]);
    expect(render()).toContain('class="dk-photo"');
  });

  it("prints the notes box with its label and a lone dash as text", () => {
    const html = render();
    // "Label: text" as the item name card (user, 2026-12-14).
    expect(html).toContain('<span class="dk-card-label">Design Note:</span>');
    expect(view().notesPlain).toBe("-");
  });

  it("always prints the fixed note line", () => {
    expect(render((invoice) => delete invoice.notes)).toContain(
      "Please check your design number and other details against the photo once, let us know if any issue."
    );
  });

  it("maps the rest in the card style: parties, description, terms, signature, due date", () => {
    const html = render((invoice) => {
      invoice.dueDate = "2026-09-20";
      // The vendor side of a purchase order (Refrens keeps it in billedBy).
      invoice.billedBy = { name: "Mill One", country: "IN", city: "Surat" };
      invoice.terms = [{ label: "Terms", terms: ["Shown term"] }];
      invoice.items[0].description = "Shown description";
      invoice.signature = "https://example.com/sign.png";
    });
    expect(html).toContain("Shown term");
    expect(html).toContain("Shown description");
    expect(html).toContain("example.com/sign.png");
    expect(html).toContain("dk-meta-dueDate");
    // The other party is hidden for now (user, 2026-12-11).
    expect(html).not.toContain('data-role="billed-to"');
    expect(html).not.toContain("Mill One");
  });

  it("prints this business as the header: name and its fields, never its address", () => {
    const html = render();
    expect(html).toContain(
      '<p class="dk-brand-name" dir="auto">DevKripa Tex</p>'
    );
    // The address never prints in the header (user, 2026-12-21).
    expect(html).not.toContain("dk-brand-address");
    expect(html).not.toContain("Shop 12, Textile Market, Ring Road");
    expect(html).toContain('<span class="dk-contact-label">Himanshu:</span>');
    expect(html).toContain('<span class="dk-contact-label">Accounts:</span>');
    // A phone number typed in a custom field never wraps.
    expect(html).toMatch(
      /<span class="dk-contact-label">Himanshu:<\/span> <span class="dk-contact-value dk-num">/
    );
  });

  // The header address is hidden on every document type and whichever side of the document
  // this business sits on (user, 2026-12-21).
  it("hides the header address on every document type", () => {
    const street = "Shop 12, Textile Market, Ring Road";
    const own = {
      name: "DevKripa Tex",
      address: street,
      city: "Surat",
      state: "Gujarat",
      pincode: "395002",
      country: "IN",
    };
    const other = { name: "Mill One", country: "IN" };
    // The brand block of the header: the logo, the invocation and the name.
    const brandBlock = (html: string): string => {
      const from = html.indexOf('<div class="dk-brand">');
      const to = html.indexOf('<div class="dk-contacts">', from);
      expect(from).toBeGreaterThan(-1);
      expect(to).toBeGreaterThan(from);
      return html.slice(from, to);
    };
    const salesTypes = [
      "INVOICE",
      "QUOTATION",
      "SALESORDER",
      "PROFORMA",
      "DELIVERYCHALLAN",
      "CREDITNOTE",
      "DEBITNOTE",
    ];
    const cases: Array<[string, (invoice: Json) => void]> = [
      // Every sales document: this business is Billed By.
      ...salesTypes.map(
        (billType) =>
          [
            billType,
            (invoice: Json) => {
              invoice.billType = billType;
              invoice.billedBy = own;
              invoice.billedTo = other;
            },
          ] as [string, (invoice: Json) => void]
      ),
      // Purchase documents: Refrens swaps the sides, this business is Billed To.
      [
        "purchase order",
        (invoice) => {
          invoice.billType = "PURCHASEORDER";
          invoice.billedBy = other;
          invoice.billedTo = own;
        },
      ],
      [
        "expenditure",
        (invoice) => {
          invoice.billType = "INVOICE";
          invoice.isExpenditure = true;
          invoice.billedBy = other;
          invoice.billedTo = own;
        },
      ],
      // The header filled from the business profile carries an address too.
      [
        "purchase order from the profile",
        (invoice) => {
          invoice.billType = "PURCHASEORDER";
          invoice.billedBy = other;
          invoice.billedTo = { name: "DevKripa Tex", country: "IN" };
          invoice.clientProfile = { name: "DevKripa Tex", billedTo: own };
        },
      ],
      // No address at all, and an address with no city or state: still no empty line.
      [
        "no address",
        (invoice) => {
          invoice.billType = "INVOICE";
          invoice.billedBy = { name: "DevKripa Tex", country: "IN" };
          invoice.billedTo = other;
        },
      ],
      [
        "street only",
        (invoice) => {
          invoice.billType = "INVOICE";
          invoice.billedBy = { name: "DevKripa Tex", address: street };
          invoice.billedTo = other;
        },
      ],
    ];
    cases.forEach(([name, edit]) => {
      const html = render(edit);
      const block = brandBlock(html);
      expect(`${name}: ${html.includes("dk-brand-address")}`).toBe(
        `${name}: false`
      );
      expect(`${name}: ${block.includes(street)}`).toBe(`${name}: false`);
      expect(`${name}: ${block.includes("Surat")}`).toBe(`${name}: false`);
      // The name itself still prints.
      expect(`${name}: ${block.includes("DevKripa Tex")}`).toBe(
        `${name}: true`
      );
    });
  });

  // User, 2026-12-22: the header never prints the business's GSTIN or PAN; its other fields
  // (phones, email, custom fields) still print.
  it("hides GSTIN and PAN in the header on sales and purchase documents", () => {
    const gstin = "24ABCDE1234F1Z5";
    const pan = "ABCDE1234F";
    const own = {
      name: "DevKripa Tex",
      country: "IN",
      gstin,
      panNumber: pan,
      email: "orders@devkripa.example",
    };
    const other = { name: "Mill One", country: "IN", gstin: "27ZZZZZ9999Z1Z9" };
    const cases: Array<[string, (invoice: Json) => void]> = [
      ...["INVOICE", "QUOTATION", "DELIVERYCHALLAN", "SALESORDER"].map(
        (billType) =>
          [
            billType,
            (invoice: Json) => {
              invoice.billType = billType;
              invoice.billedBy = own;
              invoice.billedTo = other;
            },
          ] as [string, (invoice: Json) => void]
      ),
      [
        "purchase order",
        (invoice) => {
          invoice.billType = "PURCHASEORDER";
          invoice.billedBy = other;
          invoice.billedTo = own;
        },
      ],
    ];
    cases.forEach(([name, edit]) => {
      const fields = view(edit).sellerFields as Json[];
      const keys = fields.map((row) => row.key).join(",");
      const values = fields.map((row) => String(row.value)).join(" ");
      expect(`${name}: ${/gstin|pan/.test(keys)}`).toBe(`${name}: false`);
      expect(`${name}: ${values.includes(gstin) || values.includes(pan)}`).toBe(
        `${name}: false`
      );
      expect(`${name}: ${values.includes("orders@devkripa.example")}`).toBe(
        `${name}: true`
      );
      const html = render(edit);
      const header = html.slice(0, html.indexOf("dk-title"));
      expect(`${name}: ${header.includes(gstin) || header.includes(pan)}`).toBe(
        `${name}: false`
      );
    });
  });

  // Reversed 2026-12-14 (user: nothing hidden unless asked): totals print with or without a
  // money column; before, the mock's price-less order printed none.
  it("prints totals whether or not the items carry a money column", () => {
    expect(render()).toContain('data-section="totals"');
    expect(
      render((invoice) => {
        invoice.columns.find((c: Json) => c.key === "amount").isHidden = false;
      })
    ).toContain('data-section="totals"');
  });

  it("prints one block per line item", () => {
    const html = render((invoice) => {
      invoice.items.push({ ...invoice.items[0], _id: "i2", name: "Second" });
    });
    expect(html.match(/data-section="items"/g)).toHaveLength(2);
    expect(
      html.match(/class="dk-section dk-details"|data-section="details"/g)
    ).toHaveLength(1);
  });

  it("prints the fixed note last when the document has no contact details", () => {
    const html = render((invoice) => {
      invoice.signature = "https://example.com/sign.png";
    });
    const sections = [...html.matchAll(/data-section="([a-z-]+)"/g)].map(
      (match) => match[1]
    );
    expect(sections[sections.length - 1]).toBe("fixed-note");
  });

  it("prints Shipped From / Shipped To / Transport under Billed By and the title", () => {
    const html = render((invoice) => {
      invoice.shippedFrom = {
        name: "Dispatch Godown",
        city: "Surat",
        country: "IN",
      };
      invoice.shippedTo = { name: "Mill Two", city: "Pune", country: "IN" };
      invoice.showShippingDetails = true;
    });
    const parties = html.indexOf('data-section="parties"');
    expect(parties).toBeGreaterThan(html.indexOf('data-section="billed-by"'));
    // The title block first, then the cards (user, 2026-12-14).
    expect(parties).toBeGreaterThan(html.indexOf('data-role="title"'));
    expect(html).toContain("Mill Two");
  });

  it("titles the bank card Bank Details", () => {
    const html = render((invoice) => {
      invoice.bankAccount = {
        bank: "HDFC Bank",
        accountNo: "50200012345678",
        ifsc: "HDFC0001234",
      };
      invoice.paymentOptions = { accountTransfer: true };
    });
    expect(html).not.toContain("Account Details");
    expect(html).toContain("Bank Details");
  });

  it("always prints the totals, even when no price column shows (user, 2026-12-14)", () => {
    const html = render((invoice) => {
      invoice.columns = (invoice.columns || []).map((column: Json) =>
        [
          "rate",
          "amount",
          "total",
          "igst",
          "cgst",
          "sgst",
          "discount",
        ].includes(column.key)
          ? { ...column, isHidden: true }
          : column
      );
    });
    expect(html).toContain('data-section="money"');
    expect(html).toContain("data-ceres-subtotal");
    expect(html).toContain("data-ceres-total-in-words");
  });

  it("hides the totals card with Show Total in Words off (user, 2026-12-14)", () => {
    const off = render((invoice) => {
      invoice.hideTotalInWords = true;
    });
    expect(off).toMatch(/dk-totals-card is-hidden-by-words-setting/);
    expect(render()).not.toMatch(/dk-totals-card is-hidden-by-words-setting/);
  });

  it("keeps Refrens' Hide Totals setting", () => {
    const html = render((invoice) => {
      invoice.hideTotals = true;
    });
    expect(html).toContain("is-hidden-by-totals");
  });

  // The contact line comes under the fixed note, last of all (user, 2026-12-14).
  it("prints the enquiry line (contact email and phone) after the fixed note, last", () => {
    const html = render((invoice) => {
      invoice.contact = { email: "orders@example.com", phone: "+919800000000" };
    });
    const at = html.indexOf('data-section="enquiry"');
    expect(at).toBeGreaterThan(0);
    expect(html).toContain("orders@example.com");
    expect(at).toBeGreaterThan(html.indexOf('data-section="fixed-note"'));
    const sections = [...html.matchAll(/data-section="([a-z-]+)"/g)].map(
      (match) => match[1]
    );
    expect(sections[sections.length - 1]).toBe("enquiry");
  });

  it("prints item group names and group sub totals (user, 2026-12-14)", () => {
    const html = render((invoice) => {
      const first = invoice.items[0];
      invoice.items = [
        { name: "A. OUTDOOR UNITS", group: true, _id: "g1" },
        { ...first, _id: "i1" },
        { name: "B. INDOOR UNITS", group: true, _id: "g2" },
        { ...first, _id: "i2", name: "Second" },
      ];
      invoice.advanceOptions = {
        ...(invoice.advanceOptions || {}),
        hideGroupSubTotal: false,
      };
    });
    expect(html).toContain("A. OUTDOOR UNITS");
    expect(html).toContain("B. INDOOR UNITS");
    expect(html.indexOf("A. OUTDOOR UNITS")).toBeLessThan(
      html.indexOf("B. INDOOR UNITS")
    );
  });

  it("always prints a Sub Total row, also without tax or discount (user, 2026-12-14)", () => {
    const html = render((invoice) => {
      invoice.totals = {
        ...(invoice.totals || {}),
        subTotal: 500,
        amount: 500,
        total: 500,
        discount: 0,
      };
    });
    expect(html).toMatch(/data-ceres-subtotal-row="(subTotal|amount)"/);
  });

  it("keeps this business in the header on a purchase order and an expenditure (user, 2026-12-15)", () => {
    const vendor = { name: "Electronics Supplier", country: "IN" };
    const own = { name: "Devkripa Tex", city: "Surat", country: "IN" };
    // Refrens keeps a sales document this way round: the business is Billed By.
    const sales = view((invoice) => {
      invoice.billType = "INVOICE";
      invoice.billedBy = own;
      invoice.billedTo = vendor;
    });
    expect(sales.brand.name).toBe("Devkripa Tex");
    // A purchase order and an expenditure keep the vendor in Billed By: the header is still
    // this business, never the vendor.
    const order = view((invoice) => {
      invoice.billType = "PURCHASEORDER";
      invoice.billedBy = vendor;
      invoice.billedTo = own;
    });
    expect(order.brand.name).toBe("Devkripa Tex");
    expect(order.headerAddress).toContain("Surat");
    expect(order.buyer.name).toBe("Electronics Supplier");
    const expense = view((invoice) => {
      invoice.billType = "INVOICE";
      invoice.isExpenditure = true;
      invoice.billedBy = vendor;
      invoice.billedTo = own;
    });
    expect(expense.brand.name).toBe("Devkripa Tex");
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
      }).detailCells as Json[]
    ).map((cell) => [cell.key, cell.label, cell.value]);
    expect(cells).toContainEqual(["expenseNumber", "Expense No", "A00025"]);
    // Not on any other document type: a purchase order keeps its own number.
    expect(
      (view().detailCells as Json[]).some(
        (cell) => cell.key === "expenseNumber"
      )
    ).toBe(false);
  });

  it("fills the header from the business profile when a purchase order carries only a name (user, 2026-12-15)", () => {
    const v = view((invoice) => {
      invoice.billType = "PURCHASEORDER";
      invoice.billedBy = { name: "Electronics Supplier", country: "IN" };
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
          email: "orders@devkripa.example",
        },
      };
    });
    expect(v.brand.name).toBe("DevKripa Tex");
    expect(v.headerAddress).toContain("Shop 12, Textile Market, Ring Road");
    expect(JSON.stringify(v.sellerFields)).toContain("orders@devkripa.example");
    // GSTIN never prints in the header (user, 2026-12-22), even when filled from the profile.
    expect(JSON.stringify(v.sellerFields)).not.toContain("24AAAAA0000A1Z5");
    // What the document itself carries always wins over the profile.
    const typed = view((invoice) => {
      invoice.billType = "PURCHASEORDER";
      invoice.billedTo = { name: "DevKripa Tex", city: "Navsari" };
      invoice.clientProfile = { billedTo: { city: "Surat" } };
    });
    expect(typed.headerAddress).toContain("Navsari");
    expect(typed.headerAddress).not.toContain("Surat");
  });

  it("orders the closing blocks: notes, T&C, attachments, additional info, summaries, signature, note", () => {
    const html = render((invoice) => {
      invoice.terms = [{ label: "Terms", terms: ["Shown term"] }];
      invoice.notes = "Use digital print.";
      invoice.attachments = ["https://example.com/order-sheet.pdf"];
      invoice.customFooters = [
        { label: "Transporter", value: "Shree Roadways" },
      ];
      invoice.signature = "https://example.com/sign.png";
    });
    const order = [
      'data-section="notes"',
      'data-section="terms"',
      'data-section="attachments"',
      'data-section="additional"',
      'data-section="hsn"',
      'data-section="tax-summary"',
      'data-testid="signature"',
      'data-section="fixed-note"',
    ].map((hook) => html.indexOf(hook));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});
