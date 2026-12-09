/**
 * @jest-environment jsdom
 */
import { TextEncoder, TextDecoder } from "util";
import fs from "fs";
import path from "path";
import HandlebarsRuntime from "handlebars/runtime";
import fixture from "./fixtures/aisensy-template.json";
import template from "../src/templates/aisensy-template/template.hbs";
import taxSummaryPartial from "../src/widgets/tax-summary/TaxSummaryTable.hbs";
import hsnSummaryPartial from "../src/widgets/hsn-summary/HsnSummaryTable.hbs";
import paymentTablePartial from "../src/widgets/payment-table/PaymentTable.hbs";
import brandingPartial from "../src/widgets/refrens-branding/RefrensBranding.hbs";
import ceresImagePartial from "../src/widgets/image/CeresImage.hbs";
import ceresImageGalleryPartial from "../src/widgets/image/CeresImageGallery.hbs";
import invoiceStatusPartial from "../src/widgets/invoice-status/InvoiceStatus.hbs";
import registerFormatCurrencyHelper from "../src/widgets/shared/registerFormatCurrencyHelper";
import registerTaxFlagHelpers from "../src/widgets/shared/registerTaxFlagHelpers";
import { normalizeInvoiceTemplateState } from "../src/main/invoiceTemplateNormalization";
import {
  buildAiSensyView,
  formatContext,
  formatDocumentDate,
  formatFigure,
  foreignAmountInWords,
  isInvisibleSymbol,
  withMoneyDefaults,
  withRefrensDefaults,
  mapCompliance,
  mapParty,
  mapItemTable,
  mapScript,
  mapPrint,
  printScaleFor,
  withTemplateSettings,
  mapStockSummary,
  onThemeColor,
  registerAiSensyHelpers,
  resolveSettings,
  applyBrowserPrintPage,
  prepareBrowserPrint,
  printMediaText,
  setAiSensyStylesheetText,
  syncPrintWidths,
  withPrintRules,
  withReadableStylesheet,
  fitDetails,
  fitItemsToScreen,
  cutCards,
  flowFiller,
  stretchItemTable,
  stretchPrintRules,
  type FlowUnit,
  evenSummaryColumns,
  splitTotals,
  joinTotals,
  drawnRect,
} from "../src/templates/aisensy-template/helpers";
import { computeTaxSummary } from "../src/widgets/tax-summary/utils";
import { computeHsnSummary } from "../src/widgets/hsn-summary/utils";
import { computePaymentColumns } from "../src/widgets/payment-table/utils";
import { prepareImageGallery } from "../src/widgets/image/utils";

Object.assign(globalThis, { TextEncoder, TextDecoder });

