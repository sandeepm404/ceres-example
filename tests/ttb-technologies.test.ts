import fs from "fs";
// eslint-disable-next-line import/no-extraneous-dependencies -- comes with Jest
import { JSDOM } from "jsdom";
import path from "path";
import HandlebarsRuntime from "handlebars/runtime";
import fixture from "./fixtures/ttb-technologies.json";
import { normalizeInvoiceTemplateState } from "../src/main/invoiceTemplateNormalization";
import template from "../src/templates/ttb-technologies/template.hbs";
import {
  buildTtbTechnologiesView,
  registerTtbTechnologiesHelpers,
  boldParts,
  htmlToMarkdown,
  hugDescriptionLabels,
  joinTableCells,
  joinTableParts,
  prepareSpecification,
  isPurchaseSide,
  planTableLayout,
  flowBreakFills,
  flowFiller,
  stretchPrintRules,
} from "../src/templates/ttb-technologies/helpers";
import taxSummaryPartial from "../src/widgets/tax-summary/TaxSummaryTable.hbs";
import hsnSummaryPartial from "../src/widgets/hsn-summary/HsnSummaryTable.hbs";
import paymentTablePartial from "../src/widgets/payment-table/PaymentTable.hbs";
import brandingPartial from "../src/widgets/refrens-branding/RefrensBranding.hbs";
import ceresImagePartial from "../src/widgets/image/CeresImage.hbs";
import ceresImageGalleryPartial from "../src/widgets/image/CeresImageGallery.hbs";
import invoiceStatusPartial from "../src/widgets/invoice-status/InvoiceStatus.hbs";
import { computeTaxSummary } from "../src/widgets/tax-summary/utils";
import { computeHsnSummary } from "../src/widgets/hsn-summary/utils";
import { computePaymentColumns } from "../src/widgets/payment-table/utils";
import { prepareImageGallery } from "../src/widgets/image/utils";
import registerFormatCurrencyHelper from "../src/widgets/shared/registerFormatCurrencyHelper";
import registerTaxFlagHelpers from "../src/widgets/shared/registerTaxFlagHelpers";

type Json = Record<string, any>;

const TEMPLATE_DIR = path.join(__dirname, "../src/templates/ttb-technologies");

/* A fresh, mutable copy of the fixture's wrapped payload. */
const payload = (edit?: (invoice: Json, root: Json) => void): Json => {
  const copy = JSON.parse(JSON.stringify(fixture));
  if (edit) edit(copy.invoice, copy);
  return copy;
};

const state = (edit?: (invoice: Json, root: Json) => void): Json =>
  normalizeInvoiceTemplateState(payload(edit) as never) as unknown as Json;

const render = (edit?: (invoice: Json, root: Json) => void): string =>
  template(state(edit));

const view = (edit?: (invoice: Json, root: Json) => void) =>
  buildTtbTechnologiesView(state(edit));