// ---- from aisensy-template.test.ts
describe("aisensy-template.test.ts", () => {
  type Json = Record<string, any>;

  const TEMPLATE_DIR = path.join(
    __dirname,
    "../src/templates/aisensy-template"
  );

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
    buildAiSensyView(state(edit));

  /* The opening tag of the first element carrying an attribute or class. */
  const tagWith = (html: string, marker: string): string => {
    const at = html.indexOf(marker);
    if (at < 0) return "";
    const start = html.lastIndexOf("<", at);
    return html.slice(start, html.indexOf(">", at) + 1);
  };

  beforeAll(() => {
    registerAiSensyHelpers(HandlebarsRuntime);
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
    HandlebarsRuntime.registerHelper(
      "computeInvoiceStatus",
      (invoice: Json) => ({
        tags: [
          {
            text: invoice?.status === "PAID" ? "Paid" : "Unpaid",
            finalClass: "invoice-tag",
          },
        ],
      })
    );
  });

  describe("AiSensy Template — render", () => {
    it("prints the account's columns in its order, money with the currency symbol", () => {
      const html = render();
      const items = html.slice(html.indexOf('data-testid="items-table"'));
      const header = items.slice(
        items.indexOf("<thead>"),
        items.indexOf("</thead>")
      );
      const labels = Array.from(
        header.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g),
        (m) =>
          m[1]
            .replace(/<[^>]+>/g, "")
            .replace(/\s+/g, " ")
            .trim()
      );
      // "PO Line #" over the serial numbers, always (AiSensy reference, user 2026-12-08).
      expect(labels).toEqual([
        "PO Line #",
        "Product Description",
        "Location",
        "Remote Type",
        "Model",
        "TR",
        "Qty",
        "Unit",
        "Unit Price (₹)",
        "Amount (₹)",
      ]);
      // The figures as printed: each cell's data-label repeats its heading ("Unit Price (₹)")
      // for the phone layout, so it is left out here.
      const body = items
        .slice(items.indexOf("</thead>"), items.indexOf('class="as-totals'))
        .replace(/ data-label="[^"]*"/g, "");
      expect(body).toContain("₹7,60,698.00");
      expect(body).toContain("BLOCK - 1");
      expect(body).toContain("RXQ42RY16");
    });

    it("keeps the totals out of the items' columns", () => {
      const html = render();
      const items = html.slice(
        html.indexOf('data-testid="items-table"'),
        html.indexOf('data-testid="totals-table"')
      );
      expect(items).not.toContain("ceres-subtotal-row");
      expect(items).toContain("</table>");
      expect(html).toMatch(
        /data-testid="totals-table"[\s\S]*?data-ceres-subtotal-row="total"/
      );
      expect(html).not.toMatch(/ceres-subtotal-label" colspan/);
    });

    // User (2026-11-05): Refrens' PDF service prints the "electronically generated" line itself;
    // a template's own copy printed it twice. The template never prints it.
    it("never prints its own electronically generated line", () => {
      const note = (edit: (invoice: Json) => void) =>
        render((invoice) => {
          // eslint-disable-next-line no-param-reassign
          invoice.signatureMethod = "NONE";
          // eslint-disable-next-line no-param-reassign
          invoice.signature = null;
          // eslint-disable-next-line no-param-reassign
          invoice.template = {
            ...((invoice.template as Json) || {}),
            pdfOptions: { footerOnLastPage: true, letterHeadOnFirstPage: true },
          };
          edit(invoice);
        }).includes("as-signature-note");
      expect(note(() => undefined)).toBe(false);
      expect(
        note((invoice) => {
          // eslint-disable-next-line no-param-reassign
          invoice.signatureMethod = "SIMPLE";
          // eslint-disable-next-line no-param-reassign
          invoice.signature = "https://x.test/s.png";
        })
      ).toBe(false);
      expect(
        note((invoice) => {
          // eslint-disable-next-line no-param-reassign
          (invoice.template as Json).pdfOptions = { footerOnLastPage: false };
        })
      ).toBe(false);
    });

    // User (2026-11-03): a group's images print as an item's do, thumbnails under its name.
    it("prints a group's images under its name and its original images in a row below", () => {
      const html = render((invoice) => {
        // eslint-disable-next-line no-param-reassign
        invoice.items = [
          {
            name: "Pumps",
            group: true,
            images: ["https://x.test/g.png"],
            originalImages: ["https://x.test/big.png"],
          },
          { name: "Pump A", quantity: 1, rate: 10, amount: 10, total: 10 },
        ];
      });
      expect(html).toMatch(
        /as-group-name">Pumps<\/span>[\s\S]*?ceres-image-gallery-thumbnail[\s\S]*?g\.png/
      );
      expect(html).toMatch(
        /as-group-image-row[\s\S]*?class="as-large-image"[^>]*big\.png/
      );
    });

    it("keeps sample-free sections out until the document has their data", () => {
      const html = render();
      // No transport / shipped from / notes / attachments / payments in the reference.
      [
        'data-section="dispatch"',
        'data-section="notes"',
        'data-section="attachments"',
        'data-section="payments"',
      ].forEach((hook) => expect(html).not.toContain(hook));
      // The compliance box is present (live update target) but shows only with a value (CSS).
      expect(html).toContain('data-ceres-field="irn"');
      expect(html).toContain('data-ceres-field-container="documentQr"');
    });
  });

  describe("AiSensy Template — boolean settings", () => {
    it("hideTotals hides the totals rows and the cost card; hideTaxes the tax rows and note", () => {
      const hidden = render((invoice) => {
        invoice.hideTotals = true;
        invoice.advanceOptions.hideTotals = true;
      });
      expect(tagWith(hidden, 'data-ceres-subtotal-row="total"')).toContain(
        "is-hidden-by-totals"
      );
      expect(hidden).not.toContain('data-testid="cost-card"');

      const noTaxes = render((invoice) => {
        invoice.hideTaxes = true;
        invoice.advanceOptions.hideTaxes = true;
      });
      expect(tagWith(noTaxes, 'data-ceres-subtotal-row="cgst')).toContain(
        "is-hidden-by-taxes"
      );
      expect(noTaxes).not.toContain("as-cost-note");
    });

    it("hideTotalInWords hides the words line (kept for the live toggle); showTotalsRow adds the column total", () => {
      const words = tagWith(
        render((invoice) => {
          invoice.hideTotalInWords = true;
        }),
        "data-ceres-total-in-words"
      );
      expect(words).toContain("is-hidden-by-words-setting");
      expect(tagWith(render(), "data-ceres-total-in-words")).not.toContain(
        "is-hidden-by-words-setting"
      );
      // A 3-decimal document keeps its words line.
      const threeDecimals = tagWith(
        render((invoice) => {
          invoice.subUnitLength = 3;
        }),
        "data-ceres-total-in-words"
      );
      expect(threeDecimals).not.toBe("");
      expect(threeDecimals).not.toContain("is-hidden");
      const totals = render((invoice) => {
        invoice.showTotalsRow = true;
      });
      expect(totals).toContain('data-testid="items-total"');
      expect(totals).toMatch(/items-total[\s\S]*?9,62,048\.00/);
    });

    it("renders the summaries hidden while off, so the host's live toggles can show them", () => {
      const off = render();
      expect(tagWith(off, "data-ceres-hsn-summary")).toContain("display: none");
      expect(tagWith(off, "data-ceres-tax-summary")).toContain("display: none");

      const on = render((invoice) => {
        invoice.advanceOptions.showHsnSummary = true;
        invoice.advanceOptions.taxSummaryView = "TABLE";
        invoice.hsnSummary = {
          hsnList: [{ hsn: "8415", taxableValue: 865843.2 }],
        };
      });
      expect(tagWith(on, "data-ceres-hsn-summary")).not.toContain(
        "display: none"
      );
      expect(tagWith(on, "data-ceres-tax-summary")).not.toContain(
        "display: none"
      );
      expect(on).toContain("<td>8415</td>");

      const payments = (show?: boolean) =>
        render((invoice) => {
          invoice.allPayments = [
            { amount: 1000, paymentDate: "2026-06-01", paymentMethod: "CASH" },
          ];
          if (show !== undefined)
            invoice.advanceOptions.showPaymentsTable = show;
        });
      // refrens.com prints payments only with "Show payments table" on; unset or off, hidden.
      expect(tagWith(payments(true), "data-ceres-payment-table")).not.toContain(
        "display: none"
      );
      expect(tagWith(payments(), "data-ceres-payment-table")).toContain(
        "display: none"
      );
      expect(tagWith(payments(false), "data-ceres-payment-table")).toContain(
        "display: none"
      );
    });

    it("isDescriptionFullWidth moves the description between its two live targets", () => {
      const edit = (full: boolean) => (invoice: Json) => {
        invoice.items[1].description = "Inverter, R32";
        invoice.advanceOptions.isDescriptionFullWidth = full;
      };
      const inline = render(edit(false));
      expect(tagWith(inline, "data-ceres-description-row")).toContain(
        "display: none"
      );
      expect(inline).toMatch(
        /data-ceres-description-inline>\s*<div data-ceres-description-content>/
      );

      const full = render(edit(true));
      expect(tagWith(full, "data-ceres-description-row")).not.toContain(
        "display: none"
      );
      expect(full).toMatch(
        /data-ceres-description-full-width>\s*<div data-ceres-description-content>/
      );
    });

    it("itemNameFullWidth puts the name on a row of its own above the figures", () => {
      const html = render((invoice) => {
        invoice.advanceOptions.itemNameFullWidth = true;
      });
      expect(html).toMatch(
        /as-name-row[\s\S]*?<span class="as-item-name">42 HP/
      );
      expect(
        view((invoice) => {
          invoice.advanceOptions.itemNameFullWidth = true;
        }).table.rows[1]
      ).toMatchObject({ nameRow: true });
    });

    it("showThumbnailAsColumn shows an item's thumbnail; hideGroupSubTotal keeps group totals out", () => {
      const thumbs = render((invoice) => {
        invoice.advanceOptions.showThumbnailAsColumn = true;
        invoice.items[1].thumbnail = "https://example.com/t.png";
      });
      expect(thumbs).toContain("as-item-thumbnail");
      expect(thumbs).toContain("has-thumbnails");

      const subtotal = (hide: boolean) =>
        view((invoice) => {
          invoice.advanceOptions.hideGroupSubTotal = hide;
          invoice.items.splice(2, 0, {
            _id: "gt",
            name: "Sub Total",
            isGroupItemTotalRow: true,
            amount: 760698,
          });
        }).table.rows.some((row: Json) => row.isGroupTotal);
      expect(subtotal(true)).toBe(false);
      expect(subtotal(false)).toBe(true);
    });

    it("inline SKU / HSN / unit codes follow their settings", () => {
      const html = render((invoice) => {
        invoice.advanceOptions.showSkuInInvoice = true;
        invoice.advanceOptions.hsnView = "MERGE";
        invoice.items[1].sku = "SKU-1";
      });
      expect(html).toContain('<span class="as-item-code">SKU: SKU-1</span>');
      expect(html).toContain('<span class="as-item-code">HSN/SAC: 8415</span>');
    });

    it("letterhead, footer and footerOnLastPage", () => {
      const every = render((invoice) => {
        invoice.letterHead = "https://example.com/head.png";
        invoice.letterHeadFooter = "https://example.com/foot.png";
      });
      expect(every).toContain('src="https://example.com/head.png"');
      expect(every).toContain("as-footer-fixed");
      expect(every).toContain("as-footer-spacer");

      const last = render((invoice) => {
        invoice.letterHeadFooter = "https://example.com/foot.png";
        invoice.template = { pdfOptions: { footerOnLastPage: true } };
      });
      expect(last).not.toContain("as-footer-fixed");
      // The frame's footer holds only the browser print's margin row then.
      expect(last).not.toContain("as-footer-spacer");
    });

    it("letterHeadOnFirstPage: the letterhead repeats in the print frame's header unless off", () => {
      const every = render((invoice) => {
        invoice.letterHead = "https://example.com/head.png";
      });
      const header = every.slice(
        every.indexOf("as-page-frame-header"),
        every.indexOf("</thead>")
      );
      expect(header).toContain('src="https://example.com/head.png"');
      expect(every.match(/data-ceres-height="letterhead"/g)).toHaveLength(1);

      const first = render((invoice) => {
        invoice.letterHead = "https://example.com/head.png";
        invoice.template = { pdfOptions: { letterHeadOnFirstPage: true } };
      });
      // The frame's header holds only the browser print's margin row then.
      expect(
        first.slice(
          first.indexOf("as-page-frame-header"),
          first.indexOf("</thead>")
        )
      ).not.toContain("as-letterhead");
      expect(first.indexOf('src="https://example.com/head.png"')).toBeLessThan(
        first.indexOf("as-page-frame")
      );
    });

    // Refrens' "Hide footer" only drops the "electronically generated" line its PDF service adds.
    it("hideFooter: the letterhead footer is still drawn", () => {
      const html = render((invoice) => {
        invoice.letterHeadFooter = "https://example.com/foot.png";
        invoice.template = { pdfOptions: { hideFooter: true } };
      });
      expect(html).toContain("https://example.com/foot.png");
      expect(html).not.toContain("is-footer-hidden");
    });

    // User (2026-11-01): text scale is the same everywhere. Nothing shrinks to fit the paper, the
    // table included; a table too wide for the page is cut off at its edge (landscape gives room).
    it("never shrinks the document or the table to fit the paper", () => {
      const css = fs.readFileSync(
        path.join(TEMPLATE_DIR, "styles.css"),
        "utf8"
      );
      const print = css.slice(css.indexOf("@media print {"));
      expect(print).toMatch(
        /\.as-doc \{[^}]*zoom: var\(--as-print-scale, 1\);\s*width: calc\(100% \/ var\(--as-print-scale, 1\)\);/
      );
      expect(print).toMatch(
        /\.as-items-scroll,\s*\.as-widget-table \{\s*overflow: clip;/
      );
      // The one zoom is the 75 % print base, the whole document at once (2026-11-02).
      expect(css.match(/zoom:[^;]+;/g)).toEqual([
        "zoom: var(--as-print-scale, 1);",
      ]);
      expect(css).not.toMatch(/--as-doc-fit|is-print-compact|--as-table-fit/);
      expect(render()).not.toMatch(
        /--as-doc-fit|is-print-compact|--as-table-fit/
      );
    });

    // The printed table always stretches, whatever either toggle says (user, 2026-11-04).
    it.each([
      [true, undefined, true],
      [true, true, true],
      [true, false, true],
      [false, true, true],
      [undefined, true, true],
      [undefined, undefined, true],
    ])(
      "stretches in print with the business toggle %s and the document toggle %s: %s",
      (business, document, stretched) => {
        const edit = (invoice: Json) => {
          invoice.owner.configuration.experimental = {
            stretchInvoiceTable: business,
          };
          invoice.template = { pdfOptions: { fullHeightTable: document } };
        };
        expect(mapPrint(state(edit)).stretchTable).toBe(stretched);
        expect(tagWith(render(edit), 'data-testid="invoice-root"')).toMatch(
          stretched
            ? /class="as-doc is-stretch/
            : /class="as-doc(?! is-stretch)/
        );
      }
    );

    it("caps the printed page at the width between the margins, at any print size", () => {
      // At Normal text scale (1); unset is Smaller (0.8), whose zoom widens the page in CSS px.
      const width = (pdfOptions: Json) =>
        mapPrint(
          state((invoice) => {
            invoice.template = {
              pdfOptions: { zoomSize: 1, ...(pdfOptions as object) },
            };
          })
        ).printWidth;
      // A4 is 793.7 px wide; Refrens' margins are 30 px a step (Narrow 0.5 when unset); 4 px
      // kept back for rounding.
      expect(width({ format: "a4" })).toBe(759);
      expect(width({ format: "a4", xMargins: 1 })).toBe(729);
      // Margin 0 is a real setting (edge to edge), not "unset".
      expect(width({ format: "a4", xMargins: 0 })).toBe(789);
      expect(width({ format: "a4", xMargins: 2 })).toBe(669);
      // The print size divides the space between the margins, which keep their size.
      expect(width({ format: "a4", zoomSize: 0.9 })).toBe(844);
      expect(width({ format: "a4", zoomSize: 1.2 })).toBe(632);
    });

    it("merges a wrapped payload's template settings onto the document", () => {
      const merged = withTemplateSettings({
        invoice: { template: { pdfOptions: { footerOnLastPage: true } } },
        template: {
          primaryColor: "#123456",
          pdfOptions: { letterHeadOnFirstPage: true, footerOnLastPage: false },
        },
      }) as Json;
      expect(merged.invoice.template).toEqual({
        primaryColor: "#123456",
        pdfOptions: { letterHeadOnFirstPage: true, footerOnLastPage: true },
      });
      const flat = { invoiceNumber: "1", template: { name: "x" } };
      expect(withTemplateSettings(flat)).toBe(flat);
      const s = normalizeInvoiceTemplateState(
        withTemplateSettings({
          ...payload(),
          template: { pdfOptions: { letterHeadOnFirstPage: true } },
        }) as never
      ) as unknown as Json;
      expect(s.mapped.visibility.letterHeadOnFirstPage).toBe(true);
    });

    it("irnPosition places the compliance box above or below the items; the document QR prints whenever the document has one", () => {
      const withIrn = (edit?: (invoice: Json) => void) =>
        render((invoice) => {
          invoice.irn = {
            Irn: "abc123",
            AckNo: "112233",
            AckDt: "2026-05-27 10:00:00",
          };
          invoice.documentQr = "data:image/png;base64,AAAA";
          edit?.(invoice);
        });
      const above = withIrn();
      expect(above.indexOf('data-section="compliance"')).toBeLessThan(
        above.indexOf('data-section="items"')
      );
      expect(above).toContain(">abc123<");
      expect(above).toContain('src="data:image/png;base64,AAAA"');

      const below = withIrn((invoice) => {
        invoice.irnPosition = "BELOW_LINEITEMS";
      });
      expect(below.indexOf('data-section="compliance"')).toBeGreaterThan(
        below.indexOf('data-section="items"')
      );

      // refrens.com prints the document QR whenever the document carries one, whatever the
      // business's enableQrCode / showQrCode say (real PDFs, 2026-10-23).
      const qrOff = mapCompliance(
        state((invoice) => {
          invoice.documentQr = "data:image/png;base64,AAAA";
          invoice.owner.configuration.enableQrCode = false;
          invoice.owner.configuration.showQrCode = { quotation: false };
        })
      );
      expect(qrOff.qr.document).toBe("data:image/png;base64,AAAA");
    });

    it("bank transfer and UPI follow the payment options; the UPI QR stays 120 px", () => {
      expect(
        render((invoice) => {
          invoice.paymentOptions.accountTransfer = false;
        })
      ).not.toContain('data-section="bank"');
      const upi = render((invoice) => {
        invoice.paymentOptions.upi = true;
        invoice.upi = { upi: "apex@upi" };
        invoice.template = { upiShrink: true };
      });
      expect(upi).toContain("apex@upi");
      // Every QR is 120 px (user request, 2026-10-24): upiShrink no longer makes the UPI QR small.
      expect(upi).toContain('class="as-upi"');
      expect(upi).not.toContain("is-small");
    });

    it("party field visibility switches hide email and phone", () => {
      const html = render((invoice) => {
        invoice.billedTo.emailShowInInvoice = false;
      });
      expect(html).not.toContain("client@example.com");
    });

    it("shows the status tag as refrens.com does for each document type", () => {
      // A quotation reads "Created"; an unpaid invoice has no tag; a paid one "Paid".
      expect(render()).toContain(
        '<span class="invoice-tag info">Created</span>'
      );
      const unpaid = render((invoice) => {
        invoice.billType = "INVOICE";
        invoice.status = "UNPAID";
      });
      expect(unpaid).not.toContain("as-status");
      const paid = render((invoice) => {
        invoice.billType = "INVOICE";
        invoice.status = "PAID";
      });
      expect(paid).toContain('<span class="invoice-tag success">Paid</span>');
      const part = render((invoice) => {
        invoice.billType = "INVOICE";
        invoice.status = "PARTIAL";
      });
      expect(part).toContain("Part Paid");
      // A purchase order sent to its vendor reads "Purchase Order Sent" (as refrens.com shows it);
      // one never sent stays "Created".
      const order = (vendorReminder?: Json) =>
        render((invoice) => {
          invoice.billType = "PURCHASEORDER";
          invoice.status = "UNPAID";
          invoice.vendorReminder = vendorReminder;
        });
      expect(
        order({ recipients: [{ email: "vendor@example.com" }] })
      ).toContain('<span class="invoice-tag info">Purchase Order Sent</span>');
      expect(order({ recipients: [] })).toContain(
        '<span class="invoice-tag info">Created</span>'
      );
    });

    it("Change Script: right-to-left and the Language/Script font", () => {
      // Default: left to right, no extra font.
      expect(mapScript(state())).toEqual({
        dir: "ltr",
        lang: "en-IN", // the document's locale
        script: "",
        font: "",
        fontUrl: "",
      });
      expect(render()).toContain('dir="ltr"');

      // "Enable right-to-left script" with Latin ext: RTL, Inter covers the glyphs.
      const latin = state((invoice) => {
        invoice.template = { languageScript: "Latin ext", enableRtl: true };
      });
      expect(mapScript(latin)).toMatchObject({
        dir: "rtl",
        script: "latinext",
        font: "",
      });
      const html = template(latin);
      expect(html).toContain('dir="rtl"');
      expect(html).toContain('data-ceres-script="latinext"');
      expect(html).not.toContain("fonts.googleapis.com/css2?family=Noto");

      // A non-Latin script loads its Noto face; Arabic reads right to left on its own.
      const arabic = state((invoice) => {
        invoice.template = { script: "Arabic" };
      });
      expect(mapScript(arabic)).toMatchObject({
        dir: "rtl",
        font: "'Noto Sans Arabic'",
      });
      const arabicHtml = template(arabic);
      expect(arabicHtml).toContain("--as-script-font: 'Noto Sans Arabic'");
      // Handlebars escapes "=" in the attribute; the browser reads it back as the URL.
      expect(arabicHtml).toContain(
        'href="https://fonts.googleapis.com/css2?family&#x3D;Noto+Sans+Arabic:wght@400;500;600;700&amp;display&#x3D;swap"'
      );
      // The switch turned off wins over the script's own direction.
      expect(
        mapScript(
          state((invoice) => {
            invoice.template = { script: "Arabic", enableRtl: false };
          })
        ).dir
      ).toBe("ltr");
      expect(
        mapScript(
          state((invoice) => {
            invoice.template = {
              languageScript: "Devanagari",
              languageCode: "hi",
            };
          })
        )
      ).toMatchObject({
        dir: "ltr",
        lang: "hi",
        font: "'Noto Sans Devanagari'",
      });
    });

    it("theme colour, text scale and the compact print table", () => {
      const html = render((invoice) => {
        invoice.template = {
          primaryColor: "#1a5d1a",
          pdfOptions: { textScale: 1.1 },
        };
      });
      expect(html).toContain("--as-theme: #1a5d1a");
      expect(html).toContain("--as-text-scale: 1.1");
      expect(render()).not.toContain("--as-theme");
    });

    it("signature: image, awaiting and signed digital signatures", () => {
      expect(
        render((invoice) => {
          invoice.signature = "https://example.com/sign.png";
        })
      ).toContain('src="https://example.com/sign.png"');
      expect(
        render((invoice) => {
          invoice.signatureMethod = "DIGITAL";
        })
      ).toContain("Awaiting Digital Signature");
      expect(
        render((invoice) => {
          invoice.signatureMethod = "DIGITAL";
          invoice.documentSignatureRequest = {
            status: "SIGNED",
            signers: [{ signerName: "A. Signer" }],
          };
        })
      ).toContain("Digitally signed by A. Signer");
      // No signature on the document: the space to sign and its label still print (user, 9 Dec).
      const unsigned = render();
      expect(unsigned).toContain('data-testid="signature"');
      expect(unsigned).toMatch(/as-signature-for">Authorised Signatory</);
      expect(unsigned).not.toContain("as-signature-image");
      const html = render((invoice) => {
        invoice.signature = "https://example.com/sign.png";
      });
      // The business's signature label as typed; "Authorised Signatory" when blank or unset.
      expect(html).toMatch(/as-signature-for">Authorised Signatory</);
      const labelled = render((invoice) => {
        invoice.signature = "https://example.com/sign.png";
        invoice.customLabels = {
          ...(invoice.customLabels as object),
          signature: "[ A. NAME - PARTNER ]",
        };
      });
      expect(labelled).toMatch(/as-signature-for">\[ A\. NAME - PARTNER \]</);
      // In the right-hand column, after the totals.
      const at = html.indexOf('data-testid="signature"');
      expect(at).toBeGreaterThan(html.indexOf('class="as-bottom-side"'));
      expect(at).toBeGreaterThan(html.indexOf('data-testid="totals-table"'));
    });
  });

  describe("AiSensy Template — native AiSensy placement (2026-11-25)", () => {
    const source = fs.readFileSync(
      path.join(TEMPLATE_DIR, "styles.css"),
      "utf8"
    );

    it("an item's original images take their own row across the whole table, as Enterprise", () => {
      // User (2026-11-26): in the item's cell (186 px) the big image printed smaller than its
      // thumbnails; Enterprise's structure — a full-width row under the item — in every template.
      const html = render((invoice) => {
        (invoice.items as Record<string, unknown>[])[1].originalImages = [
          "https://x.test/orig.png",
        ];
      });
      expect(html).toMatch(
        /<tr class="as-image-row[^"]*"[^>]*>\s*<td colspan="\d+">\s*<img class="as-large-image"[^>]*orig\.png/
      );
      expect(html).not.toMatch(/as-item-originals/);
      expect(source).not.toMatch(/width: 186px/);
      expect(source).toMatch(
        /\.as-large-image \{\s*display: block;\s*width: 100%;\s*height: auto;\s*max-height: min\(calc\(0\.55 \* 141\.4cqw\), 600px\);\s*object-fit: contain;/
      );
    });

    it("closes every page's piece of the item table with a rule, a split row too, never doubled", () => {
      // User (2026-11-26): a tall item (long description, nested table) broke across pages and
      // its first page ended open. The repeated footer draws a rule as wide as the rows' own
      // (measured in print), over the last pixel above it, with 2 px of room under it.
      expect(source).toMatch(
        /\.as-items > \.as-items-corners > tr::after \{\s*position: absolute;\s*top: calc\(-1 \* var\(--as-close-rule, 1px\)\);\s*right: 0;\s*left: 0;\s*height: var\(--as-close-rule, 1px\);[^}]*background: var\(--as-line\);[^}]*content: "";/
      );
      expect(source).toMatch(
        /\.as-items > \.as-items-corners td \{\s*height: var\(--as-close-room\);/
      );
      expect(source).toMatch(/--as-close-room: 2px;/);
      expect(source).toMatch(
        /margin-top: calc\(-2 \* var\(--as-joint-rule, 1px\) - var\(--as-close-room, 0px\)\);/
      );
      expect(
        fs.readFileSync(path.join(TEMPLATE_DIR, "helpers.ts"), "utf8")
      ).toMatch(/setProperty\("--as-close-rule", `\$\{width\}px`\)/);
    });

    it("keeps 24 px between the letterhead / footer and the content in every view", () => {
      expect(source).toMatch(/--as-letterhead-gap: 24px;/);
      expect(source).toMatch(
        /\.as-doc \.as-letterhead:not\(\.is-empty\) \{\s*padding-bottom: var\(--as-letterhead-gap\);/
      );
      expect(source).toMatch(
        /\.as-doc \.as-letterhead-footer:not\(\.is-empty\) \{\s*padding-top: var\(--as-letterhead-gap\);/
      );
      expect(source).toMatch(
        /tr\.as-stamp-room\.is-top > td \{\s*height: calc\(var\(--as-stamp-top, 0px\) \+ var\(--as-letterhead-gap\)\);/
      );
    });

    it("party fields keep the value beside its name (never wrapped under it)", () => {
      expect(source).toMatch(
        /\.as-party:not\(\.as-doc-details, \.as-transport\) > \.as-fields > \.as-field \{\s*display: flex;/
      );
      expect(source).toMatch(
        /> \.as-field > \.as-field-value \{\s*flex: 1 1 0;\s*min-width: 0;/
      );
    });

    it("draws currency symbols Open Sans lacks (₹ ₱ ₩ …) in Noto Sans, not a heavy system face", () => {
      expect(source).toMatch(
        /@import "https:\/\/fonts\.googleapis\.com\/css2\?family=Noto\+Sans:/
      );
      expect(source).toMatch(
        /--as-font: [^;]*var\(--as-symbol-fonts\), sans-serif;/
      );
      expect(source).toMatch(
        /--as-title-font: [^;]*var\(--as-symbol-fonts\), sans-serif;/
      );
      expect(source).toMatch(/text-rendering: optimizelegibility;/);
    });

    it("a totals row with nothing visible takes no room", () => {
      expect(source).toMatch(
        /\.as-totals-table \.as-totals > tr\.is-blank-row \{\s*display: none;/
      );
      const rows = view().totals.rows as { label: string; value: string }[];
      expect(
        rows.every((row) => `${row.label}${row.value}`.trim() !== "")
      ).toBe(true);
    });

    it("each detail is a row of its own: a long value wraps beside its name, never under it", () => {
      expect(source).toMatch(
        /\.as-doc-details \.as-fields \.as-field \{\s*display: flex;\s*flex-wrap: nowrap;/
      );
      expect(source).toMatch(
        /\.as-doc-details \.as-detail-value \{\s*flex: 1 1 0;\s*min-width: 0;\s*text-align: end;/
      );
    });
  });

  describe("AiSensy Template — view model", () => {
    it("prints dates as refrens.com does, May 27, 2026, in the business's offset", () => {
      expect(formatDocumentDate("2026-05-27")).toBe("May 27, 2026");
      expect(formatDocumentDate("2026-05-01")).toBe("May 01, 2026");
      expect(formatDocumentDate("2050-07-09")).toBe("Jul 09, 2050");
      expect(formatDocumentDate("2026-05-26T20:00:00.000Z", "+05:30")).toBe(
        "May 27, 2026"
      );
      expect(formatDocumentDate("not a date")).toBe("not a date");
      expect(formatDocumentDate("")).toBe("");
    });

    it("formats table figures without the symbol, negatives in brackets", () => {
      const ctx = formatContext({
        currency: "INR",
        locale: "en-IN",
        subUnitLength: 2,
      });
      expect(formatFigure(760698, ctx)).toBe("7,60,698.00");
      expect(formatFigure(-50, ctx)).toBe("(50.00)");
      expect(formatFigure("", ctx)).toBe("");
    });

    it("adds Linked Document and Reason to the document details, under their title", () => {
      const html = render((invoice) => {
        invoice.billType = "CREDITNOTE";
        invoice.invoiceTitle = "Credit Note";
        invoice.documentReason = "Product Return";
        invoice.linkedInvoices = [{ _id: "x", invoiceNumber: "INV-7" }];
      });
      // No "Credit Note Details" heading over the rows (user, 2026-11-25).
      expect(html).not.toContain("Credit Note Details");
      expect(html).toMatch(/as-detail-label">Linked Document<[\s\S]*?INV-7/);
      expect(html).toMatch(/as-detail-label">Reason<[\s\S]*?Product Return/);
    });

    it("sizes the table from the Figma's 934 px table with a 48 px serial column for Sr.No", () => {
      const s = state();
      const table = mapItemTable(s, formatContext(s.invoice));
      expect(table.serialWidth).toBe(48);
      expect(
        table.header.find((cell: Json) => cell.key === "rate")?.width
      ).toBeGreaterThanOrEqual(80);
    });

    it("assembles a sparse document without failing", () => {
      const sparse = buildAiSensyView(
        normalizeInvoiceTemplateState({
          invoice: { billType: "INVOICE" },
        } as never)
      );
      expect(sparse.parties).toEqual([]);
      expect(sparse.terms).toEqual([]);
      expect(sparse.enquiry).toBeNull();
      expect(
        template(
          normalizeInvoiceTemplateState({
            invoice: { billType: "INVOICE" },
          } as never)
        )
      ).toContain("as-doc");
    });
  });

  describe("AiSensy Template — files and CSS", () => {
    const source = fs.readFileSync(
      path.join(TEMPLATE_DIR, "styles.css"),
      "utf8"
    );

    it("holds only the files the template rule allows", () => {
      expect(fs.readdirSync(TEMPLATE_DIR).sort()).toEqual([
        "helpers.ts",
        "index.ts",
        "samples.json",
        "styles.css",
        "template.hbs",
        "version.json",
      ]);
    });

    it("keeps the fixture's document values out of the source", () => {
      const code = ["template.hbs", "helpers.ts", "styles.css"]
        .map((file) => fs.readFileSync(path.join(TEMPLATE_DIR, file), "utf8"))
        .join("\n");
      [
        "SAMPLE CLIENT",
        "Sample Bank",
        "Drawing No",
        "RXQ42RY16",
        "OUTDOOR",
        "Equipment Cost",
        "19ABCDE",
      ].forEach((sample) => expect(code).not.toContain(sample));
    });

    it("numbers attachments without an indent; a long name never widens its column", () => {
      expect(source).toMatch(
        /\.as-attachments \{\s*contain: inline-size;\s*padding: 0;\s*list-style: decimal inside;/
      );
      // The totals move under the cards rather than run past the page edge.
      expect(source).toMatch(
        /\.as-bottom \{\s*display: flex;\s*flex-wrap: wrap;/
      );
    });

    it("draws no box around the summaries", () => {
      expect(source).toMatch(
        /\.as-card:is\(\s*\.as-widget-table,[^)]*\) \{\s*padding: 0;\s*border: 0;\s*border-radius: 0;/
      );
    });

    it("mirrors for right-to-left: logical sides only", () => {
      expect(source).not.toMatch(
        /(?:padding|margin|border)-(?:left|right)\s*:/
      );
      // Only the right-to-left overrides of the widgets' own alignment name a side.
      const withoutRtl = source.replace(
        /\.as-doc\[dir="rtl"\][^{]*\{[^}]*\}/g,
        ""
      );
      expect(withoutRtl).not.toMatch(/text-align: (?:left|right)/);
      expect(source).toMatch(/var\(--as-script-font, "Open Sans"\)/);
    });

    it("uses the colours measured on Refrens' native AiSensy (2026-11-25)", () => {
      [
        "#16a9e0",
        "--as-ink: #161c26;",
        "--as-caption: #000;", // darker than native, user 2026-11-25
        "--as-label: #000;",
        "--as-rule: #000;",
        "--as-head-tint: color-mix(in srgb, var(--as-accent) 11%, var(--as-paper));",
        "--as-line: #000;",
      ].forEach((token) => expect(source).toContain(token));
    });
  });

  describe("AiSensy Template — the platform's other settings, under every alias", () => {
    it("reads description full width, item name full width and group subtotal aliases", () => {
      const aliased = view((invoice) => {
        invoice.advanceOptions.showDescriptionInFullWidth = true;
        invoice.advanceOptions.isDescriptionFullWidth = false;
        invoice.advanceOptions.showGroupSubTotal = false;
      });
      expect(aliased.descriptionFullWidth).toBe(true);
      const settings = resolveSettings(
        state((invoice) => {
          invoice.showItemNameFullWidth = true;
          invoice.advanceOptions.hideGroupSubTotal = true;
        })
      );
      expect(settings.itemNameFullWidth).toBe(true);
      expect(settings.groupSubtotal).toBe(false);
    });

    it("showSummarisedTotalQuantity switches the in-table Total row", () => {
      expect(
        view((invoice) => {
          invoice.showTotalsRow = false;
          invoice.advanceOptions.showSummarisedTotalQuantity = true;
        }).table.footer.show
      ).toBe(true);
      expect(
        view((invoice) => {
          invoice.advanceOptions.showSummarizedTotalQuantity = false;
        }).table.footer.show
      ).toBe(false);
    });

    it("prints item serial numbers under the name unless switched off", () => {
      const withSerials = (invoice: Json) => {
        invoice.items[1].serialNumbers = ["SN-001", { serialNumber: "SN-002" }];
      };
      const row = (v: ReturnType<typeof view>) =>
        v.table.rows.find(
          (entry: Json) => entry.name === fixture.invoice.items[1].name
        ) as Json;
      expect(row(view(withSerials)).inlineCodes).toContain(
        "Serial No.: SN-001, SN-002"
      );
      expect(
        row(
          view((invoice) => {
            withSerials(invoice);
            invoice.advanceOptions.showSerialNumbersInDescription = false;
          })
        ).inlineCodes.join(" ")
      ).not.toContain("SN-001");
    });

    it("hideBalanceDue / showDueAmount false drop the Balance Due row, not the paid rows", () => {
      const paid = (invoice: Json) => {
        invoice.balance = { ...(invoice.balance || {}), paid: 1000, due: 5000 };
      };
      const keys = (v: ReturnType<typeof view>) =>
        v.totals.due.map((entry: Json) => entry.key);
      expect(keys(view(paid))).toContain("dueAmount");
      const hidden = view((invoice) => {
        paid(invoice);
        invoice.advanceOptions.hideBalanceDue = true;
      });
      expect(keys(hidden)).not.toContain("dueAmount");
      expect(keys(hidden).length).toBeGreaterThan(0);
      expect(
        keys(
          view((invoice) => {
            paid(invoice);
            invoice.invoiceValueProps = { dueAmount: { visible: false } };
          })
        )
      ).not.toContain("dueAmount");
    });

    it("showTerms false / hideTerms hide Terms and Conditions", () => {
      const off = view((invoice) => {
        invoice.advanceOptions.hideTerms = true;
      });
      expect(off.terms).toEqual([]);
      expect(view().terms.length).toBeGreaterThan(0);
    });

    it("a header field switched off in invoiceValueProps stays off", () => {
      const keys = (v: ReturnType<typeof view>) =>
        v.meta.map((row: Json) => row.key);
      const dated = (invoice: Json) => {
        invoice.dueDate = "2026-06-30";
      };
      expect(keys(view(dated))).toContain("dueDate");
      expect(
        keys(
          view((invoice) => {
            dated(invoice);
            invoice.invoiceValueProps = { DueDate: false };
          })
        )
      ).not.toContain("dueDate");
    });

    it("renders the stock summary from the document's batchSummary, hidden while switched off", () => {
      const batches = (invoice: Json) => {
        invoice.batchSummary = [
          {
            itemName: "Indoor unit",
            batch: { batchName: "B-12", expiryDate: "2027-03-31" },
            warehouseName: "Main",
            quantity: 4,
          },
        ];
      };
      const html = render(batches);
      expect(tagWith(html, "data-ceres-batch-summary")).not.toContain(
        "display: none"
      );
      // Refrens calls it "Batch Summary" (it has no Stock Summary).
      expect(html).toContain("Batch Summary");
      expect(html).toContain("B-12");
      expect(html).toContain("Mar 31, 2027");
      // A column no batch fills (Mfg Date) is left out.
      expect(html).not.toContain("Mfg Date");

      const off = render((invoice) => {
        batches(invoice);
        invoice.advanceOptions.showStockSummary = false;
      });
      expect(tagWith(off, "data-ceres-batch-summary")).toContain(
        "display: none"
      );
      expect(render()).not.toContain("data-ceres-batch-summary");
    });

    it("uses the item batches only when the stock summary is switched on, with the business's columns", () => {
      const itemBatches = (invoice: Json) => {
        invoice.items[1].batchSummary = [{ batchName: "LOT-7", quantity: 1 }];
        invoice.defaultBatchColumns = [
          { key: "batchName", label: "Lot" },
          { key: "quantity", label: "Qty" },
          { key: "expiryDate", label: "Expiry", isHidden: true },
        ];
      };
      expect(mapStockSummary(state(itemBatches), formatContext({}))).toBeNull();
      const stock = mapStockSummary(
        state((invoice) => {
          itemBatches(invoice);
          invoice.advanceOptions.showStockSummary = true;
        }),
        formatContext({})
      ) as Json;
      expect(stock.columns.map((column: Json) => column.label)).toEqual([
        "Lot",
        "Qty",
      ]);
      expect(stock.rows[0].map((cell: Json) => cell.value)).toEqual([
        "LOT-7",
        "1",
      ]);
    });

    it("Pageless PDF prints the letterhead and footer once", () => {
      const pageless = view((invoice) => {
        invoice.template = {
          ...(invoice.template || {}),
          pdfOptions: { longPdf: true },
        };
      });
      expect(pageless.pageless).toBe(true);
      expect(pageless.letterheadEveryPage).toBe(false);
      expect(pageless.footerEveryPage).toBe(false);
    });

    it("puts dark text on a light theme colour and follows the host's live colour first", () => {
      expect(onThemeColor("#ffd400")).toBe("#22272f");
      expect(onThemeColor("#1f4e79")).toBe("#ffffff");
      const css = fs.readFileSync(
        path.join(TEMPLATE_DIR, "styles.css"),
        "utf8"
      );
      expect(css).toContain(
        "--as-accent: var(--primary-color, var(--as-theme, #16a9e0))"
      );
    });
  });

  describe("AiSensy Template — e-way bill with the IRN", () => {
    it("lists the e-way bill under the IRN details, not under Transport Details", () => {
      const v = view((invoice) => {
        invoice.irn = {
          ...(invoice.irn || {}),
          Irn: "abc123",
          AckNo: "1826",
          EwbNo: "801598508277",
          EwbDt: "2026-09-08 10:00:00",
        };
        invoice.transportDetails = { vehicleNumber: "KA01AB1234" };
      });
      const complianceKeys = v.compliance.rows.map((row: Json) => row.key);
      expect(complianceKeys).toEqual([
        "ackNo",
        "ewayBillNumber",
        "ewayBillDate",
      ]);
      const transportKeys = [
        ...(v.transport ? v.transport.rows : []),
        ...v.meta,
      ].map((row: Json) => row.key);
      expect(transportKeys).toContain("vehicleNumber");
      expect(transportKeys).not.toContain("ewayBillNumber");
    });
  });

  describe("AiSensy Template — logo slot", () => {
    it("holds the business logo only: never the business name, and nothing without a logo", () => {
      expect(render()).toContain("as-logo-image");
      const noLogo = render((invoice) => {
        delete invoice.logo;
        if (invoice.billedBy) delete invoice.billedBy.logo;
      });
      expect(noLogo).not.toContain('class="as-logo"');
      expect(noLogo).not.toContain("as-brand-name");
      expect(noLogo).not.toContain('data-role="company-name"');
      // The details still print.
      expect(noLogo).toContain('data-section="details"');
    });
  });

  describe("AiSensy Template — PDF service page hooks", () => {
    const tag = (html: string, marker: string) => tagWith(html, marker);
    it("marks every-page letterhead and footer for the PDF service, which draws them itself", () => {
      const every = render((invoice) => {
        invoice.letterHead = "https://example.com/lh.png";
        invoice.letterHeadFooter = "https://example.com/ft.png";
        invoice.template = {
          pdfOptions: { letterHeadOnFirstPage: false, footerOnLastPage: false },
        };
      });
      const header = tag(every, 'data-ceres-page-policy="all"');
      expect(header).toContain("data-ceres-page-header");
      expect(header).toContain("no-dibella");
      const footer = tag(every, "data-ceres-page-footer");
      expect(footer).toContain('data-ceres-page-policy="all"');
      expect(footer).toContain("no-dibella");
    });

    it("keeps a first-page letterhead and a last-page footer in the document for the PDF service", () => {
      const once = render((invoice) => {
        invoice.letterHead = "https://example.com/lh.png";
        invoice.letterHeadFooter = "https://example.com/ft.png";
        invoice.template = {
          pdfOptions: { letterHeadOnFirstPage: true, footerOnLastPage: true },
        };
      });
      const header = tag(once, 'data-ceres-page-policy="first"');
      expect(header).toContain("data-ceres-page-header");
      expect(header).not.toContain("no-dibella");
      const footer = tag(once, "data-ceres-page-footer");
      expect(footer).toContain('data-ceres-page-policy="last"');
      expect(footer).not.toContain("no-dibella");
    });

    // "Hide footer" turns the PDF service's own footer off, the letterhead footer with it.
    it("draws the every-page footer itself when Hide footer is on", () => {
      const hidden = render((invoice) => {
        invoice.letterHeadFooter = "https://example.com/ft.png";
        invoice.template = {
          pdfOptions: { footerOnLastPage: false, hideFooter: true },
        };
      });
      const footer = tag(hidden, "data-ceres-page-footer");
      expect(footer).toContain('data-ceres-page-policy="all"');
      expect(footer).toContain("as-footer-fixed");
      expect(footer).not.toContain("no-dibella");
      expect(hidden).not.toMatch(/no-dibella[^"]*as-footer-spacer/);
    });
  });

  describe("AiSensy Template — PDF service window", () => {
    const source = fs.readFileSync(
      path.join(TEMPLATE_DIR, "styles.css"),
      "utf8"
    );
    it("lays the document out at the paper's printable width in the PDF service", () => {
      // The service's window is narrower than a landscape page: the layout must see the paper.
      const print = source.slice(source.indexOf("@media print {"));
      expect(print).toMatch(
        /\[class~="isDibella"\] \.as-doc \{\s*width: calc\(var\(--as-print-width, 100%\) \/ var\(--as-print-scale, 1\)\);\s*max-width: none;/
      );
    });
  });

  describe("AiSensy Template — frames hug long values", () => {
    const source = fs.readFileSync(
      path.join(TEMPLATE_DIR, "styles.css"),
      "utf8"
    );
    it("widens the bank card for a long account number or UPI ID instead of overflowing", () => {
      // The rows take their content's width (figures never wrap) and the QR moves under them.
      expect(source).toMatch(/\.as-bank \{[^}]*flex-flow: row wrap;/);
      expect(source).toMatch(/\.as-bank-main \{[^}]*min-width: min-content;/);
      expect(source).toMatch(/\.as-bottom-main \{\s*min-width: min-content;/);
    });
  });

  describe("AiSensy Template — party tax numbers only when on the document", () => {
    const ids = (edit: (invoice: Json) => void) => {
      const invoice = state(edit).invoice as Json;
      const party = mapParty(invoice, invoice.billedBy, "");
      return party
        ? [...party.ids, ...party.extras].map((row) => row.label)
        : [];
    };
    it("does not print a stored VAT / TRN number on an Indian GST document", () => {
      expect(
        ids((invoice) => {
          invoice.billedBy.vatNumber = "VAT000000000";
          invoice.billedBy.trnNumber = "100000000000003";
        })
      ).not.toEqual(expect.arrayContaining(["VAT Number"]));
    });
    it("prints it where the document carries it, and never when switched off", () => {
      expect(
        ids((invoice) => {
          invoice.taxType = "UAE";
          invoice.billedBy.country = "AE";
          invoice.billedBy.vatNumber = "VAT000000000";
        })
      ).toContain("VAT Number");
      // A party abroad prints its own number on an Indian GST document too (refrens.com)…
      expect(
        ids((invoice) => {
          invoice.billedBy.country = "AE";
          invoice.billedBy.vatNumber = "VAT000000000";
        })
      ).toContain("VAT Number");
      // …and a party in India never does, even switched on.
      expect(
        ids((invoice) => {
          invoice.billedBy.vatNumber = "VAT000000000";
          invoice.billedBy.fieldVisibility = { vat: true };
        })
      ).not.toContain("VAT Number");
      expect(
        ids((invoice) => {
          invoice.taxType = "UAE";
          invoice.billedBy.country = "AE";
          invoice.billedBy.vatNumber = "VAT000000000";
          invoice.billedBy.fieldVisibility = { vatNumber: false };
        })
      ).not.toContain("VAT Number");
    });
  });

  describe("AiSensy Template — unbroken field values", () => {});

  describe("AiSensy Template — editor settings (accordions)", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    const metaKeys = (edit?: (invoice: Json, root: Json) => void) =>
      view(edit).meta.map((row: Json) => row.key);

    it("Change Color & Font: the theme colour and both fonts; the page stays white", () => {
      expect(css).toMatch(/--as-accent: var\(--primary-color,/);
      // refrens.com's Secondary Color / Primary + Secondary Background are shades of the theme
      // (header fill, 20 % card tint), never the page or the text (orange quotation, 2026-10-24).
      expect(css).toMatch(/--as-ink: #161c26;/);
      expect(css).toMatch(/--as-paper: #fff;/);
      expect(css).not.toMatch(
        /var\(--(?:primary-background|secondary-background)/
      );
      // No Secondary Color anywhere: the zebra rows take the cards' light tint (2026-10-24).
      expect(css).not.toMatch(/var\(--secondary-color/);
      expect(css).toMatch(/--as-zebra: var\(--as-paper\);/);
      expect(css).toMatch(/--as-title-font: var\(--title-font,/);
      expect(css).toMatch(/--as-font: var\(--subtitle-font,/);
      // No white is hard-coded outside the token.
      expect(css.replace(/--as-(?:paper|on-accent):[^;]*;/g, "")).not.toMatch(
        /#fff\b/
      );
    });

    it("Other Configurations: Hide Totals on the document hides the totals, total row and words", () => {
      const shown = render();
      expect(shown).toMatch(/class="as-words ceres-subtotal-words"/);
      const hidden = render((invoice) => {
        invoice.hideTotals = true;
      });
      expect(hidden).not.toMatch(/class="as-words ceres-subtotal-words"/);
      expect(
        resolveSettings(
          state((invoice) => {
            invoice.hideTotals = true;
          })
        ).totalsRow
      ).toBe(false);
    });

    it("Other Configurations: Show Refrens branding", () => {
      expect(render()).not.toContain("refrens-branding-widget");
      expect(
        render((invoice) => {
          invoice.showBranding = true;
        })
      ).toContain("refrens-branding-widget");
    });

    it("document details follow the business's saved order", () => {
      expect(metaKeys()).toEqual([
        "invoiceNumber",
        "invoiceDate",
        "customHeader",
      ]);
      expect(
        metaKeys((invoice) => {
          invoice.documentFieldOrder = ["DWG. NO", { key: "invoiceDate" }];
        })
      ).toEqual(["customHeader", "invoiceDate", "invoiceNumber"]);
      expect(
        metaKeys((invoice) => {
          invoice.template = {
            ...invoice.template,
            documentDetailsOrder: ["invoice_date"],
          };
        })
      ).toEqual(["invoiceDate", "invoiceNumber", "customHeader"]);
    });

    it("Watermark: drawn by the shared widget the template loads", () => {
      const index = fs.readFileSync(
        path.join(TEMPLATE_DIR, "index.ts"),
        "utf8"
      );
      expect(index).toContain('import "../../widgets/watermark"');
    });
  });

  describe("AiSensy Template — Refrens match (2026-10-19)", () => {
    const unitRow = (unitColumn?: string) =>
      template(
        normalizeInvoiceTemplateState(
          withRefrensDefaults(
            (() => {
              const root = JSON.parse(JSON.stringify(fixture));
              const invoice = root.invoice || root;
              invoice.advanceOptions = { ...invoice.advanceOptions };
              delete invoice.advanceOptions.unitColumn;
              if (unitColumn) invoice.advanceOptions.unitColumn = unitColumn;
              invoice.items.forEach((item: Json) => {
                if (!item.group) item.unit = "PCS";
              });
              return root;
            })()
          )
        )
      );

    it("prints the unit where the unit setting puts it, as refrens.com does", () => {
      // Unset (Refrens' default) and SEPARATE_COLUMN: a Unit column of its own.
      expect(unitRow()).toMatch(/<th[^>]*data-col="unit"/);
      expect(unitRow("SEPARATE_COLUMN")).toMatch(/<th[^>]*data-col="unit"/);
      // Merged into Quantity: "1 (PCS)", no Unit column.
      const merged = unitRow("MERGE_QUANTITY");
      expect(merged).not.toMatch(/<th[^>]*data-col="unit"/);
      expect(merged).toMatch(/\d \(PCS\)/);
      // With the item name: "Unit: PCS" under it, no Unit column.
      const named = unitRow("MERGE_NAME");
      expect(named).not.toMatch(/<th[^>]*data-col="unit"/);
      expect(named).toContain("Unit: PCS");
    });

    it("adds a Notes column to the payments when a payment has notes", () => {
      const html = render((invoice) => {
        invoice.advanceOptions.showPaymentsTable = true;
        invoice.allPayments = [
          {
            amount: 1000,
            paymentDate: "2026-06-01",
            paymentMethod: "CASH",
            notes: "Hi sweet",
          },
        ];
      });
      expect(html).toMatch(/<th>Notes<\/th>[\s\S]*?Hi sweet/);
      expect(html).toContain(
        '<h3 class="as-card-title" data-role="title">Payments</h3>'
      );
    });

    it("spells foreign amounts in their own units, as refrens.com", () => {
      expect(foreignAmountInWords(5400.18, "USD").toUpperCase()).toBe(
        "FIVE THOUSAND FOUR HUNDRED DOLLARS AND EIGHTEEN CENTS ONLY"
      );
      expect(foreignAmountInWords(1800, "SAR").toUpperCase()).toBe(
        "ONE THOUSAND EIGHT HUNDRED RIYALS ONLY"
      );
    });
  });

  describe("AiSensy Template — description and note tables in print", () => {
    it("repeats a description or note table's headings on every page, breaking between its rows", () => {
      const source = fs.readFileSync(
        path.join(TEMPLATE_DIR, "styles.css"),
        "utf8"
      );
      const print = source.slice(source.indexOf("@media print"));
      expect(print).toMatch(
        /\.as-doc :is\(\.as-item-desc, \.as-note-body\) \.toastui-editor-contents thead \{\s*display: table-header-group;/
      );
      expect(print).toMatch(
        /\.as-doc :is\(\.as-item-desc, \.as-note-body\) \.toastui-editor-contents tr \{\s*break-inside: avoid;/
      );
    });
  });

  describe("AiSensy Template — boxes split by a page break", () => {
    it("draws a split box's border on each page's piece", () => {
      const source = fs.readFileSync(
        path.join(TEMPLATE_DIR, "styles.css"),
        "utf8"
      );
      const print = source.slice(
        source.indexOf("A box split by a page break closes")
      );
      expect(print).toMatch(/\.as-card \{[^}]*box-decoration-break: clone;/);
    });
  });

  describe("AiSensy Template — Refrens match (2026-10-23)", () => {
    it("prints the status tag on paper as refrens.com's PDFs do", () => {
      const tag = (billType: string, status: string) =>
        view((invoice) => {
          invoice.billType = billType;
          invoice.status = status;
        }).status;
      expect(tag("INVOICE", "PARTIAL")).toMatchObject({
        text: "Part Paid",
        inPrint: true,
      });
      expect(tag("QUOTATION", "UNPAID")).toMatchObject({
        text: "Created",
        inPrint: false,
      });
      expect(tag("QUOTATION", "DRAFT")).toMatchObject({
        text: "Draft",
        inPrint: true,
      });
    });

    it("keeps the business's own 'Tax' wording on the column and its totals row", () => {
      const html = render((invoice) => {
        invoice.igst = true;
        invoice.columns = invoice.columns.map((column: Json) =>
          column.key === "igst" ? { ...column, label: "Tax" } : column
        );
      });
      expect(html).not.toMatch(
        /data-ceres-subtotal-row="igst[^"]*"[\s\S]{0,200}?>\s*IGST/
      );
    });

    it("prints table money with its sign, rates and flat discounts as entered", () => {
      const html = render((invoice) => {
        invoice.items[1].rate = 180.5;
        invoice.items[1].discount = { discountType: "FIXED", amount: 50 };
      });
      const body = html.slice(
        html.indexOf("</thead>"),
        html.indexOf("as-bottom")
      );
      expect(body).toContain("₹180.5<");
      expect(body).toMatch(/₹[\d,]+\.\d\d</);
    });

    it("prints the UPI ID once: under the QR when there is one", () => {
      const html = render((invoice) => {
        invoice.paymentOptions = { ...invoice.paymentOptions, upi: true };
        invoice.upi = { vpa: "shop@okbank" };
      });
      const bank = html.slice(html.indexOf('data-section="bank"'));
      const ids =
        bank.slice(0, bank.indexOf("</section>")).match(/shop@okbank/g) || [];
      // The QR's alt text names it too; the printed text has it once.
      expect(ids.length).toBeLessThanOrEqual(2);
      expect(bank).not.toMatch(
        /as-bank-upi">UPI<\/span>[\s\S]*?shop@okbank[\s\S]*?as-upi-id/
      );
    });

    it("titles the compliance card by what it holds", () => {
      const einvoice = view((invoice) => {
        invoice.irn = {
          Irn: "abc123",
          AckNo: "1122",
          AckDt: "2026-05-27 10:00:00",
        };
      });
      expect(einvoice.compliance.title).toBe("E-Invoice Details");
      const eway = view((invoice) => {
        invoice.irn = { EwbNo: "6811", EwbDt: "2026-05-27 10:00:00" };
      });
      expect(["Eway Bill Details", ""]).toContain(eway.compliance.title);
    });

    it("wraps a worded transport entry; a code or figure keeps to one line", () => {
      const rows = view((invoice) => {
        invoice.transportDetails = {
          challanNumber: "flyadeal warehouse SAUDI ARABIAN AIRLINES NO 160-11",
          vehicleNumber: "WB01AB1234",
        };
      }).transport?.rows as Json[];
      expect(rows.find((row) => row.key === "challanNumber")?.isNum).toBe(
        false
      );
      expect(rows.find((row) => row.key === "vehicleNumber")?.isNum).toBe(true);
    });
  });

  describe("AiSensy Template — failed images", () => {
    it("prints nothing for an image that fails to load: no broken mark, no alt text", () => {
      const css = fs.readFileSync(
        path.join(TEMPLATE_DIR, "styles.css"),
        "utf8"
      );
      expect(css).toMatch(/\.as-doc img\.is-broken,[^{]*\{\s*display: none;/);
      const helpers = fs.readFileSync(
        path.join(TEMPLATE_DIR, "helpers.ts"),
        "utf8"
      );
      expect(helpers).toMatch(
        /addEventListener\(\s*"error",[\s\S]*?classList\.add\("is-broken"\)[\s\S]*?true\s*\)/
      );
    });
  });

  describe("AiSensy Template — tax and discount rows as refrens.com prints them", () => {
    it("follows the document's own tax view: one CGST / SGST row, no rates added", () => {
      const rows = view().totals.rows.map((row: Json) => row.label);
      expect(rows).toContain("CGST");
      expect(rows.some((label: string) => /^CGST \(/.test(label))).toBe(false);
    });

    it("labels the discount row without a rate", () => {
      const rows = view().totals.rows as Json[];
      const discount = rows.find((row) => row.key === "discount");
      expect(discount?.label).not.toMatch(/%\)/);
    });
  });

  describe("AiSensy Template — item table look (refrens.com AiSensy)", () => {
    it("gives group rows their turn in the zebra, with no grey of their own (user, 2026-10-24)", () => {
      const { rows } = view().table;
      const group = rows.findIndex((row: Json) => row.isGroupHeader);
      expect(group).toBeGreaterThanOrEqual(0);
      expect(rows[group].isStripe).toBe(group % 2 === 0);
      expect(rows[group + 1].isStripe).toBe(!rows[group].isStripe);
      const html = render();
      expect(html).toMatch(
        /<tr class="as-group-row(?: is-stripe)?" data-testid="group-row">/
      );
      const striped = rows.findIndex(
        (row: Json) => row.isGroupHeader && row.isStripe
      );
      if (striped >= 0) {
        expect(html).toMatch(
          /<tr class="as-group-row is-stripe" data-testid="group-row">/
        );
      }
      const css = fs.readFileSync(
        path.join(TEMPLATE_DIR, "styles.css"),
        "utf8"
      );
      expect(css).not.toMatch(/\.as-group-row(?: > td)? \{[^}]*background/);
    });

    it("keeps the table's corners square and the Total row on the paper", () => {
      const css = fs.readFileSync(
        path.join(TEMPLATE_DIR, "styles.css"),
        "utf8"
      );
      // classic.pdf: square corners, #1c2f34 rules.
      expect(css).toMatch(/\.as-items-scroll \{[^}]*border-radius: 0;/);
      expect(css).toMatch(
        /\.as-items-section \{[^}]*--as-line: var\(--as-rule\);/
      );
      expect(css).toMatch(
        /\.as-total-row > td \{\s*background: var\(--as-zebra\);/
      );
    });
  });

  describe("AiSensy Template — review round 2 (2026-10-23)", () => {
    const css = () =>
      fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

    it("draws the e-invoice QR from irn.SignedQRCode and drops the document QR", () => {
      const signed = "eyJhbGciOiJSUzI1NiJ9.".padEnd(948, "x");
      const compliance = mapCompliance(
        state((invoice) => {
          invoice.documentQr = "doc-qr-payload";
          invoice.irn = { Irn: "abc", SignedQRCode: signed, Status: "ACT" };
        })
      );
      expect(compliance.qr.irn).toMatch(/^data:image\/svg\+xml/);
      expect(compliance.qr.document).toBe("");
      // Every QR is 120 px, the e-invoice's too (user request, 2026-10-24).
      expect(css()).toMatch(
        /\.as-qr img \{[^}]*width: 120px;\s*height: 120px;/
      );
      expect(css()).toMatch(
        /\.as-upi-qr \{[^}]*width: 120px;\s*height: 120px;/
      );
      expect(css()).not.toMatch(/150px/);
    });

    it("rules the summary tables both ways, square corners", () => {
      expect(css()).toMatch(
        /\.as-widget-table \.ceres-table td \{[^}]*border-inline-end: 1px solid var\(--as-line\);\s*border-bottom: 1px solid var\(--as-line\);/
      );
      expect(css()).toMatch(
        /\.as-widget-table \.ceres-table-section \{[^}]*overflow: clip;\s*border-radius: 0;/
      );
      // No grey outline beside the purple header: the wrappers draw no border.
      expect(css()).not.toMatch(/\.ceres-table-section \{[^}]*border: 1px/);
      expect(css()).not.toMatch(
        /\.as-items-scroll \{\s*max-width: 100%;[^}]*border: 1px/
      );
    });
  });

  describe("AiSensy Template — enquiry line", () => {
    it("is centred", () => {
      const css = fs.readFileSync(
        path.join(TEMPLATE_DIR, "styles.css"),
        "utf8"
      );
      expect(css).toMatch(/\.as-enquiry \{[^}]*text-align: center;/);
    });
  });

  describe("AiSensy Template — band in print", () => {
    it("prints each band row whole and keeps the title with the parties", () => {
      const css = fs.readFileSync(
        path.join(TEMPLATE_DIR, "styles.css"),
        "utf8"
      );
      expect(css).toMatch(
        /\.as-band-row,\s*\.as-band-logistics > \* \{\s*break-inside: avoid;/
      );
      expect(css).toMatch(/\.as-title-block \{\s*break-after: avoid-page;/);
    });
  });

  describe("AiSensy Template — HSN and Tax Summary columns", () => {
    it("spreads their columns equally", () => {
      const css = fs.readFileSync(
        path.join(TEMPLATE_DIR, "styles.css"),
        "utf8"
      );
      expect(css).toMatch(
        /\[data-section="hsn"\], \[data-section="tax-summary"\]\) \.ceres-table\.is-even \{\s*width: 100%;\s*table-layout: fixed;/
      );
    });
  });

  describe("AiSensy Template — review round 6 (2026-10-24)", () => {
    const css = (): string =>
      fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    const hbs = (): string =>
      fs.readFileSync(path.join(TEMPLATE_DIR, "template.hbs"), "utf8");

    it("closes every page's piece of the item table in print", () => {
      // A repeated, empty footer draws the bottom corners; the headings' end cells the top ones.
      expect(hbs()).toMatch(
        /<tfoot class="as-items-corners" aria-hidden="true">/
      );
      expect(css()).toMatch(/\.as-items-corners \{\s*display: none;/);
      expect(css()).toMatch(
        /\.as-items > \.as-items-corners \{\s*display: table-footer-group;/
      );
      expect(css()).toMatch(
        /\.as-items > thead > tr > th:first-child \{\s*border-inline-start: 1px solid var\(--as-line\);\s*border-start-start-radius: 0;/
      );
      // The items' last row stays square where the split-off totals follow.
      expect(css()).toMatch(
        /\.as-items:not\(:has\(\+ \[data-as-totals-split\]\)\) > tbody:last-of-type/
      );
      expect(css()).toMatch(
        /\.as-items\[data-as-totals-split\]\.is-joint-left::before \{/
      );
      expect(css()).not.toMatch(/\.as-items[^{]*> tbody:last-child/);
    });

    it("starts the e-invoice QR level with the first detail", () => {
      expect(css()).toMatch(
        /\.as-cards > \.as-compliance \{[^}]*display: grid;[^}]*grid-template-columns: minmax\(0, 1fr\) auto;/
      );
      expect(css()).toMatch(
        /\.as-compliance > \.as-compliance-text > \.as-card-title \{\s*grid-column: 1 \/ -1;/
      );
    });

    it("keeps the enquiry line and group headings with what they belong to in print", () => {
      expect(css()).toMatch(
        /\.as-doc \.as-enquiry \{\s*break-before: avoid-page;/
      );
      expect(css()).toMatch(
        /\.as-items \.as-group-row \+ tr \{\s*break-before: avoid;/
      );
    });

    it("never wraps a value with a digit; print wraps cells as the screen does", () => {
      expect(css()).not.toMatch(/is-print-compact/);
      expect(
        fs.readFileSync(path.join(TEMPLATE_DIR, "helpers.ts"), "utf8")
      ).toMatch(/\/\\d\/\.test\(value\)\s*\?\s*" has-digits"/);
    });

    it("puts the totals straight after the items on a phone", () => {
      expect(css()).toMatch(
        /@container as-doc \(width < 600px\) \{\s*\.as-bottom-side \{\s*display: contents;[^}]*\}\s*(?:\/\*[^*]*\*\/\s*)?\.as-bottom-side > :is\(\.as-totals-table, \.as-words\) \{\s*order: -1;/
      );
    });
  });

  describe("AiSensy Template — review round 5 (2026-10-24)", () => {
    const css = (): string =>
      fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

    it("draws no border and no rounded corners on item images", () => {
      expect(css()).toMatch(
        /\.as-doc \.as-items :is\(\.as-thumbnail, \.ceres-image, \.as-large-image\) \{\s*border: 0;\s*border-radius: 0;/
      );
    });

    // User (2026-11-25): the UPI note at 11 px in a readable grey.
    it("sets the UPI note in 11 px grey", () => {
      expect(css()).toMatch(
        /\.as-upi-note \{[^}]*color: var\(--as-code\);[^}]*font-size: calc\(11px \* var\(--as-text-scale, 1\)\)/
      );
      expect(css()).toMatch(/--as-code: #666670;/);
    });

    it("sets the UPI caption in the ink colour at 11 px, medium (classic.pdf)", () => {
      expect(css()).toMatch(
        /\.as-upi-caption \{[^}]*color: var\(--as-ink\);[^}]*font-size: calc\(var\(--as-font-size-section\)[^}]*font-weight: 500;/
      );
    });

    it("prints terms, notes, additional info and attachments without a box", () => {
      const rule = css().match(
        /\.as-card:is\(\s*\.as-widget-table,([^)]*)\) \{([^}]*)\}/
      );
      expect(rule).not.toBeNull();
      ["terms", "notes", "additional", "attachments"].forEach((section) =>
        expect(rule?.[1]).toContain(`[data-section="${section}"]`)
      );
      expect(rule?.[2]).toMatch(/padding: 0;/);
      expect(rule?.[2]).toMatch(/border: 0;/);
      expect(rule?.[2]).toMatch(/border-radius: 0;/);
      expect(rule?.[2]).toMatch(/background: none;/);
    });
  });

  describe("sales order bank account from the PDF service's data", () => {
    it("takes bankAccountDetails when bankAccount is only the account's id", () => {
      const order = {
        invoice: {
          billType: "SALESORDER",
          bankAccount: "000000000000000000000001",
          bankAccountDetails: {
            accountNo: "1234 5678 9012",
            name: "Test Traders",
            bank: "Example Bank",
          },
        },
      };
      const result = withRefrensDefaults(order) as {
        invoice: Record<string, unknown>;
      };
      expect(result.invoice.bankAccount).toEqual({
        accountNo: "1234 5678 9012",
        name: "Test Traders",
        bank: "Example Bank",
      });
      // An account already sent whole is kept.
      const whole = {
        invoice: {
          bankAccount: { accountNo: "1" },
          bankAccountDetails: { accountNo: "2" },
        },
      };
      expect(
        (withRefrensDefaults(whole) as typeof whole).invoice.bankAccount
      ).toEqual({ accountNo: "1" });
    });
  });

  describe("AiSensy Template — real PDF findings (2026-11-01)", () => {
    // Khmer party names printed as boxes: the PDF service has no fallback fonts.
    it("loads the Noto face of a script found in the document's text", () => {
      const khmer = state((invoice) => {
        (invoice.billedTo as Record<string, unknown>).name = "យេសរាល យេសរាល។";
      });
      expect(mapScript(khmer).font).toBe("'Noto Sans Khmer'");
      expect(template(khmer)).toContain("--as-script-font: 'Noto Sans Khmer';");
      expect(mapScript(state()).font).toBe("");
    });

    // Tabloid fell back to A4: the page was laid out an A4 column wide.
    it("lays a Tabloid page out at Tabloid width", () => {
      const tabloid = mapPrint({
        pdfOptions: { format: "tabloid", xMargins: 1, zoomSize: 1 },
      });
      const a4 = mapPrint({
        pdfOptions: { format: "a4", xMargins: 1, zoomSize: 1 },
      });
      expect(tabloid.printWidth).toBe(
        Math.floor((279.4 / 25.4) * 96 - 2 * 30 - 4)
      );
      expect(tabloid.printWidth).toBeGreaterThan(a4.printWidth);
    });

    // Long custom totals took the whole row and the labels broke letter by letter (A00052-E).
    it("keeps the totals' labels a word wide and lets a custom value wrap", () => {
      const css = fs.readFileSync(
        path.join(TEMPLATE_DIR, "styles.css"),
        "utf8"
      );
      expect(css).toMatch(
        /grid-template-columns: minmax\(min-content, 1fr\) minmax\(min-content, 1fr\);/
      );
      expect(css).toMatch(
        /\.as-extra-row \.as-num:not\(\[data-testid="num"\]\) \{\s*white-space: normal;/
      );
    });
  });

  describe("AiSensy Template — line height and browser-print margins (2026-11-02)", () => {
    const css = () =>
      fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

    // User: the lines read too far apart; every line height follows the text scale.
    it("sets body lines at 13 on 20 (native AiSensy) and no line height in fixed pixels", () => {
      expect(css()).toMatch(/--as-lh: 1\.5385;/);
      expect(css()).not.toMatch(/line-height: \d+px/);
    });

    // User: margins did not follow the setting in a browser's print (always 1 cm).
    it("gives a browser's print the document's side margins", () => {
      const html = render((invoice) => {
        invoice.template = { pdfOptions: { xMargins: "2" } };
      });
      // Refrens' margins: 30 px of the paper per step (Wide 2 = 60 px), Narrow 0.5 when unset.
      expect(html).toContain('data-as-side-margin="60"');
      const print = mapPrint({ pdfOptions: { xMargins: "2" } });
      expect(print.browserPrintWidth).toBe(print.printWidth);
      expect(mapPrint({ pdfOptions: {} }).sideMargin).toBe("15");
      expect(mapPrint({ pdfOptions: { xMargins: "0" } }).sideMargin).toBe("0");
    });
  });

  describe("AiSensy Template — print size (2026-11-02)", () => {
    // Print at the screen's size, like the E-commerce template, zoomed by the text scale alone:
    // each size prints at its own (user, 2026-11-02: Smaller printed as Normal).
    it("prints every text scale at its own size, 0.8 and unset by the template's own zoom", () => {
      const print = (pdfOptions: Json) => mapPrint({ pdfOptions });
      // No zoom of the document's own: the page's html zoom is the text scale.
      ["0.8", "0.9", "1", "1.2"].forEach((zoomSize) =>
        expect(print({ zoomSize }).printScale).toBe("1")
      );
      expect(printScaleFor()).toBe(1);
      // Refrens' renderer zooms <html> by 0.9, 1, 1.1 and 1.2, not 0.8 nor unset: the template's.
      expect(print({}).ownPrintZoom).toBe("0.8");
      expect(print({ zoomSize: "0.8" }).ownPrintZoom).toBe("0.8");
      expect(print({ zoomSize: "0.9" }).ownPrintZoom).toBeUndefined();
      expect(print({ zoomSize: 1 }).ownPrintZoom).toBeUndefined();
      expect(render()).toContain(
        '<style id="as-own-zoom">@media print { :where(html) { zoom: 0.8; } }</style>'
      );
      // The page is laid out under that zoom: wider in CSS px.
      expect(print({}).printWidth).toBe(950);
    });

    // Chrome prints its date / title / URL / page-number stamps in a page's top and bottom
    // margins: they are 0 in a browser's print, the frame's margin rows put 1 cm back.
    it("gives a browser's print margin rows instead of page margins", () => {
      const html = render();
      expect(html.match(/<tr class="as-page-margin"/g)).toHaveLength(2);
      const css = fs.readFileSync(
        path.join(TEMPLATE_DIR, "styles.css"),
        "utf8"
      );
      expect(css).toMatch(
        /body:not\(\[class~="isDibella"\]\) \.as-doc:not\(\.is-pageless\) \.as-page-frame > \* > tr\.as-page-margin \{\s*display: table-row;/
      );
    });
  });

  /*
   * Refrens' AiSensy (user's "AiSensy - Web View" PDF, 2026-11-19): logo | title, status and
   * business address; Billed By | Billed To | <Document> Details; Shipped From | Shipped To |
   * Transport Details; an outlined table on a grey heading row; terms, notes and Bank and UPI on
   * the left; totals, a theme-coloured grand-total bar, the amount in words and the signature on
   * the right.
   */
  describe("AiSensy Template — AiSensy design (2026-11-19)", () => {
    const css = () =>
      fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");

    it("adds the amount due to an invoice's details, never to a quotation's", () => {
      const due = (billType: string) =>
        view((invoice) => {
          invoice.billType = billType;
        }).details.find((row) => row.key === "dueAmount");
      expect(due("INVOICE")?.label).toBe("Due Amount");
      expect(due("INVOICE")?.value).toMatch(/^₹/);
      expect(due("QUOTATION")).toBeUndefined();
      // Hidden with the totals by the stylesheet, so a live Hide Totals takes it away and back.
      expect(css()).toMatch(
        /\.as-doc:has\(\.as-grand-row\.is-hidden-by-totals\) \.as-detail\[class~="as-meta-dueAmount"\] \{\s*display: none;/
      );
    });

    // User 2026-11-25: a row with two lines on one side (a converted amount, a long custom
    // value) left the other cell short and its rules half way down ("ye kya layout hai").
    it("keeps every totals row one ruled box: cells as tall as the row, no outline over the bar", () => {
      const sheet = fs.readFileSync(
        path.join(TEMPLATE_DIR, "styles.css"),
        "utf8"
      );
      expect(sheet).toMatch(
        /\.as-totals-table \.as-totals > tr \{[^}]*grid-template-columns: subgrid;[^}]*align-items: stretch;/
      );
      expect(sheet).toMatch(
        /\.as-totals-table \.as-totals th,\s*\.as-totals-table \.as-totals td \{[^}]*border-bottom: 1px solid var\(--as-rule\);/
      );
      expect(sheet).not.toMatch(/\.as-grand-row \{[^}]*outline:/);
    });

    // User 2026-11-25 (quotation LTG3443): an invisible custom currency symbol prints as it is.
    it("prints an invisible custom currency symbol as nothing, never a box", () => {
      expect(isInvisibleSymbol("\u3164")).toBe(true);
      expect(isInvisibleSymbol("₹")).toBe(false);
      const html = template(
        withMoneyDefaults(
          state((invoice) => {
            invoice.customCurrencySymbol = "\u3164";
          })
        )
      );
      expect(html).not.toContain("\u3164");
    });

    it("draws the table in black rules under a theme-tinted heading row (native AiSensy)", () => {
      const sheet = css();
      expect(sheet).toMatch(
        /--as-accent: var\(--primary-color, var\(--as-theme, #16a9e0\)\)/
      );
      expect(sheet).toMatch(
        /--as-head-tint: color-mix\(in srgb, var\(--as-accent\) 11%, var\(--as-paper\)\);/
      );
      expect(sheet).toMatch(
        /\.as-items-section \{[^}]*--as-line: var\(--as-rule\);/
      );
      expect(sheet).toMatch(
        /\.as-items > thead > tr \{\s*background: var\(--as-head-tint\);/
      );
    });

    it("fills the grand total's bar with the theme colour on the row and each cell, the outline on the cells", () => {
      expect(css()).toMatch(
        /\.as-totals \.as-grand-row \{[^}]*background: var\(--as-accent\);/
      );
      expect(css()).toMatch(
        /\.as-grand-row > \* \{[^}]*background: var\(--as-accent\);[^}]*color: var\(--as-on-accent\);/
      );
      // User (2026-11-26): no hairline between the top rule and the bar; rules meet cleanly.
      expect(css()).toMatch(/\.as-totals-table \.as-totals \{[^}]*border: 0;/);
      expect(css()).toMatch(
        /> tr:nth-child\(1 of :not\(\.is-hidden-by-totals, \.is-hidden-by-taxes, \.is-blank-row, \[style\*="none"\]\)\)\s*> \* \{\s*border-top: 1px solid var\(--as-rule\);/
      );
      // User (2026-11-26, AED invoice): no white hairline between the row above and the bar in
      // the preview — the rule above the bar is the bar's own border, over the row's rule.
      expect(css()).toMatch(
        /> tr\.as-grand-row:not\(:nth-child\(1 of [^)]*\)\)\)\s*> \* \{\s*position: relative;\s*margin-top: -1px;\s*border-top: 1px solid var\(--as-rule\);/
      );
    });
  });

  describe("AiSensy Template — light theme colours", () => {
    it("draws headings and table rules in ink for a light theme colour, the theme colour otherwise", () => {
      const html = (color: string) =>
        render((invoice) => {
          invoice.template = {
            ...((invoice.template as Json) || {}),
            primaryColor: color,
          };
        });
      expect(html("#ffd400")).toContain("--as-accent-text: #22272f;");
      expect(html("#ffffff")).toContain("--as-accent-text: #22272f;");
      expect(html("#0b1f4d")).not.toContain("--as-accent-text:");
    });
  });

  describe("AiSensy Template — live colour contrast (Lydia)", () => {
    it("re-checks text contrast whenever Lydia changes the colour live", () => {
      const index = fs.readFileSync(
        path.join(TEMPLATE_DIR, "index.ts"),
        "utf8"
      );
      expect(index).toMatch(/registerAiSensyThemeContrast\(\);/);
      const helpers = fs.readFileSync(
        path.join(TEMPLATE_DIR, "helpers.ts"),
        "utf8"
      );
      // Watches <html>'s style (where the renderer writes --primary-color) and new documents.
      expect(helpers).toMatch(/attributeFilter: \["style"\]/);
      expect(helpers).toMatch(
        /setProperty\("--as-accent-text", INK_ON_LIGHT\)/
      );
    });
  });

  describe("AiSensy Template — AiSensy design (client's Tax Invoice, 2026-12-08)", () => {
    const css = fs.readFileSync(path.join(TEMPLATE_DIR, "styles.css"), "utf8");
    const shipped = (invoice: Json) => {
      Object.assign(invoice, {
        shippedTo: {
          name: "Sample Site",
          street: "Plot 4, Sample Park",
          city: "Hyderabad",
          pincode: "500081",
          state: "Telangana",
          country: "IN",
        },
        shippedFrom: {
          name: "Sample Works",
          street: "Unit 2, Sample Estate",
          city: "Kolkata",
          pincode: "700001",
          state: "West Bengal",
          country: "IN",
          gstin: "19ABCDE1234F1Z5",
        },
      });
    };

    it("lays the page out top to bottom: header, grid bands, details, items, totals, bank", () => {
      const html = render();
      const order = [
        'data-section="header"',
        'data-section="parties"',
        'data-section="details"',
        'data-section="items"',
        'data-section="totals"',
        'data-section="bank"',
      ].map((marker) => html.indexOf(marker));
      expect(order.every((at) => at >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      // Everything between the letterhead and the footer sits in the frame.
      expect(html.indexOf('class="as-sheet"')).toBeLessThan(order[0]);
    });

    it("puts the title, the logo and the business's lines in the header, the document QR beside them", () => {
      const html = render((invoice) => {
        invoice.logo = "https://example.com/logo.png";
      });
      const header = html.slice(
        html.indexOf('data-section="header"'),
        html.indexOf('data-section="parties"')
      );
      expect(header).toContain(
        '<h1 class="as-title" data-role="title">Equipment Quotation</h1>'
      );
      expect(header).toContain("as-logo");
      expect(header).toContain(
        '<p class="as-seller-name" dir="auto">Apex Engineering</p>'
      );
      expect(header).toMatch(
        /as-seller-label">GSTIN : <\/span><span class="as-seller-value">19ABCDE1234F1Z5/
      );
      expect(header).toContain('data-ceres-field-container="documentQr"');
    });

    it("prints the logo only from the document (the business profile's does not stand in)", () => {
      const html = render((invoice) => {
        delete invoice.logo;
        invoice.billedBy.logo = "https://example.com/profile-logo.png";
      });
      expect(html).not.toContain('class="as-logo"');
      expect(html).not.toContain("profile-logo.png");
    });

    it("flows the blocks two to a band: Billed To | Shipped From (Remit To), Contact Information | Shipped To", () => {
      const roles = (edit?: (invoice: Json) => void) =>
        view(edit).gridBands.map((band) =>
          band.blocks.map((block) => block.role)
        );
      expect(roles(shipped)).toEqual([
        ["billed-to", "shipped-from"],
        ["contact", "shipped-to"],
      ]);
      // The business (Billed By) prints in the header only, never as a grid block.
      expect(roles(shipped).flat()).not.toContain("billed-by");
      // Without a Shipped From the next block closes up beside Billed To.
      expect(roles()).toEqual([["billed-to", "contact"]]);
      // A band with one block keeps the right half as an empty ruled cell.
      expect(
        view((invoice) => {
          invoice.contact = {};
        }).gridBands[0]
      ).toMatchObject({ single: true });
    });

    it("labels each block's rows Name / Address / City/State/Zip, then the party's numbers", () => {
      const [buyer, from] = view(shipped).gridBands[0].blocks;
      expect(buyer.caption).toBe("Client Name:");
      expect(buyer.rows.map((row) => row.label)).toEqual([
        "Name:",
        "Address:",
        "City/State/Zip:",
        "GSTIN:",
        "Email:",
      ]);
      expect(buyer.rows[0]).toMatchObject({
        value: "SAMPLE CLIENT PVT LTD",
        strong: true,
      });
      // Shipped From (the reference's Remit To): its name, address and numbers.
      expect(from.caption).toBe("Shipped From:");
      expect(from.rows.map((row) => [row.label, row.value])).toEqual([
        ["Name:", "Sample Works"],
        ["Address:", "Unit 2, Sample Estate"],
        ["City/State/Zip:", "Kolkata, West Bengal, India - 700001"],
        ["GSTIN:", "19ABCDE1234F1Z5"],
      ]);
      // The client's own email stays in its block.
      expect(buyer.rows).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            label: "Email:",
            value: "client@example.com",
          }),
        ])
      );
    });

    it("fills Contact Information from the document's Your Contact Details (email, phone)", () => {
      const contact = view((invoice) => {
        invoice.contact = { email: "desk@example.com", phone: "+919800000000" };
      })
        .gridBands.flatMap((band) => band.blocks)
        .find((block) => block.role === "contact")!;
      expect(contact.role).toBe("contact");
      expect(contact.caption).toBe("Contact Information:");
      expect(contact.rows.map((row) => [row.label, row.value])).toEqual([
        ["Contact Email:", "desk@example.com"],
        ["Contact Phone:", "+919800000000"],
      ]);
      // Not again as an enquiry line at the foot.
      expect(
        render((invoice) => {
          invoice.contact = { email: "desk@example.com" };
        })
      ).not.toContain('data-testid="enquiry"');
    });

    it("drops Contact Information when the document has no contact details", () => {
      const roles = view((invoice) => {
        invoice.contact = { email: null, phone: null };
      }).gridBands.flatMap((band) => band.blocks.map((block) => block.role));
      expect(roles).not.toContain("contact");
    });

    it("puts Country / Place of Supply under Shipped To, else among the details (live toggles kept)", () => {
      const withShip = view(shipped);
      const ship = withShip.gridBands[1].blocks[1];
      expect(ship.rows.map((row) => row.label)).toEqual(
        expect.arrayContaining(["Country of Supply:", "Place of Supply:"])
      );
      expect(withShip.detailCells.map((cell) => cell.key)).not.toContain(
        "placeOfSupply"
      );
      const html = render();
      expect(tagWith(html, "data-ceres-place-of-supply")).toContain(
        "as-meta-placeOfSupply"
      );
      expect(html).toMatch(
        /as-meta-placeOfSupply[^>]*><span class="as-detail-label">Place of Supply<\/span><span class="as-detail-value">West Bengal \(19\)/
      );
    });

    it("names the Place of Supply from its GST code, as refrens.com", () => {
      const cells = view((invoice) => {
        invoice.placeOfSupply = "29";
      }).detailCells;
      expect(cells.find((cell) => cell.key === "placeOfSupply")?.value).toBe(
        "Karnataka (29)"
      );
    });

    it("writes the details as names over values, without colons, the custom headers after the dates", () => {
      const cells = view().detailCells;
      expect(cells.slice(0, 3).map((cell) => [cell.label, cell.value])).toEqual(
        [
          ["Drawing No", "QT-R2/A5/880/SR/46/26-27"],
          ["Date", "2026-05-27"],
          ["DWG. NO", "R1"],
        ]
      );
      // Only the IRN breaks inside its cell; other values take more of the strip (fitDetails).
      expect(cells[0].isToken).toBe(false);
      const html = render();
      expect(html).toContain('<span class="as-detail-label">Drawing No</span>');
    });

    it("keeps an IRN cell for the live update, hidden while there is no IRN", () => {
      const html = render((invoice) => {
        invoice.isEInvoiceGenerated = false;
      });
      const irnCell = tagWith(html, "as-meta-irn");
      if (irnCell) expect(irnCell).toContain("display:none");
    });

    it("numbers the items #1, #2 … from 1 again in each group, as the reference", () => {
      const html = render();
      const serials = [
        ...html.matchAll(
          /as-col-serial" data-col="sr"[^>]*><span class="as-num" data-testid="num">([^<]+)</g
        ),
      ].map((m) => m[1]);
      expect(serials).toEqual(["#1", "#1", "#2", "#3", "#4", "#1", "#2", "#3"]);
    });

    it("puts the table's columns on the bands' grid lines only in the reference's shape", () => {
      expect(view().table.onGrid).toBe(false);
      const narrow = view((invoice) => {
        invoice.columns = invoice.columns.filter((column: Json) =>
          ["name", "quantity", "rate", "amount"].includes(column.key)
        );
        invoice.items.forEach((item: Json) => {
          delete item.unit; // no separate Unit column
        });
      });
      expect(narrow.table.header).toHaveLength(4);
      expect(narrow.table.onGrid).toBe(true);
    });

    it("prints the amount in words beside the totals, the Bank Details under them", () => {
      const html = render();
      const band = html.slice(
        html.indexOf('class="as-sum-band"'),
        html.indexOf('class="as-pay-band"')
      );
      expect(band.indexOf("data-ceres-total-in-words")).toBeGreaterThan(-1);
      expect(band.indexOf("data-ceres-total-in-words")).toBeLessThan(
        band.indexOf('data-section="totals"')
      );
      expect(html).toMatch(
        /as-words-value">Ten Lakh Twenty One Thousand [A-Z]/
      );
      expect(html.indexOf('data-section="bank"')).toBeGreaterThan(
        html.indexOf('class="as-pay-band"')
      );
    });

    it("puts terms and notes after the bank details, in ruled boxes", () => {
      const html = render((invoice) => {
        invoice.notes = "A sample note.";
      });
      const bank = html.indexOf('data-section="bank"');
      expect(html.indexOf('data-section="terms"')).toBeGreaterThan(bank);
      expect(html.indexOf('data-section="notes"')).toBeGreaterThan(bank);
    });

    it("prints a blank caption as its default (blank labels use the default)", () => {
      const [buyer] = view((invoice) => {
        invoice.customLabels.billedTo = "";
      }).gridBands[0].blocks;
      expect(buyer.caption).toBe("Billed To:");
    });

    it("styles as the reference: Arial, black, a #d9d9d9 frame, #efefef headings, grey tax rows", () => {
      expect(css).toMatch(
        /--as-font: var\(--subtitle-font, Arial\), [^;]*[Hh]elvetica, var\(--as-symbol-fonts\)/
      );
      expect(css).toMatch(/--as-symbol-fonts: "Noto Sans"/);
      expect(css).toMatch(/--as-frame: #d9d9d9;/);
      expect(css).toMatch(/--as-head-tint: #efefef;/);
      expect(css).toMatch(/--as-tax-tint: #f3f3f3;/);
      expect(css).toMatch(/--as-font-size-base: 12px;/);
      expect(css).toMatch(/--as-font-size-xl: 23px;/);
      expect(css).toMatch(
        /\.as-doc \.as-sheet \{[^}]*box-decoration-break: clone;/
      );
    });
    it("captions the bank rows Account Details: Account Holder, Account Number, IFSC Code, SWIFT Code", () => {
      const { bank } = view((invoice) => {
        invoice.bankAccount = {
          name: "Sample Holder",
          accountNo: "000123",
          ifsc: "SMPL0000123",
          swiftCode: "SMPLINBB",
        };
      });
      expect(bank.title).toBe("Account Details");
      expect(bank.rows.map((row) => row.label).slice(0, 4)).toEqual([
        "Account Holder:",
        "Account Number:",
        "IFSC Code:",
        "SWIFT Code:",
      ]);
    });
    it('heads the serial column "PO Line #" always, whatever the document\'s own label', () => {
      expect(view().table.serialLabel).toBe("PO Line #");
      expect(
        view((invoice) => {
          invoice.customLabels.serialNumber = "S.No.";
        }).table.serialLabel
      ).toBe("PO Line #");
    });
    it("centres the item table's middle columns; first column left, last right; rules meet the edges", () => {
      expect(css).toMatch(
        /\.as-doc \.as-items > thead > tr > th,\s*\.as-doc \.as-items > tbody > tr > td,[^{]*\{\s*text-align: center;/
      );
      expect(css).toMatch(
        /\.as-doc \.as-items > thead > tr > th\.as-col-name,[^{]*\{\s*text-align: start;/
      );
      // No margin between the header's rule and the first band (column rules reach it).
      expect(css).toMatch(/\.as-doc \.as-head \{\s*margin: 0;/);
      // The print-only corners row draws no column-rule stubs below the table.
      expect(css).toMatch(
        /tfoot\.as-items-corners > tr > :is\(td, th\):last-child:not\(:first-child\) \{\s*border-inline-start-width: 0;/
      );
      expect(css).toMatch(
        /\.as-doc \.as-items > thead > tr > th:first-child,[^{]*\{\s*text-align: start;/
      );
      expect(css).toMatch(
        /\.as-doc \.as-items > thead > tr > th:last-child:not\(:first-child\),[^{]*\{\s*text-align: end;/
      );
    });

    it("wraps a long block caption inside its label column (user, 9 Dec: Final Destination)", () => {
      const rule =
        css.match(
          /\.as-doc \.as-grid-caption > \.as-grid-label \{([^}]*)\}/
        )?.[1] ?? "";
      expect(rule).toContain("overflow-wrap: break-word");
      expect(rule).not.toContain("nowrap");
    });

    it("puts the next section beside the signature when there are no bank details (user, 9 Dec)", () => {
      const sign = (invoice: Json) => {
        invoice.signature = "https://example.com/sign.png";
      };
      const withBank = view(sign);
      expect(withBank.leadTerms).toBeNull();
      const noBank = view((invoice) => {
        sign(invoice);
        delete invoice.bankAccount;
        invoice.paymentOptions = {};
      });
      const terms = noBank.terms as Json[];
      expect(noBank.leadTerms).toEqual(terms[0]);
      expect(noBank.restTerms).toEqual(terms.slice(1));
      const notesOnly = view((invoice) => {
        sign(invoice);
        delete invoice.bankAccount;
        invoice.paymentOptions = {};
        invoice.terms = [];
        invoice.notes = "Thank you";
      });
      expect(notesOnly.leadTerms).toBeNull();
      expect(notesOnly.leadNotes).toBe(true);
    });

    it("heads Account Details like every section, across the bank rows and the UPI block (user, 9 Dec)", () => {
      const rule =
        css.match(
          /\.as-doc \.as-pay-band \.as-bank > \.as-card-title \{([^}]*)\}/
        )?.[1] ?? "";
      expect(rule).toContain("flex: 0 0 100%");
      expect(rule).toContain("background: var(--as-head-tint)");
      expect(rule).toContain("font-weight: 700");
      const hbs = fs.readFileSync(
        path.join(TEMPLATE_DIR, "template.hbs"),
        "utf8"
      );
      expect(hbs).toMatch(
        /data-section="bank">\s*\{\{#if view\.bank\.title\}\}<h2/
      );
    });

    it("closes the bank | signature band with its own rule, so its column rule ends on a line (user, 9 Dec)", () => {
      const band = css.match(/\.as-doc \.as-pay-band \{([^}]*)\}/)?.[1] ?? "";
      expect(band).toContain(
        "border-bottom: var(--as-rw) solid var(--as-rule)"
      );
      const next =
        css.match(/\.as-doc \.as-pay-band \+ \.as-card \{([^}]*)\}/)?.[1] ?? "";
      expect(next).toContain("border-top: 0");
    });
  });
});

// ---- from aisensy-template.browser-page.dom.test.ts
describe("aisensy-template.browser-page.dom.test.ts", () => {
  const page = () => document.getElementById("as-browser-page")?.textContent;

  describe("AiSensy Template — a browser's print takes the side margins", () => {
    beforeEach(() => {
      document.head.innerHTML = "";
      document.body.className = "";
    });

    it("writes an @page margin from the document's setting", () => {
      document.body.innerHTML = `<div class="as-doc" data-as-side-margin="60"></div>`;
      applyBrowserPrintPage();
      // Wide (2): two 30 px steps of the paper, as Refrens' PDF service.
      expect(page()).toBe("@page { margin: 0 60px; }");
    });

    it("divides the margins by the print size zoom, which scales them", () => {
      document.body.innerHTML = `<div class="as-doc" data-as-side-margin="30"></div>`;
      const zoom = document.createElement("style");
      zoom.id = "ceres-template-zoom";
      zoom.textContent = "@media print { html { zoom: 1.25; } }";
      document.head.append(zoom);
      applyBrowserPrintPage();
      expect(page()).toBe("@page { margin: 0 24px; }");
    });

    it("leaves the PDF service's own margins alone", () => {
      document.body.className = "isDibella";
      document.body.innerHTML = `<div class="as-doc" data-as-side-margin="2"></div>`;
      applyBrowserPrintPage();
      expect(page()).toBeUndefined();
    });
  });
});

// ---- from aisensy-template.browser-print.dom.test.ts
describe("aisensy-template.browser-print.dom.test.ts", () => {
  describe("AiSensy Template — a browser's own print", () => {
    it("reads each media query as print would on the page", () => {
      expect(printMediaText("print", 718)).toBe("all");
      expect(printMediaText("screen", 718)).toBe("not all");
      expect(printMediaText("screen and (width <= 720px)", 718)).toBe(
        "not all"
      );
      expect(printMediaText("(width <= 640px)", 718)).toBe("not all");
      expect(printMediaText("(width <= 640px)", 479)).toBe("all");
      expect(
        printMediaText("(prefers-color-scheme: dark)", 718)
      ).toBeUndefined();
    });

    it("switches the print rules on for one measurement and back", () => {
      document.head.innerHTML =
        "<style>@media print { .probe { color: red; } } @media screen { .probe { color: blue; } }</style>";
      const sheet = document.styleSheets[0];
      const media = () =>
        Array.from(sheet.cssRules).map(
          (rule) => (rule as CSSMediaRule).media.mediaText
        );
      expect(withPrintRules(718, media)).toEqual(["all", "not all"]);
      expect(media()).toEqual(["print", "screen"]);
      expect(() =>
        withPrintRules(718, () => {
          throw new Error("measure failed");
        })
      ).toThrow("measure failed");
      expect(media()).toEqual(["print", "screen"]);
    });

    it("prepares before printing, leaving the screen layout as it was", () => {
      document.head.innerHTML = "";
      document.body.innerHTML = `<div class="as-doc" style="--as-print-width: 714px;"><div class="as-items-scroll"><table class="as-items is-cards"></table></div></div>`;
      prepareBrowserPrint();
      expect(document.querySelector<HTMLElement>(".as-doc")?.style.width).toBe(
        ""
      );
      expect(document.querySelector(".as-items")?.className).toBe(
        "as-items is-cards"
      );
    });

    // Refrens' PDF service makes its PDF in print media, and making it fires beforeprint.
    it("prepares nothing when print media is on already (the PDF service)", () => {
      document.body.innerHTML = `<div class="as-doc" style="--as-print-width: 714px;"></div>`;
      const original = window.matchMedia;
      window.matchMedia = ((query: string) => ({
        matches: /print/.test(query),
        media: query,
      })) as unknown as typeof window.matchMedia;
      const layout = jest.fn();
      try {
        prepareBrowserPrint(layout);
      } finally {
        window.matchMedia = original;
      }
      expect(layout).not.toHaveBeenCalled();
    });

    it("measures with a readable copy of a stylesheet from another origin", () => {
      // An earlier test in this file can leave the PDF service's body class behind.
      document.body.className = "";
      setAiSensyStylesheetText(
        '@import url("font.css"); .probe { color: red; }'
      );
      document.head.innerHTML =
        '<link rel="stylesheet" href="https://example.com/templates/aisensy-template/1.0.1/bundle.css">';
      const link = document.querySelector("link") as HTMLLinkElement;
      // A sheet whose rules cannot be read, as a cross-origin one.
      const foreign = {
        disabled: false,
        get cssRules(): CSSRuleList {
          throw new DOMException("cross-origin", "SecurityError");
        },
      };
      Object.defineProperty(link, "sheet", { value: foreign });
      const during = withReadableStylesheet(() => ({
        copy: document.querySelector("style[data-as-measure]")?.textContent,
        on: !(
          document.querySelector("style[data-as-measure]") as HTMLStyleElement
        ).sheet?.disabled,
        original: foreign.disabled,
      }));
      expect(during).toEqual({
        copy: '@import url("font.css"); .probe { color: red; }',
        on: true,
        original: true,
      });
      expect(foreign.disabled).toBe(false);
      expect(
        (document.querySelector("style[data-as-measure]") as HTMLStyleElement)
          .sheet?.disabled
      ).toBe(true);
    });

    // Lydia changes the print size live: the renderer rewrites its zoom style, no new render.
    it("follows a print zoom changed live", () => {
      document.head.innerHTML = "";
      document.body.innerHTML = `<div class="as-doc" style="--as-print-width: 714px; --as-browser-print-width: 714px; --as-print-base: 718.1102px; --as-browser-print-base: 718.1102px;"></div>`;
      const doc = document.querySelector<HTMLElement>(".as-doc") as HTMLElement;
      syncPrintWidths();
      expect(doc.style.getPropertyValue("--as-print-width")).toBe("714px");
      const zoom = document.createElement("style");
      zoom.id = "ceres-template-zoom";
      zoom.textContent = "@media print { html { zoom: 1.2; } }";
      document.head.append(zoom);
      syncPrintWidths();
      expect(doc.style.getPropertyValue("--as-print-width")).toBe("594px");
      expect(doc.style.getPropertyValue("--as-browser-print-width")).toBe(
        "594px"
      );
      // Back to 0.8, which the renderer draws by removing its style: zoom 1 widths.
      zoom.remove();
      syncPrintWidths();
      expect(doc.style.getPropertyValue("--as-print-width")).toBe("714px");
    });

    // Nothing shrinks to fit the paper (user, 2026-11-01): the browser's print lays the page out
    // at its width (over the 75 % print base) and the table keeps the print size.
    it("never scales the document or the table for a browser's print", () => {
      document.body.innerHTML = `<div class="as-doc" style="--as-print-width: 714px;"><div class="as-items-scroll"><table class="as-items"></table></div></div>`;
      const doc = document.querySelector(".as-doc") as HTMLElement;
      let widthWhilePreparing = "";
      prepareBrowserPrint(() => {
        widthWhilePreparing = doc.style.width;
      });
      // jsdom drops a calc() with a variable; Chrome lays the page out at 714 px / the 75 % base.
      expect(["", "calc(714px / var(--as-print-scale, 1))"]).toContain(
        widthWhilePreparing
      );
      expect(doc.getAttribute("style")).not.toMatch(/zoom|fit/);
      expect(doc.dataset.asPreparedZoom).toBeUndefined();
    });

    // The item photos' print cap is a share of the page's height: measured in the window's.
    it("measures with the page's vh and leaves none behind", () => {
      document.head.innerHTML = "";
      document.body.innerHTML = `<div class="as-doc" style="--as-print-width: 736px; --as-browser-print-height: 1268px;"></div>`;
      const doc = document.querySelector<HTMLElement>(".as-doc") as HTMLElement;
      let during = "";
      prepareBrowserPrint(() => {
        during = doc.style.getPropertyValue("--as-vh");
      });
      expect(during).toBe("12.68px");
      expect(doc.style.getPropertyValue("--as-vh")).toBe("");
    });
  });
});

// ---- from aisensy-template.screen-fit.dom.test.ts
describe("aisensy-template.screen-fit.dom.test.ts", () => {
  const media = (print: boolean) => {
    window.matchMedia = ((query: string) => ({
      matches: print && query === "print",
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
  };

  const mount = (extra = "") => {
    document.body.innerHTML = `<div class="as-doc"><div class="as-items-scroll"><table class="as-items${extra}"><tbody><tr><td>1</td></tr></tbody></table></div></div>`;
    return document.querySelector<HTMLElement>(".as-items") as HTMLElement;
  };

  // jsdom lays nothing out: the screen reads 0 px wide, a phone.
  describe("AiSensy Template — item table on a phone or tablet screen", () => {
    it("shows the items as cards on a phone", () => {
      media(false);
      const table = mount();
      fitItemsToScreen();
      expect(table.classList.contains("is-cards")).toBe(true);
    });

    // refrens.com's own invoice pages: cards under 576 px, then the headings in a row with each
    // name across the table (user request, 2026-10-24); from the A4 width the paper table.
    it.each([
      [575, "is-cards"],
      [576, "is-grid"],
      [793, "is-grid"],
      [794, ""],
    ])("at %i px the table reads as '%s'", (width, layout) => {
      media(false);
      Object.defineProperty(document.documentElement, "clientWidth", {
        configurable: true,
        value: width,
      });
      const table = mount(" is-cards");
      fitItemsToScreen();
      expect(table.classList.contains("is-cards")).toBe(layout === "is-cards");
      expect(table.classList.contains("is-grid")).toBe(layout === "is-grid");
      Object.defineProperty(document.documentElement, "clientWidth", {
        configurable: true,
        value: 0,
      });
    });

    it("keeps the table as it is in print", () => {
      media(true);
      const table = mount(" is-cards");
      fitItemsToScreen();
      expect(table.classList.contains("is-cards")).toBe(false);
      expect(table.classList.contains("is-grid")).toBe(false);
    });
  });

  // The summaries on a phone (user request, 2026-10-24): each row as heading | figure pairs.
  describe("AiSensy Template — summary tables on a phone screen", () => {
    const mountSummary = () => {
      document.body.innerHTML = `<div class="as-doc"><section class="as-card as-widget-table" data-section="hsn"><div class="ceres-table-section"><table class="ceres-table">
      <thead><tr><th>HSN</th><th>Taxable Value</th><th colspan="2">IGST</th><th>Total</th></tr><tr><th></th><th></th><th>Rate</th><th>Amount</th><th></th></tr></thead>
      <tbody><tr><td>9018</td><td>175000</td><td>5%</td><td>8750</td><td>8750</td></tr></tbody>
      <tfoot><tr><td><strong>Total</strong></td><td>175000</td><td></td><td>8750</td><td>8750</td></tr><tr><td colspan="99" class="ceres-table-words">Words</td></tr></tfoot>
    </table></div></section></div>`;
      return document.querySelector<HTMLElement>(
        ".as-widget-table"
      ) as HTMLElement;
    };

    it("labels each cell with its column's headings, both rows joined", () => {
      media(false);
      const section = mountSummary();
      fitItemsToScreen();
      expect(section.classList.contains("is-stacked")).toBe(true);
      const labels = Array.from(section.querySelectorAll("td")).map(
        (cell) => cell.dataset.label ?? ""
      );
      expect(labels).toEqual([
        "HSN",
        "Taxable Value",
        "IGST Rate",
        "IGST Amount",
        "Total",
        "",
        "Taxable Value",
        "IGST Rate",
        "IGST Amount",
        "Total",
        "",
      ]);
    });

    it("keeps the tables as they are on a wider screen and in print", () => {
      Object.defineProperty(document.documentElement, "clientWidth", {
        configurable: true,
        value: 576,
      });
      media(false);
      const section = mountSummary();
      fitItemsToScreen();
      expect(section.classList.contains("is-stacked")).toBe(false);
      Object.defineProperty(document.documentElement, "clientWidth", {
        configurable: true,
        value: 0,
      });
      media(true);
      fitItemsToScreen();
      expect(section.classList.contains("is-stacked")).toBe(false);
    });
  });

  describe("AiSensy Template — details strip rows", () => {
    it("closes the details strip's rows with empty ruled cells (user, 8 Dec: lines incomplete)", () => {
      const grid = document.createElement("div");
      grid.className = "as-details";
      const cell = (label: string, style = "") =>
        `<div class="as-detail"${
          style ? ` style="${style}"` : ""
        }><span class="as-detail-label">${label}</span><span class="as-detail-value">x</span></div>`;
      grid.innerHTML = [
        cell("Invoice No"),
        cell("Date"),
        cell("IRN", "display:none"),
        cell("PO No."),
        cell("Notes", "grid-column: 1 / -1"),
        cell("Place of Supply"),
      ].join("");
      document.body.appendChild(grid);
      const real = window.getComputedStyle;
      const spy = jest
        .spyOn(window, "getComputedStyle")
        .mockImplementation((element: Element) => {
          const style = real(element);
          if (element === grid) {
            return {
              ...style,
              gridTemplateColumns: "100px 100px 100px 100px 100px",
              columnGap: "0px",
            } as CSSStyleDeclaration;
          }
          return style;
        });
      // Notes is too long for one column: the measure gives it the whole row.
      const notes = grid.children[4] as HTMLElement;
      const value = notes.querySelector(".as-detail-value") as HTMLElement;
      Object.defineProperty(notes, "offsetParent", { get: () => grid });
      Object.defineProperty(value, "clientWidth", { get: () => 100 });
      Object.defineProperty(value, "scrollWidth", { get: () => 450 });
      try {
        fitDetails(document);
        fitDetails(document);
      } finally {
        spy.mockRestore();
      }
      expect(notes.style.getPropertyValue("grid-column")).toBe("1 / -1");
      const order = Array.from(grid.children).map((child) =>
        child.classList.contains("is-filler")
          ? "_"
          : child.querySelector(".as-detail-label")?.textContent
      );
      // Row 1: 3 details + 2 fillers; row 2: Notes (whole row); row 3: Place of Supply + 4 fillers.
      expect(order).toEqual([
        "Invoice No",
        "Date",
        "IRN",
        "PO No.",
        "_",
        "_",
        "Notes",
        "Place of Supply",
        "_",
        "_",
        "_",
        "_",
      ]);
      // Re-measuring never stacks fillers.
      expect(
        grid.querySelectorAll(".is-filler")[0].getAttribute("aria-hidden")
      ).toBe("true");
      grid.remove();
    });
  });
});

// ---- from aisensy-template.stretch.dom.test.ts
describe("aisensy-template.stretch.dom.test.ts", () => {
  const media = (print: boolean) => {
    window.matchMedia = ((query: string) => ({
      matches: print && query === "print",
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
  };

  const rect = (top: number, bottom: number, width = 1000) =>
    ({
      top,
      bottom,
      left: 0,
      right: width,
      width,
      height: bottom - top,
      x: 0,
      y: top,
    } as DOMRect);

  /*
   * jsdom lays nothing out: the document's boxes are given here. One item row ending at
   * `itemEnd`, the totals after it ending at `end` (the body's foot), 1000 px wide.
   */
  const mount = (classes = "", itemEnd = 500, end = 600) => {
    document.body.innerHTML = `<div class="as-doc${classes}"><table class="as-page-frame"><tbody><tr><td class="as-page-frame-cell"><div class="as-page-body"><div class="as-items-scroll"><table class="as-items"><tbody><tr class="as-item-row"><td>1</td></tr><tr class="as-filler"><td></td></tr></tbody></table></div><section class="as-totals-row">Totals</section></div></td></tr></tbody></table></div>`;
    const doc = document.querySelector<HTMLElement>(".as-doc") as HTMLElement;
    Object.defineProperty(doc, "offsetWidth", {
      configurable: true,
      value: 1000,
    });
    const set = (selector: string, box: DOMRect) => {
      const el = document.querySelector(selector) as HTMLElement;
      el.getBoundingClientRect = () => box;
    };
    set(".as-doc", rect(0, end));
    set(".as-page-body", rect(0, end));
    set(".as-items-scroll", rect(0, itemEnd));
    set(".as-items", rect(0, itemEnd));
    set(".as-item-row", rect(0, itemEnd));
    set(".as-totals-row", rect(itemEnd, end));
    const filler = doc.querySelector<HTMLElement>(".as-filler") as HTMLElement;
    return { doc, filler };
  };

  const fillerHeight = (filler: HTMLElement) =>
    filler.style.getPropertyValue("--as-filler-height");

  const LAYOUT = { head: 0, foot: 0, start: 0 };
  const room = (units: FlowUnit[], anchor: number, page: number) => {
    const length = flowFiller(units, anchor, { ...LAYOUT, page });
    return length ? length.c + length.k * page : undefined;
  };

  // The pages, simulated (user, 2026-11-01: the table runs to the foot of the page it ends on,
  // one page or more).
  describe("AiSensy Template — the stretch's pages", () => {
    it("fills what the table and the totals after it leave of a one-page document", () => {
      const units = [
        { top: 0, bottom: 400 },
        { top: 400, bottom: 600 },
      ];
      expect(room(units, 0, 1000)).toBe(400);
    });

    it("fills the page the table ends on when the document runs longer", () => {
      // Twelve 100 px items: the eleventh moves to page 2; the totals follow on page 2.
      const items = Array.from({ length: 12 }, (_, i) => ({
        top: i * 100,
        bottom: (i + 1) * 100,
      }));
      const units = [...items, { top: 1200, bottom: 1300 }];
      // Page 2 holds items 11 and 12 (200 px) and the totals (100 px): 700 px left.
      expect(room(units, 11, 1000)).toBe(700);
    });

    it("runs the table down its page, short of the foot, when the totals move to the next page", () => {
      const units = [
        { top: 0, bottom: 900 },
        { top: 900, bottom: 1150 },
      ];
      // The totals go to page 2: 100 px left under the table, 24 kept back from the page's
      // foot (an empty table never moves to a page of its own).
      expect(room(units, 0, 1000)).toBe(76);
    });

    // The party, shipping and transport cards break between their lines in print.
    it("places a row of cards cut between its lines", () => {
      const card = (bottom: number) => ({
        top: 0,
        bottom,
        head: 50,
        close: 17,
        breaks: [
          { fit: 200, resume: 204 },
          { fit: 400, resume: 404 },
          { fit: 600, resume: 604 },
        ],
      });
      // Page end 500: each card breaks after its line ending at 400; the taller card's rest
      // (from 604 to 820, its title and top edge again) sets the row's height on page 2.
      expect(cutCards([card(700), card(820)], 500)).toEqual({
        rest: 50 + 820 - 404,
      });
      // No line fits above the bottom edge: the row moves on whole.
      expect(cutCards([card(700)], 150)).toBeUndefined();
    });

    it("does not stretch where a page break cuts a row before the table ends", () => {
      const units: FlowUnit[] = [
        { top: 0, bottom: 1500, fluid: true, line: 20 },
        { top: 1500, bottom: 1600 },
      ];
      expect(flowFiller(units, 0, { ...LAYOUT, page: 1000 })).toBeUndefined();
    });

    it("writes one print rule per range of page heights, in 100vh", () => {
      const css = stretchPrintRules(
        [
          { top: 0, bottom: 400 },
          { top: 400, bottom: 600 },
        ],
        0,
        LAYOUT,
        1,
        16
      );
      expect(css).toMatch(
        /@media print and \(min-height: \d+px\) and \(max-height: [\d.]+px\) \{ \.as-doc\.is-stretch \.as-items \.as-filler \{ --as-filler-height: max\(0px, calc\(1 \* 100vh \/ 1 - 616px\)\); \} \}/
      );
    });
  });

  // The preview always stretches, whatever the toggles (user, 2026-10-31; 2026-11-01: on the
  // sheet the table ends on, one sheet or more).
  describe("AiSensy Template — the preview's A4 sheet", () => {
    afterEach(() => {
      Object.defineProperty(document.documentElement, "clientWidth", {
        configurable: true,
        value: 0,
      });
    });

    it("gives a short document's spare height to the filler, toggles off", () => {
      media(false);
      const { doc, filler } = mount();
      stretchItemTable();
      // 1000 px wide: an A4 sheet is 1414 px tall; the document is 600.
      expect(fillerHeight(filler)).toBe("814px");
      expect(doc.classList.contains("is-filled")).toBe(true);
    });

    it("measures the same again with the filler in place (no loop)", () => {
      media(false);
      const { filler } = mount(" is-stretch");
      stretchItemTable();
      stretchItemTable();
      expect(fillerHeight(filler)).toBe("814px");
    });

    it("adds no space when the totals move to the next sheet, as in print", () => {
      media(false);
      // The item ends at 1300 px on sheet 1 (1414 px tall); the totals (400 px) move to sheet 2.
      const { doc, filler } = mount("", 1300, 1700);
      stretchItemTable();
      expect(fillerHeight(filler)).toBe("0px");
      expect(doc.classList.contains("is-filled")).toBe(false);
    });

    // User (2026-11-02): the summary rows never stretch; the space goes under the last item.
    it("puts the space above a closing Sub total row", () => {
      media(false);
      mount();
      const filler = document.querySelector(".as-filler") as HTMLElement;
      filler.insertAdjacentHTML(
        "beforebegin",
        '<tr class="as-item-row as-group-total-row"><td>Sub total</td></tr>'
      );
      stretchItemTable();
      const rows = Array.from(document.querySelectorAll(".as-items tr"));
      expect(rows.map((row) => row.className)).toEqual([
        "as-item-row",
        "as-filler",
        "as-item-row as-group-total-row",
      ]);
    });

    it("leaves a Pageless document as it is", () => {
      media(false);
      const { doc, filler } = mount(" is-pageless");
      stretchItemTable();
      expect(fillerHeight(filler)).toBe("");
      expect(doc.classList.contains("is-filled")).toBe(false);
    });

    it("leaves the cards and grid layouts as they are", () => {
      media(false);
      Object.defineProperty(document.documentElement, "clientWidth", {
        configurable: true,
        value: 700,
      });
      const { doc, filler } = mount();
      fitItemsToScreen();
      expect(document.querySelector(".as-items.is-grid")).not.toBeNull();
      expect(fillerHeight(filler)).toBe("");
      expect(doc.classList.contains("is-filled")).toBe(false);
    });

    // In print the business's toggle decides; the preview's filler goes.
    it("drops the preview's filler in print without the business toggle", () => {
      media(false);
      const { doc, filler } = mount();
      stretchItemTable();
      media(true);
      stretchItemTable();
      expect(fillerHeight(filler)).toBe("");
      expect(doc.classList.contains("is-filled")).toBe(false);
      // Print ends: the preview fills its sheet again.
      media(false);
      stretchItemTable();
      expect(fillerHeight(filler)).toBe("814px");
    });

    it("stretches in print with the business toggle, by page-height rules", () => {
      media(true);
      const { doc, filler } = mount(" is-stretch");
      stretchItemTable();
      expect(doc.classList.contains("is-filled")).toBe(true);
      expect(fillerHeight(filler)).toBe("");
      expect(document.getElementById("as-stretch-pages")?.textContent).toMatch(
        /--as-filler-height: max\(0px, calc\(1 \* 100vh/
      );
    });
  });
});

// ---- from aisensy-template.summary-even.dom.test.ts
describe("aisensy-template.summary-even.dom.test.ts", () => {
  describe("AiSensy Template — HSN / Tax Summary even columns", () => {
    it("sets the words row's colspan to the real column count and marks the table even", () => {
      document.body.innerHTML = `
      <section class="as-widget-table" data-section="hsn"><table class="ceres-table">
        <thead><tr><th>HSN</th><th>Taxable</th><th colspan="2">IGST</th><th>Total</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td></tr>
          <tr><td class="ceres-table-words" colspan="99">words</td></tr>
        </tbody>
      </table></section>
      <section class="as-widget-table" data-section="payments"><table class="ceres-table">
        <tbody><tr><td colspan="99">untouched</td></tr></tbody>
      </table></section>`;
      evenSummaryColumns();
      const [hsn, payments] = Array.from(document.querySelectorAll("table"));
      expect(hsn.classList.contains("is-even")).toBe(true);
      expect(
        (hsn.querySelector(".ceres-table-words") as HTMLTableCellElement)
          .colSpan
      ).toBe(5);
      expect(payments.classList.contains("is-even")).toBe(false);
      expect(
        (payments.querySelector("td") as HTMLTableCellElement).colSpan
      ).toBe(99);
    });
  });
});

// ---- from aisensy-template.totals-joint.dom.test.ts
describe("aisensy-template.totals-joint.dom.test.ts", () => {
  const printing = () => {
    window.matchMedia = ((query: string) => ({
      matches: /print/.test(query),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
  };

  const rect = (left: number, right: number, top = 0, bottom = 20) =>
    ({
      left,
      right,
      top,
      bottom,
      width: right - left,
      height: bottom - top,
      x: left,
      y: top,
    } as DOMRect);

  // The item table's last row, its cells at these left/right edges, in a box 0–714 px wide.
  const mount = (edges: Array<[number, number]>) => {
    const cells = edges.map(() => "<td>x</td>").join("");
    document.body.innerHTML = `<div class="as-items-scroll"><table class="as-items"><tbody><tr>${cells}</tr></tbody><tbody class="as-items-total"><tr>${cells}</tr></tbody></table></div>`;
    const box = document.querySelector(".as-items-scroll") as HTMLElement;
    box.getBoundingClientRect = () => rect(0, 714);
    const row = document.querySelector(
      ".as-items tbody tr"
    ) as HTMLTableRowElement;
    Array.from(row.cells).forEach((cell, i) => {
      const [left, right] = edges[i];
      // eslint-disable-next-line no-param-reassign
      cell.getBoundingClientRect = () => rect(left, right);
      // eslint-disable-next-line no-param-reassign
      cell.getClientRects = () => [rect(left, right)] as unknown as DOMRectList;
    });
    return row;
  };

  describe("AiSensy Template — the totals' joint on a cut-off table", () => {
    it("marks both square corners when the table fits its box", () => {
      printing();
      mount([
        [0, 300],
        [300, 714],
      ]);
      const table = document.querySelector(".as-items") as HTMLElement;
      table.getBoundingClientRect = () => rect(0, 714);
      splitTotals();
      const split = document.querySelector(
        "table[data-as-totals-split]"
      ) as HTMLElement;
      expect(split.classList.contains("is-joint-left")).toBe(true);
      expect(split.classList.contains("is-joint-right")).toBe(true);
    });

    // User (2026-11-01): a wide table is cut off at the page edge, never shrunk. Chrome 122 let
    // the corner mark past that edge escape the cut and shrank the whole PDF page to show it.
    it("leaves out the corner that falls past the page edge", () => {
      printing();
      mount([
        [0, 500],
        [500, 954],
      ]);
      const table = document.querySelector(".as-items") as HTMLElement;
      table.getBoundingClientRect = () => rect(0, 954);
      splitTotals();
      const split = document.querySelector(
        "table[data-as-totals-split]"
      ) as HTMLElement;
      expect(split.classList.contains("is-joint-left")).toBe(true);
      expect(split.classList.contains("is-joint-right")).toBe(false);
    });
  });
});

// ---- from aisensy-template.totals-split.dom.test.ts
describe("aisensy-template.totals-split.dom.test.ts", () => {
  const printing = (matches: boolean) => {
    window.matchMedia = ((query: string) => ({
      matches,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
  };

  const mount = () => {
    document.body.innerHTML = `<div class="as-items-scroll"><table class="as-items"><thead><tr><th>Sr.</th><th>Item</th></tr></thead><tbody><tr><td>1</td><td>A</td></tr></tbody><tbody class="as-items-total"><tr><td>T</td><td>1</td></tr></tbody></table></div>`;
    return document.querySelector<HTMLTableElement>(
      ".as-items"
    ) as HTMLTableElement;
  };

  describe("AiSensy Template — totals in print", () => {
    it("moves the totals into a table of their own, without the item headings", () => {
      printing(true);
      const table = mount();
      splitTotals();
      const split = table.nextElementSibling as HTMLTableElement;
      expect(split.hasAttribute("data-as-totals-split")).toBe(true);
      expect(split.querySelector("thead")).toBeNull();
      expect(split.querySelectorAll(".as-items-total")).toHaveLength(1);
      expect(table.querySelectorAll(".as-items-total")).toHaveLength(0);
      expect(split.querySelectorAll("col")).toHaveLength(2);
    });

    it("leaves the table whole outside print, and joins it back in order", () => {
      printing(false);
      const table = mount();
      const before = table.innerHTML;
      splitTotals();
      expect(table.nextElementSibling).toBeNull();
      printing(true);
      splitTotals();
      joinTotals();
      expect(table.nextElementSibling).toBeNull();
      expect(table.innerHTML).toBe(before);
    });
  });
});

// ---- from aisensy-template.zoom-measure.dom.test.ts
describe("aisensy-template.zoom-measure.dom.test.ts", () => {
  /*
   * Refrens' PDF service runs Chrome 122, which reports anything inside a CSS-zoomed element
   * divided by that zoom; Chrome 128+ reports what is drawn (Element.currentCSSZoom exists there).
   */
  describe("AiSensy Template — measuring inside the zoomed print table", () => {
    const mount = () => {
      document.body.innerHTML = `<table class="as-items" style="zoom: 0.5"><tbody><tr><td id="cell">1</td></tr></tbody></table>`;
      const cell = document.getElementById("cell") as HTMLElement;
      cell.getBoundingClientRect = () =>
        ({
          x: 400,
          y: 100,
          width: 200,
          height: 40,
          left: 400,
          right: 600,
          top: 100,
          bottom: 140,
        } as DOMRect);
      const real = window.getComputedStyle;
      jest
        .spyOn(window, "getComputedStyle")
        .mockImplementation((element: Element) => {
          const style = real(element);
          // jsdom drops the zoom property; it is read from the style attribute.
          const zoom =
            /zoom:\s*([\d.]+)/.exec(element.getAttribute("style") || "")?.[1] ||
            "1";
          return { ...style, zoom } as CSSStyleDeclaration;
        });
      return cell;
    };

    afterEach(() => {
      jest.restoreAllMocks();
      delete (Element.prototype as unknown as Record<string, unknown>)
        .currentCSSZoom;
    });

    it("scales Chrome 122's figures by the zoom, to what is drawn", () => {
      const rect = drawnRect(mount());
      expect([rect.x, rect.y, rect.width, rect.height]).toEqual([
        200, 50, 100, 20,
      ]);
    });

    it("leaves a Chrome 128+ rect as it is", () => {
      Object.defineProperty(Element.prototype, "currentCSSZoom", {
        configurable: true,
        get: () => 1,
      });
      const rect = drawnRect(mount());
      expect([rect.x, rect.width]).toEqual([400, 200]);
    });
  });
});