beforeAll(() => {
  registerTtbTechnologiesHelpers(HandlebarsRuntime);
  registerFormatCurrencyHelper(HandlebarsRuntime);
  registerTaxFlagHelpers(HandlebarsRuntime);

  HandlebarsRuntime.registerHelper(
    "formateShortDateWithOffset",
    (value: unknown) => `date(${String(value ?? "")})`
  );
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
  HandlebarsRuntime.registerPartial(
    "CeresImageGallery",
    ceresImageGalleryPartial
  );
  HandlebarsRuntime.registerHelper(
    "prepareImageGallery",
    (images: unknown, options: { hash?: Json }) =>
      prepareImageGallery(images as never, {
        variant: options?.hash?.variant,
        alt: options?.hash?.alt,
      })
  );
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

const row = (rows: Json[], label: string) =>
  rows.find((entry) => entry.label.toLowerCase() === label.toLowerCase());

describe("ttb-technologies files", () => {
  it("holds only the files a template may have", () => {
    expect(fs.readdirSync(TEMPLATE_DIR).sort()).toEqual([
      "helpers.ts",
      "index.ts",
      "samples.json",
      "styles.css",
      "template.hbs",
      "version.json",
    ]);
  });
});

describe("ttb-technologies quotation", () => {
  it("prints no title, the number and the date in the first row", () => {
    const result = view();
    expect(result.title).toBe("");
    expect(result.number).toEqual({
      label: "Quotation No",
      value: "TTB/26-27/0001",
    });
    expect(result.date?.label).toBe("Quotation Date");
  });

  it("prints no title or subtitle on any document, the copy's mark kept", () => {
    ["QUOTATION", "INVOICE", "PURCHASEORDER", "DELIVERYCHALLAN"].forEach(
      (billType) => {
        const html = render((invoice, root) => {
          invoice.billType = billType;
          invoice.invoiceTitle = "Renamed document";
          invoice.invoiceSubTitle = "Subtitle";
          root.copy = "Original for Recipient";
        });
        expect(html).not.toMatch(/Renamed document|Subtitle/);
        expect(html).toContain("Original for Recipient");
        expect(html.includes('class="tb-status')).toBe(
          billType !== "QUOTATION" && html.includes("invoice-tag")
        );
      }
    );
  });

  it("closes the items on one TOTAL row when nothing else makes up the total", () => {
    expect(view().totals.inTable).toBe(true);
  });

  it("prints the totals in full when a discount would be lost", () => {
    const result = view((invoice) => {
      invoice.finalTotal = {
        ...invoice.finalTotal,
        discount: 50000,
        amount: 1875000,
        igst: 337500,
        total: 2212500,
      };
    });
    expect(result.totals.inTable).toBe(false);
  });

  it("prints only the document's own notes in the notes box", () => {
    const html = render((invoice) => {
      invoice.notes = "My own note";
    });
    expect(html).toContain("My own note");
    expect(html).not.toMatch(/We agree to supply|Applicable : FOB/i);
    expect(view().statement?.title).toBe("Notes");
  });

  it("fills TTB's supply statement with the document's own total when it has no notes", () => {
    const statement = (edit: (invoice: Json) => void = () => undefined) =>
      view((invoice) => {
        invoice.notes = "";
        edit(invoice);
      }).statement;
    const total = (value: number) => (invoice: Json) => {
      invoice.finalTotal = { ...invoice.finalTotal, total: value };
    };
    expect(statement()?.title).toBe(
      "TRANSPORTATION EXTRA AS APPLICABLE : FOB GUWAHATI"
    );
    expect(statement()?.blocks.join()).toContain(
      "**Rs. 22,71,500/-** (Amount in figures) **Twenty Two Lakh Seventy One Thousand Five Hundred Only (amount in words)**"
    );
    expect(statement(total(849600))?.blocks.join()).toContain(
      "**Rs. 8,49,600/-** (Amount in figures) **Eight Lakh Forty Nine Thousand Six Hundred Only (amount in words)**"
    );
    const paise = statement(total(849600.5))?.blocks.join();
    expect(paise).toContain("**Rs. 8,49,600.50**");
    expect(paise).toMatch(/Rupees And Fifty Paise Only/);
  });

  it("keeps the supply statement off every other document", () => {
    const edits: Array<(invoice: Json) => void> = [
      (invoice) => {
        invoice.billedBy.name = "Another Business";
      },
      (invoice) => {
        invoice.billType = "PURCHASEORDER";
      },
      (invoice) => {
        invoice.billType = "CREDITNOTE";
      },
      (invoice) => {
        invoice.hideTotals = true;
      },
      (invoice) => {
        invoice.hideNotes = true;
      },
      (invoice) => {
        invoice.finalTotal = { ...invoice.finalTotal, total: 0 };
      },
    ];
    edits.forEach((edit) => {
      const result = view((invoice) => {
        invoice.notes = "";
        edit(invoice);
      });
      expect(result.statement).toBeNull();
    });
  });

  it("keeps an own notes heading", () => {
    expect(
      view((invoice) => {
        invoice.customLabels.notes = "Freight";
      }).statement?.title
    ).toBe("Freight");
  });
});

describe("ttb-technologies other documents", () => {
  const purchaseOrder = (invoice: Json) => {
    invoice.billType = "PURCHASEORDER";
    invoice.invoiceTitle = "Purchase Order";
    invoice.invoiceNumber = "PO-12";
    invoice.customLabels = {};
    [invoice.billedBy, invoice.billedTo] = [invoice.billedTo, invoice.billedBy];
  };

  it("keeps the own business in the letterhead of a purchase order", () => {
    const own = view().letterhead?.name;
    const result = view(purchaseOrder);
    expect(own).toBeTruthy();
    expect(result.letterhead?.name).toBe(own);
    expect(result.number?.label).toBe("Purchase Order No");
    expect(result.totals.inTable).toBe(false);
  });

  it("numbers an expenditure by its expense number, the vendor's bill below", () => {
    const result = view((invoice) => {
      invoice.isExpenditure = true;
      invoice.billType = "INVOICE";
      invoice.expenseNumber = "EXP-0031";
      invoice.invoiceNumber = "V-7";
      invoice.customLabels = {};
    });
    expect(result.number).toEqual({
      label: "Expense No",
      value: "EXP-0031",
    });
    expect(result.rows.map((entry: Json) => entry.value)).toContain("V-7");
  });

  it("prints a custom field's label without its own colon", () => {
    const result = view((invoice) => {
      invoice.customHeaders = [{ label: "PORT OF LOADING:", value: "Kolkata" }];
    });
    expect(row(result.rows, "PORT OF LOADING")?.value).toBe("Kolkata");
  });

  it("keeps a table in the item's column unless the description is full width", () => {
    const table = "|DESCRIPTION||\n|---|---|\n|MODEL NUMBER|X-1|";
    const withTable = (invoice: Json) => {
      invoice.items = [{ ...invoice.items[0], description: table }];
    };
    const inline = view(withTable).table.rows[0] as Json;
    expect(inline.detailInline).toBe(true);
    const wide = view((invoice) => {
      withTable(invoice);
      invoice.columns = invoice.columns.map((column: Json) => ({
        ...column,
        isHidden: false,
      }));
    }).table;
    expect(wide.header).toHaveLength(7);
    expect(wide.rows[0]).toMatchObject({
      detailInline: true,
      detailRow: false,
    });
    const full = view((invoice) => {
      withTable(invoice);
      invoice.advanceOptions = {
        ...invoice.advanceOptions,
        isDescriptionFullWidth: true,
      };
    }).table.rows[0] as Json;
    expect(full).toMatchObject({ detailRow: true, detailSpansAll: true });
  });
});

describe("ttb-technologies bold text", () => {
  it("finds what the business made bold in a plain field", () => {
    expect(boldParts("a **b** c <b>d</b>")).toEqual([
      { text: "a ", bold: false },
      { text: "b", bold: true },
      { text: " c ", bold: false },
      { text: "d", bold: true },
    ]);
    expect(boldParts("2450 ** 536 ** 10")).toEqual([
      { text: "2450 ** 536 ** 10", bold: false },
    ]);
  });

  it("prints bold terms, still escaping their text", () => {
    const html = render((invoice) => {
      invoice.terms = [{ label: "Terms", terms: ["Pay **now <i>**"] }];
    });
    expect(html).toContain("<p>Pay <strong>now &lt;i&gt;</strong></p>");
  });

  it("reads bold saved as HTML in the notes, and keeps their links", () => {
    const blocks = view((invoice) => {
      invoice.notes = 'Price <b>Rs. 5</b> <a href="https://example.com">x</a>';
    }).statement?.blocks;
    expect(blocks).toEqual([
      'Price **Rs. 5** <a href="https://example.com">x</a>',
    ]);
  });

  it("makes nothing bold by itself", () => {
    expect(prepareSpecification("| MODEL NUMBER | X-1 |")).toBe(
      "| MODEL NUMBER | X-1 |"
    );
  });
});

describe("ttb-technologies table cells of several lines", () => {
  const rest = "\n| --- | --- |\n| c | d |";

  it("keeps <br> inside a cell, and breaks the line anywhere else", () => {
    expect(
      htmlToMarkdown(`Intro<br/>two\n\n| a<br>a2 | <b>b</b><br />b2 |${rest}`)
    ).toBe(`Intro\ntwo\n\n| a<br>a2 | **b**<br>b2 |${rest}`);
    expect(htmlToMarkdown("a | b<br>c")).toBe("a | b\nc");
  });

  it("puts a row saved with plain line breaks back on one line", () => {
    expect(joinTableCells(`| a\na2 | b\nb2 |${rest}`)).toBe(
      `| a<br>a2 | b<br>b2 |${rest}`
    );
  });

  it("leaves rows without a closing pipe and text without a table alone", () => {
    const open = "| a | b\n| --- | --- |\n| c | d\n| e | f |";
    expect(joinTableCells(open)).toBe(open);
    expect(joinTableCells("| a\nb |")).toBe("| a\nb |");
  });
});

describe("ttb-technologies tables saved in parts", () => {
  const first = "| DESCRIPTION |  |\n| --- | --- |\n| MOTOR | 5 HP |";
  const more = "\n| --- | --- |\n| WEIGHT | 10 KGS |";

  it("carries a table with an empty heading on in the table above", () => {
    const joined = `${first}\n| WEIGHT | 10 KGS |`;
    ["\n\n", "\n\n<br>\n\n"].forEach((gap) =>
      expect(joinTableParts(`${first}${gap}|  |  |${more}`)).toBe(joined)
    );
    expect(htmlToMarkdown(`${first}\n\n| <br> | ** ** |${more}`)).toBe(joined);
    expect(joinTableParts(`${first}\n\n|  |  |${more}\n\n|  |  |${more}`)).toBe(
      `${joined}\n| WEIGHT | 10 KGS |`
    );
  });

  it("empties a heading with nothing to read, and keeps one filled cell", () => {
    ["| <br> | &nbsp; |", "| ** ** | **** |", "| <b></b> | \u200b |"].forEach(
      (head) => expect(joinTableParts(`${head}${more}`)).toBe(`|  |  |${more}`)
    );
    ["| SIZE |  |", "|  | <b>MM</b> |"].forEach((head) =>
      expect(joinTableParts(`${head}${more}`)).toBe(`${head}${more}`)
    );
  });

  it("widens the table for a part with more columns", () => {
    expect(
      joinTableParts(
        `${first}\n\n|  |  |  |\n| --- | --- | --- |\n| a\\|b | c | d |`
      )
    ).toBe(
      "| DESCRIPTION |  |  |\n| --- | --- | --- |\n| MOTOR | 5 HP |\n| a\\|b | c | d |"
    );
  });

  it("keeps a table with its own heading, or after text, apart", () => {
    [
      `${first}\n\n| SIZE |  |${more}`,
      `${first}\n\nMore\n\n|  |  |${more}`,
      `|  |  |${more}`,
      `${first}\n|  |  |\n| b | c |`,
      "a\n\nb",
    ].forEach((source) => expect(joinTableParts(source)).toBe(source));
  });
});

describe("ttb-technologies settings the shared normalizer leaves out", () => {
  it("prints the in-table Total row unless it is switched off", () => {
    const shown = (edit?: (invoice: Json) => void) =>
      view((invoice) => {
        invoice.billType = "INVOICE";
        if (edit) edit(invoice);
      }).table.footer.show;
    expect(shown()).toBe(true);
    expect(
      shown((invoice) => {
        invoice.showTotalsRow = false;
        // A discount keeps the totals in full under the table.
        invoice.discount = { amount: 10, discountType: "AMOUNT" };
        invoice.totals = { ...invoice.totals, discount: 10 };
      })
    ).toBe(false);
  });
});

describe("ttb-technologies terms and labels", () => {
  it("ticks a term's own points under it", () => {
    const result = view((invoice) => {
      invoice.terms = [
        {
          label: "Terms",
          terms: ["Pay first", "WARRANTY :", "\u2713 one\n\u2713 two"],
        },
      ];
    });
    const { items } = result.terms[0];
    expect(items).toHaveLength(2);
    expect(items[1].points).toEqual(["one", "two"]);
  });

  it("prints every field under the name Refrens gives it", () => {
    const html = render((invoice) => {
      invoice.customLabels = {};
      ["billedBy", "billedTo"].forEach((side) => {
        invoice[side].phone = "+919876543210";
        invoice[side].gstin = "18ABCDE1234F1Z5";
        invoice[side].panNumber = "ABCDE1234F";
      });
    });
    ["Phone :", "GSTIN :", ">Phone<", ">GSTIN<", ">PAN<"].forEach((label) =>
      expect(html).toContain(label)
    );
    expect(html).toContain("Quotation No<");
    expect(html).not.toMatch(/\bPh :|GSTN|SL NO|Phone Number|PAN Number/);
  });

  it("lists the header's phones, tax numbers and own fields in one order", () => {
    const labels = view((invoice) => {
      invoice.customLabels = {};
      Object.assign(invoice.billedBy, {
        phone: "+919876543210",
        gstin: "18ABCDE1234F1Z5",
        panNumber: "ABCDE1234F",
        customFields: [
          { label: "Text", value: "HDFC0003688" },
          { label: "Phone 2", value: "88225 53433" },
        ],
      });
    }).letterhead?.fields.map((field) => field.label);
    expect(labels).toEqual(["Phone", "Phone 2", "GSTIN", "PAN", "Text"]);
  });

  it("prints a field the business saved twice once", () => {
    const fields = view((invoice) => {
      invoice.customLabels = {};
      Object.assign(invoice.billedBy, {
        phone: "",
        gstin: "",
        panNumber: "",
        additionalIds: [{ label: "Text", value: "Custom Value" }],
        customFields: [
          { label: "Text:", value: "Custom Value" },
          { label: "Test", value: "Dummmy" },
          { label: "Test", value: "Another" },
          { label: "test ", value: "Dummmy" },
        ],
        customHeaders: [
          { label: "Test:", value: "Dummy" },
          { label: "Licence", value: "L-1" },
        ],
      });
    }).letterhead?.fields.map((field) => `${field.label}=${field.value}`);
    expect(fields?.sort()).toEqual(
      ["Licence=L-1", "Test=Another", "Test=Dummmy", "Text=Custom Value"].sort()
    );
  });

  it("keeps the business's own field names", () => {
    const result = view((invoice) => {
      invoice.customLabels = {
        phone: "Mobile",
        invoiceNumber: "Ref No",
        invoiceDate: "Dated",
      };
    });
    expect(result.letterhead?.fields[0]?.label).toBe("Mobile");
    expect(result.number?.label).toBe("Ref No");
    expect(result.date?.label).toBe("Dated");
  });

  it("knows which side the own business is on", () => {
    expect(isPurchaseSide({ billType: "QUOTATION" })).toBe(false);
    expect(isPurchaseSide({ billType: "PURCHASEORDER" })).toBe(true);
    expect(isPurchaseSide({ isExpenditure: true })).toBe(true);
  });

  it("prints no empty bank, terms or notes box", () => {
    const html = render((invoice) => {
      delete invoice.bankAccount;
      delete invoice.terms;
      delete invoice.signature;
      invoice.notes = "";
      invoice.billType = "INVOICE";
      invoice.billedBy.name = "Another Business";
    });
    ["terms", "bank", "notes"].forEach((name) =>
      expect(html).not.toContain(`data-section="${name}"`)
    );
  });
});

describe("ttb-technologies stretch", () => {
  // Any object stands for the item's <tr>: only its presence is read.
  const itemRow = (top: number, bottom: number) => ({
    top,
    bottom,
    group: 0,
    row: {} as Element,
  });
  const layout = { page: 1000, head: 0, foot: 0, start: 0 };

  it("fills a page whose next item all but fills a page of its own", () => {
    const fills = flowBreakFills(
      [itemRow(0, 300), itemRow(300, 1290)],
      1,
      layout
    );
    expect(fills).toEqual([{ unit: 0, room: { c: -300, k: 1 } }]);
    // Or is taller than a page.
    expect(
      flowBreakFills([itemRow(0, 300), itemRow(300, 1500)], 1, layout)
    ).toEqual(fills);
  });

  it("runs the table down the page where the totals only just fit", () => {
    const units = [
      itemRow(0, 600),
      { top: 600, bottom: 990 },
      { top: 990, bottom: 1200 },
    ];
    expect(flowFiller(units, 0, layout)).toEqual({ c: -624, k: 1 });
    // One page in all: the totals stay on it.
    expect(flowFiller(units.slice(0, 2), 0, layout)).toEqual({ c: -990, k: 1 });
  });

  it("stretches a browser's print on the document's paper, whatever the dialog's", () => {
    const css = stretchPrintRules(
      [itemRow(0, 300)],
      0,
      { head: 0, foot: 0, start: 0 },
      1,
      16,
      { height: 1122.52 }
    );
    expect(css).toMatch(/^@media print \{/);
    expect(css).toContain("--tb-filler-height");
  });

  it("prints a browser's own print on the document's paper and orientation", () => {
    const size = (pdfOptions: Json) =>
      view((invoice, root) => {
        invoice.template = { ...invoice.template, pdfOptions };
        root.template = { pdfOptions };
      }).print.pageSize;
    expect(size({})).toBe("210mm 297mm");
    expect(size({ format: "A5" })).toBe("148mm 210mm");
    expect(size({ format: "A4", landscape: true })).toBe("297mm 210mm");
  });

  it("fills the header strip with TTB's own website and email when the document has none", () => {
    const strip = (name: string) => {
      const own = view((invoice) => {
        invoice.billedBy = {
          ...invoice.billedBy,
          name,
          email: "",
          customFields: [],
        };
      }).letterhead;
      return [own?.website, own?.email];
    };
    expect(strip("TTB TECHNOLOGIES")).toEqual([
      "www.ttbtechnologies.org",
      "info@ttbtechnologies.co.in",
    ]);
    expect(strip("Another Business")).toEqual(["", ""]);
    expect(view().letterhead?.website).toBe("www.example.com");
    expect(view().letterhead?.email).toBe("sales@example.com");
  });

  it("measures the columns with the stylesheet's text size", () => {
    const read = (file: string, pattern: RegExp) =>
      pattern.exec(fs.readFileSync(path.join(TEMPLATE_DIR, file), "utf8"))?.[1];
    expect(read("helpers.ts", /const TEXT_SIZE = (\d+);/)).toBe(
      read("styles.css", /--tb-font-size-text: (\d+)px;/)
    );
  });

  it("gives a label | value description the width the other columns can spare", () => {
    const inputs = [
      {
        column: { key: "total", label: "Total", kind: "money" },
        values: ["1"],
      },
    ] as never;
    const width = (columns: number) =>
      planTableLayout(inputs, { columns, words: 100, even: 100 })
        .descriptionWidth;
    expect(width(2)).toBeGreaterThan(width(3));
  });

  it("hugs a description table's labels unless they need more than their share", () => {
    // The page's tables, as the function reads them (these tests run without a DOM).
    const hugged = (label: number, count = 2) => {
      const classes = new Set<string>();
      const box = (width: number) => () => ({ width });
      const cells = Array.from({ length: count }, () => ({
        tagName: "TD",
        getBoundingClientRect: box(label),
      }));
      const table = {
        classList: {
          add: (name: string) => classes.add(name),
          remove: (name: string) => classes.delete(name),
        },
        rows: [{ cells }],
        getBoundingClientRect: box(500),
      };
      hugDescriptionLabels({
        querySelectorAll: () => [table],
      } as unknown as ParentNode);
      return classes.has("is-hugged");
    };
    expect(hugged(180)).toBe(true);
    expect(hugged(360)).toBe(true);
    expect(hugged(390)).toBe(false);
    expect(hugged(180, 3)).toBe(false);
  });

  it("lets a long item break across pages, its short neighbours whole", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    const selector =
      /\n {2}(\.tb-items > tbody > tr:has\([^{]*\)) \{\s*break-inside: auto;/.exec(
        css
      )?.[1] as string;
    const item = (lines: number) =>
      `<tr><td><div class="tb-item-desc"><table><tbody>${"<tr><td>x</td></tr>".repeat(
        lines
      )}</tbody></table></div></td></tr>`;
    const page = new JSDOM().window.document.createElement("div");
    page.innerHTML = `<table class="tb-items"><tbody>${item(7)}${item(
      8
    )}</tbody></table>`;
    const rows = page.querySelectorAll(".tb-items > tbody > tr");
    expect(Array.from(rows, (line) => line.matches(selector))).toEqual([
      false,
      true,
    ]);
  });
});
