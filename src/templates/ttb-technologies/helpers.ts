/*
 * View model for the TtbTechnologies Template (Figma Document-Templates, node 1801:8109).
 *
 * Built on the Modern Manufacturing view model: same contract coverage, settings and print
 * behaviour (via the Apex Engineering template), laid out as the TtbTechnologies design. The template keeps `normalizeInvoiceTemplateState`
 * as its data mapper and asks for this model once, through `{{#with (tbView @root) as |view|}}`. Every value here comes from the
 * payload: labels resolve through `customLabels` (or the column's own label) and the English
 * words are only fallbacks for a key the business has never set. Nothing from the reference
 * design is written into the markup.
 *
 * Money in the tables prints as a grouped figure without a symbol — the totals block (shared
 * Subtotal widget) carries the currency. Dates stay raw here and are formatted in the
 * template by the shared date-time widget, so the owner offset rule lives in one place.
 */

import type { FlattenedInvoicePayload } from "../../main/invoicePayloadContract";
import amountInWords from "../../widgets/shared/amountInWords";
import formatCurrency from "../../widgets/shared/formatCurrency";
import {
  asArray,
  asRecord,
  asText,
  isRecord,
  pickFirst,
  toAmount,
} from "../../widgets/shared/payloadValues";
import type { UnknownRecord } from "../../widgets/shared/payloadValues";
import { toImageSrc } from "../../widgets/image/utils";
import { computeSubtotalRows } from "../../widgets/subtotal/utils";
import { computePaymentColumns } from "../../widgets/payment-table/utils";
import type { SubtotalRow } from "../../widgets/subtotal/utils";
import type { ImageInput } from "../../widgets/image/utils";

// Country / place of supply, kept in the template: this repo's shared normalizer does not
// export them.
const SUPPLY_GST_STATE_NAMES: Record<string, string> = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
  "97": "Other Territory",
  "99": "Centre Jurisdiction",
};

const supplyRecord = (value: unknown): UnknownRecord => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return value as UnknownRecord;
};

const supplyPickFirst = (...values: unknown[]): unknown =>
  values.find((value) => {
    if (value === null || value === undefined) {
      return false;
    }

    return !(typeof value === "string" && value.trim().length === 0);
  });

const supplyText = (value: unknown, fallback = ""): string => {
  if (typeof value === "string") {
    return value.trim();
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return fallback;
};

const supplyGstCode = (value: unknown): string => {
  const match = supplyText(value).match(/^0?(\d{1,2})(?:\D|$)/);
  return match ? match[1].padStart(2, "0") : "";
};

const supplyStateName = (value: unknown): string => {
  const normalized = supplyText(value);
  if (!normalized || /^\d{1,2}$/.test(normalized)) return "";

  const prefixedName = normalized.match(/^0?\d{1,2}\s*[-:]\s*(.+)$/);
  return supplyText(prefixedName?.[1], normalized);
};

const normalizeCountryOfSupply = (source: object): string => {
  const invoice = source as UnknownRecord;
  return supplyText(
    supplyPickFirst(
      invoice.countryOfSupply,
      supplyRecord(invoice.billedTo).country
    )
  );
};

const normalizePlaceOfSupply = (source: object): string => {
  const invoice = source as UnknownRecord;
  const billedTo = supplyRecord(invoice.billedTo);
  const placeOfSupply = supplyText(
    supplyPickFirst(
      invoice.placeOfSupply,
      invoice.pos,
      billedTo.gstState,
      billedTo.state,
      billedTo.stateCode
    )
  );

  const supplyCountry = normalizeCountryOfSupply(invoice).toUpperCase();
  const hasGstCode = /^0?\d{1,2}(?:\D|$)/.test(placeOfSupply);
  if (supplyCountry && supplyCountry !== "IN" && hasGstCode) {
    const destinationPlace = [billedTo.state, billedTo.city, supplyCountry]
      .map((value) => supplyText(value))
      .find((value) => value && !/^0?\d{1,2}(?:\D|$)/.test(value));

    return destinationPlace || placeOfSupply;
  }

  if (!/^\d{1,2}$/.test(placeOfSupply)) return placeOfSupply;

  const code = supplyGstCode(placeOfSupply);
  const billedToCode = supplyGstCode(
    supplyPickFirst(billedTo.stateCode, billedTo.gstState)
  );
  const billedToState =
    supplyStateName(billedTo.state) || supplyStateName(billedTo.gstState);

  if (billedToCode === code && billedToState) return billedToState;
  return SUPPLY_GST_STATE_NAMES[code] || placeOfSupply;
};

/*
 * What the document shows, from the shared normalizer. This repo's one does not send the
 * in-table Total row (on unless switched off) or where the unit prints (a column of its own
 * unless merged into the quantity or the name), so those are settled here.
 */
const displaySettings = (state: UnknownRecord): UnknownRecord => {
  const invoice = asRecord(state.invoice);
  const advance = asRecord(invoice.advanceOptions);
  const unitMode = (
    asText(advance.unitColumn) || "SEPARATE_COLUMN"
  ).toUpperCase();
  return {
    showTotalsRow: invoice.showTotalsRow ?? true,
    showUnitAsColumn: unitMode === "SEPARATE_COLUMN",
    showUnitInQuantity: unitMode === "MERGE_QUANTITY",
    ...asRecord(asRecord(state.mapped).visibility),
    // Asked for is enough: the summary works its rows out from the items when the document
    // carries none of its own.
    showTaxTable: ["TABLE", "BOTH"].includes(asText(advance.taxSummaryView)),
  };
};

interface FormatContext {
  locale: string;
  digits: number;
  currency: string;
  symbol: string;
}

export interface LabelValue {
  key: string;
  label: string;
  value: string;
  isDate?: boolean;
  isUtcDate?: boolean;
  isHidden?: boolean;
  isNum?: boolean;
  attr?: string;
}

type ColumnKind =
  | "name"
  | "code"
  | "qty"
  | "money"
  | "percent"
  | "discount"
  | "number"
  | "text";

export interface ItemColumn {
  key: string;
  label: string;
  kind: ColumnKind;
  className: string;
  summable: boolean;
}

const NUMERIC_KINDS: ColumnKind[] = [
  "qty",
  "money",
  "percent",
  "discount",
  "number",
];

const MONEY_KEYS = ["rate", "amount", "igst", "cgst", "sgst", "utgst", "total"];
const CODE_KEYS = ["hsn", "classification", "sku", "batch", "unit"];

/* ------------------------------------------------------------------ values */

const text = (value: unknown): string => {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return asText(value).trim();
};

const firstText = (...values: unknown[]): string =>
  values.map(text).find(Boolean) || "";

const hasValue = (value: unknown): boolean =>
  value !== undefined && value !== null && text(value) !== "";

/* Opt-out convention: only an explicit false (or "false") hides. */
const isOff = (value: unknown): boolean =>
  value === false || text(value).toLowerCase() === "false";

const formatNumber = (
  value: number,
  locale: string,
  min: number,
  max: number
): string => {
  try {
    return new Intl.NumberFormat(locale, {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
    }).format(value);
  } catch {
    // Only as many digits as the value has, as the formatter would give.
    return String(Number(value.toFixed(max)));
  }
};

/*
 * Money everywhere (table, Total row, HSN summary, currency fields) goes through the shared
 * formatCurrency, as the totals widget does: the document's currency symbol (or its custom
 * one), its locale's grouping, its decimal places (subUnitLength, else 2), negatives in
 * brackets.
 */
export const formatMoney = (value: unknown, ctx: FormatContext): string =>
  hasValue(value)
    ? formatCurrency(
        toAmount(value),
        ctx.currency,
        ctx.locale,
        ctx.digits,
        ctx.symbol || undefined
      )
    : "";

/*
 * A unit price (or flat discount) as entered: the currency symbol and only the decimals the
 * figure has, up to the document's places ("₹15,000", "₹180.5"), as refrens.com prints it.
 */
export const formatRate = (value: unknown, ctx: FormatContext): string => {
  if (!hasValue(value)) return "";
  const amount = toAmount(value);
  try {
    const shown = new Intl.NumberFormat(ctx.locale, {
      style: "currency",
      currency: ctx.currency,
      minimumFractionDigits: 0,
      // Every decimal entered ("₹176.9231"), as refrens.com prints a rate.
      maximumFractionDigits: Math.max(ctx.digits, 6),
    }).format(Math.abs(amount));
    // The shared formatCurrency's own marks win over the browser's (SAR prints "⃁ 100", the
    // Saudi Riyal sign, as refrens.com does, where Intl gives "SAR 100").
    const widgetMark = ctx.symbol
      ? ""
      : String(formatCurrency(1, ctx.currency, ctx.locale, 0)).replace(
          /[\d.,\s()-]/g,
          ""
        );
    const intlMark = shown.replace(/[\d.,\s-]/g, "");
    let symbol = shown;
    if (ctx.symbol) symbol = shown.replace(/[^\d.,\s-]+/, ctx.symbol);
    else if (widgetMark && widgetMark !== intlMark)
      symbol = `${widgetMark} ${shown.replace(/[^\d.,]+/g, "")}`;
    return amount < 0 ? `(${symbol})` : symbol;
  } catch {
    return formatMoney(value, ctx);
  }
};

/*
 * A money figure without the currency symbol, for the item table: the document's grouping
 * and decimal places, negatives in brackets as formatCurrency prints them.
 */
export const formatFigure = (value: unknown, ctx: FormatContext): string => {
  if (!hasValue(value)) return "";
  const amount = toAmount(value);
  const figure = formatNumber(
    Math.abs(amount),
    ctx.locale,
    ctx.digits,
    ctx.digits
  );
  return amount < 0 ? `(${figure})` : figure;
};

/* The document's decimal places (subUnitLength), else 2 — Refrens' default. */
export const moneyDigits = (invoice: UnknownRecord): number => {
  const digits = invoice.subUnitLength;
  return typeof digits === "number" && Number.isInteger(digits) && digits >= 0
    ? digits
    : 2;
};

export const formatContext = (invoice: UnknownRecord): FormatContext => ({
  locale: firstText(invoice.locale, asRecord(invoice.owner).locale, "en-IN"),
  digits: moneyDigits(invoice),
  currency: firstText(invoice.currency, "INR"),
  symbol: text(invoice.customCurrencySymbol),
});

/*
 * The template's data mapper: the shared normalizer, then the document's decimal places made
 * explicit, so the shared widgets that format money from the document itself (totals, tax
 * summary, payment record) print every figure with the same decimals as the table — a whole
 * amount as "625,975.00", not "625,975".
 */
/*
 * A custom currency symbol made only of invisible characters (a business's way to print figures
 * with no symbol, e.g. U+3164 HANGUL FILLER) shows as a crossed box in the PDF: the PDF
 * service's fonts have no glyph for it. It becomes WORD JOINER (U+2060), which browsers never
 * draw, and removeHiddenSymbol takes it and the space after it out of the page once drawn
 * (ported from BPS Technologies, user 2026-11-19).
 */
export const HIDDEN_SYMBOL = "\u2060";
const INVISIBLE =
  /[\s\p{Cf}\p{Zs}\p{Mn}\u115F\u1160\u3164\uFFA0\u2800\u180E\u2028\u2029]/gu;

export const isInvisibleSymbol = (value: unknown): boolean =>
  typeof value === "string" &&
  value.length > 0 &&
  value.replace(INVISIBLE, "") === "";

export const withMoneyDefaults = <T>(state: T): T => {
  const invoice = asRecord(asRecord(state).invoice);
  if (
    asRecord(state).invoice &&
    invoice.subUnitLength !== moneyDigits(invoice)
  ) {
    invoice.subUnitLength = moneyDigits(invoice);
  }
  if (isInvisibleSymbol(invoice.customCurrencySymbol)) {
    invoice.customCurrencySymbol = HIDDEN_SYMBOL;
  }
  return state;
};

/* The hidden symbol and the space the formatter puts after it, out of every text in the page. */
export const removeHiddenSymbol = (root: ParentNode = document): void => {
  if (typeof document === "undefined") return;
  root.querySelectorAll<HTMLElement>(".tb-doc").forEach((doc) => {
    const walker = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const value = node.nodeValue || "";
      if (value.includes(HIDDEN_SYMBOL)) {
        node.nodeValue = value.replace(/\u2060[\s\u00a0]?/g, "");
      }
    }
  });
};

export const formatQuantity = (value: unknown, ctx: FormatContext): string =>
  hasValue(value) ? formatNumber(toAmount(value), ctx.locale, 0, 3) : "";

const formatPercent = (value: unknown, ctx: FormatContext): string =>
  hasValue(value) ? `${formatQuantity(value, ctx)}%` : "";

/* One unbroken code, or figures with separators ("34745215203 / 464622524"). */
const isFigureLike = (value: string): boolean =>
  !/\s/.test(value) || /^[\d\s/,.:+()-]+$/.test(value);

/* ------------------------------------------------------------------ dates */

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/* "+05:30" / "-0400" / minutes → minutes. The platform's default offset is IST. */
const offsetMinutes = (offset: unknown): number => {
  if (typeof offset === "number" && Number.isFinite(offset)) return offset;
  const match = (text(offset) || "+05:30").match(
    /^([+-]?)(\d{1,2}):?(\d{2})?$/
  );
  if (!match) return 330;
  const minutes = Number(match[2]) * 60 + Number(match[3] || 0);
  return match[1] === "-" ? -minutes : minutes;
};

/*
 * Document dates print as refrens.com prints them, "Jul 09, 2050" (the design's "December 1,
 * 2021" pattern, the day in two digits). An instant (ISO with Z / an offset, or epoch ms) is shifted into the
 * business's offset first; a zone-less value ("2026-09-21", or the IST-encoded IRN
 * "2026-09-21 11:20:00") is already local, so its own date parts print as they are. Anything
 * unparseable prints as given rather than as a wrong date.
 */
export const formatDocumentDate = (
  value: unknown,
  offset?: unknown
): string => {
  const raw = typeof value === "number" ? "" : text(value);
  if (!raw && typeof value !== "number") return "";
  const parts = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (parts && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
    return `${MONTHS[Number(parts[2]) - 1]} ${parts[3]}, ${parts[1]}`;
  }
  const time = typeof value === "number" ? value : Date.parse(raw);
  if (!Number.isFinite(time)) return raw;
  const shifted = new Date(time + offsetMinutes(offset) * 60000);
  return `${MONTHS[shifted.getUTCMonth()]} ${String(
    shifted.getUTCDate()
  ).padStart(2, "0")}, ${shifted.getUTCFullYear()}`;
};

/* ------------------------------------------------------------------ labels */

/* A row label: the business override when set, otherwise the fallback word. */
const labelOr = (labels: UnknownRecord, key: string, fallback: string) =>
  firstText(labels[key], fallback);

/*
 * A section heading: an empty override deliberately hides it (the platform's guarded
 * heading), so only a key that was never set falls back.
 */
const heading = (labels: UnknownRecord, key: string, fallback: string) =>
  typeof labels[key] === "string" ? text(labels[key]) : fallback;

/* ------------------------------------------------------------------ settings */

/*
 * The document's template settings (`invoice.template`): the business's theme colour (the
 * item table's header fill, black in the design) and one layout choice: transport details
 * in the details list or a box of their own. Notes always take a row of their own.
 * Every other toggle is the document's own data (a section shows when it has content and the
 * business has not switched it off).
 */
// The TtbTechnologies design's blue (user's mock, 2026-11-05: band, table outline and rules, grand
// total) where the document sets no theme colour.
/* Refrens' margin step: 30 px of the paper at either side per xMargins step. */
const MARGIN_STEP_PX = 30;

const DEFAULT_THEME = "#4d73be";

const hexColor = (value: unknown): string => {
  const raw = text(value).toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(raw)) return raw;
  return /^#[0-9a-f]{3}$/.test(raw)
    ? `#${Array.from(raw.slice(1), (digit) => digit + digit).join("")}`
    : "";
};

/* The light tint of a theme colour used for the dividers between table header cells. */
export const themeTint = (hex: string): string => {
  const [r, g, b] = [1, 3, 5].map(
    (start) => parseInt(hex.slice(start, start + 2), 16) / 255
  );
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const chroma = max - min;
  const saturation =
    chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;
  if (chroma !== 0 && max === r) hue = ((g - b) / chroma + 6) % 6;
  else if (chroma !== 0 && max === g) hue = (b - r) / chroma + 2;
  else if (chroma !== 0) hue = (r - g) / chroma + 4;
  // Same hue and saturation at 87% lightness.
  const tintChroma = (1 - Math.abs(2 * 0.87 - 1)) * saturation;
  const x = tintChroma * (1 - Math.abs((hue % 2) - 1));
  const m = 0.87 - tintChroma / 2;
  const sector = Math.floor(hue);
  const [tr, tg, tb] = [
    [tintChroma, x, 0],
    [x, tintChroma, 0],
    [0, tintChroma, x],
    [0, x, tintChroma],
    [x, 0, tintChroma],
    [tintChroma, 0, x],
  ][sector % 6];
  return `#${[tr, tg, tb]
    .map((channel) =>
      Math.round((channel + m) * 255)
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`;
};

/*
 * Text on the theme fill: white, or the ink colour on a light theme (relative luminance over
 * 0.5), so a yellow or pastel header stays readable.
 */
export const onThemeColor = (hex: string): string => {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5 ? "#22272f" : "#ffffff";
};

export const mapSettings = (state: UnknownRecord) => {
  const invoice = asRecord(state.invoice);
  const template = asRecord(invoice.template);
  const theme = hexColor(template.primaryColor);
  return {
    // The default black lives in the stylesheet; any other theme colour is set inline with
    // its own tint.
    theme:
      theme && theme !== DEFAULT_THEME
        ? {
            accent: theme,
            tint: themeTint(theme),
            onAccent: onThemeColor(theme),
            // A light theme colour reads as ink on the white paper (headings, table rules).
            accentText: onThemeColor(theme) === "#ffffff" ? "" : "#22272f",
          }
        : null,
    transportInGrid:
      text(template.transportPosition).toLowerCase() !== "section",
  };
};

/* ------------------------------------------------------------------ script */

/*
 * Change Script (Language/Script and "Enable right-to-left script"): read under every name the
 * other templates accept, on invoice.template first, then the invoice. Latin, Latin ext,
 * Cyrillic, Greek and Vietnamese are in Inter already; any other script brings its Noto Sans
 * face from Google Fonts, used for the glyphs Inter lacks.
 */
const SCRIPT_FONTS: Record<string, string> = {
  arabic: "Noto Sans Arabic",
  urdu: "Noto Sans Arabic",
  persian: "Noto Sans Arabic",
  hebrew: "Noto Sans Hebrew",
  devanagari: "Noto Sans Devanagari",
  hindi: "Noto Sans Devanagari",
  marathi: "Noto Sans Devanagari",
  nepali: "Noto Sans Devanagari",
  bengali: "Noto Sans Bengali",
  bangla: "Noto Sans Bengali",
  gujarati: "Noto Sans Gujarati",
  gurmukhi: "Noto Sans Gurmukhi",
  punjabi: "Noto Sans Gurmukhi",
  tamil: "Noto Sans Tamil",
  telugu: "Noto Sans Telugu",
  kannada: "Noto Sans Kannada",
  malayalam: "Noto Sans Malayalam",
  oriya: "Noto Sans Oriya",
  odia: "Noto Sans Oriya",
  sinhala: "Noto Sans Sinhala",
  thai: "Noto Sans Thai",
  khmer: "Noto Sans Khmer",
  lao: "Noto Sans Lao",
  myanmar: "Noto Sans Myanmar",
  georgian: "Noto Sans Georgian",
  armenian: "Noto Sans Armenian",
  ethiopic: "Noto Sans Ethiopic",
  amharic: "Noto Sans Ethiopic",
  japanese: "Noto Sans JP",
  korean: "Noto Sans KR",
  chinese: "Noto Sans SC",
  chinesesimplified: "Noto Sans SC",
  simplifiedchinese: "Noto Sans SC",
  chinesetraditional: "Noto Sans TC",
  traditionalchinese: "Noto Sans TC",
};

/* Scripts read right to left on their own, even without the RTL switch. */
const RTL_SCRIPTS = ["arabic", "urdu", "persian", "hebrew"];

const scriptKey = (value: string): string =>
  value.toLowerCase().replace(/[^a-z]/g, "");

const optionalFlag = (value: unknown): boolean | undefined => {
  if (typeof value === "boolean") return value;
  const raw = text(value).toLowerCase();
  if (["true", "1", "yes", "on"].includes(raw)) return true;
  if (["false", "0", "no", "off"].includes(raw)) return false;
  return undefined;
};

/*
 * Text in a script Inter lacks prints as empty boxes in the PDF service, whose machine has no
 * fallback fonts (Khmer party names on a real delivery challan, inventoryinc A00001, 1 Nov 2026),
 * while the document's Language/Script stays at its Latin default. So the document's own text is
 * scanned too and each script found brings its Noto face, as if it had been picked (as the
 * E-commerce template does).
 */
const SCRIPT_RANGES: Array<[RegExp, string]> = [
  [
    /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/,
    "Noto Sans Arabic",
  ],
  [/[\u0590-\u05FF]/, "Noto Sans Hebrew"],
  [/[\u0530-\u058F]/, "Noto Sans Armenian"],
  [/[\u0900-\u097F]/, "Noto Sans Devanagari"],
  [/[\u0980-\u09FF]/, "Noto Sans Bengali"],
  [/[\u0A00-\u0A7F]/, "Noto Sans Gurmukhi"],
  [/[\u0A80-\u0AFF]/, "Noto Sans Gujarati"],
  [/[\u0B00-\u0B7F]/, "Noto Sans Oriya"],
  [/[\u0B80-\u0BFF]/, "Noto Sans Tamil"],
  [/[\u0C00-\u0C7F]/, "Noto Sans Telugu"],
  [/[\u0C80-\u0CFF]/, "Noto Sans Kannada"],
  [/[\u0D00-\u0D7F]/, "Noto Sans Malayalam"],
  [/[\u0D80-\u0DFF]/, "Noto Sans Sinhala"],
  [/[\u0E00-\u0E7F]/, "Noto Sans Thai"],
  [/[\u0E80-\u0EFF]/, "Noto Sans Lao"],
  [/[\u1000-\u109F]/, "Noto Sans Myanmar"],
  [/[\u10A0-\u10FF]/, "Noto Sans Georgian"],
  [/[\u1200-\u137F]/, "Noto Sans Ethiopic"],
  [/[\u1780-\u17FF\u19E0-\u19FF]/, "Noto Sans Khmer"],
  [/[\u1100-\u11FF\uAC00-\uD7AF]/, "Noto Sans KR"],
  [/[\u3040-\u30FF]/, "Noto Sans JP"],
  [/[\u4E00-\u9FFF\u3400-\u4DBF]/, "Noto Sans SC"],
  /*
   * Symbols and punctuation Google's Inter doesn't serve print as "NO GLYPH" boxes in the PDF
   * service too: arrows, ticks, stars, bullets, maths, ℃ (Symbols 2); the full-width "："
   * "，" "（" Chinese/Japanese keyboards type, ㎡ ㎏ (SC; a treadmill's "weight：180kg",
   * 18 Nov 2026); emoji.
   */
  [
    /[\u2100-\u2112\u2114\u2115\u2117-\u2121\u2123-\u2190\u2192\u2194-\u2211\u2213\u2214\u2216-\u23FF\u2460-\u27BF\u2900-\u2BFF]/,
    "Noto Sans Symbols 2",
  ],
  [/[\u3000-\u303F\u3200-\u33FF\uFE30-\uFE4F\uFF00-\uFFEF]/, "Noto Sans SC"],
  [/[\u{1F000}-\u{1FAFF}]/u, "Noto Color Emoji"],
];

const collectText = (value: unknown, out: string[], depth = 0): void => {
  if (depth > 8) return;
  if (typeof value === "string") {
    if (!/^https?:\/\//.test(value)) out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry) => collectText(entry, out, depth + 1));
    return;
  }
  if (isRecord(value)) {
    Object.values(value).forEach((entry) => collectText(entry, out, depth + 1));
  }
};

export const detectScriptFonts = (invoice: UnknownRecord): string[] => {
  const parts: string[] = [];
  collectText(invoice, parts);
  const all = parts.join("\n");
  // Everything Latin, Cyrillic, Greek, Vietnamese or Inter's own punctuation: nothing to load.
  if (
    !/[^\t\n\r\u0020-\u052F\u1E00-\u1FFF\u2000-\u206F\u20A0-\u20C4\u2113\u2116\u2122\u2191\u2193\u2212\u2215\uFEFF\uFFFD]/.test(
      all
    )
  )
    return [];
  return SCRIPT_RANGES.filter(([range]) => range.test(all)).map(
    ([, font]) => font
  );
};

export const mapScript = (state: UnknownRecord) => {
  const invoice = asRecord(state.invoice);
  const template = asRecord(invoice.template);
  const sources = [template, invoice];
  const pick = (...keys: string[]) =>
    firstText(...sources.flatMap((source) => keys.map((key) => source[key])));
  const script = pick(
    "languageScript",
    "script",
    "fontScript",
    "scriptType",
    "language"
  );
  const key = scriptKey(script);
  const rtlFlag = sources
    .flatMap((source) =>
      [
        "enableRtl",
        "enableRTL",
        "isRtl",
        "isRTL",
        "rtl",
        "rightToLeft",
        "enableRightToLeft",
      ].map((name) => optionalFlag(source[name]))
    )
    .find((flag) => flag !== undefined);
  const direction = scriptKey(pick("direction", "textDirection", "dir"));
  const isRtl = rtlFlag ?? (direction === "rtl" || RTL_SCRIPTS.includes(key));
  const fonts = [
    ...new Set(
      [SCRIPT_FONTS[key] || "", ...detectScriptFonts(invoice)].filter(Boolean)
    ),
  ];
  return {
    dir: isRtl ? "rtl" : "ltr",
    lang: pick("languageCode", "lang", "locale"),
    script: key,
    // A font-family list ("'Noto Sans Khmer', 'Noto Sans Thai'"), printed unescaped.
    font: fonts.map((name) => `'${name}'`).join(", "),
    fontUrl: fonts.length
      ? `https://fonts.googleapis.com/css2?${fonts
          .map(
            (name) => `family=${name.replace(/ /g, "+")}:wght@400;500;600;700`
          )
          .join("&")}&display=swap`
      : "",
  };
};

/* ------------------------------------------------------------------ document settings */

/*
 * A field's own setting (invoiceValueProps): `false`, or `{ visible | isVisible | show |
 * showInInvoice: false }` (also under `params`), hides it. Keys match case-blind.
 */
export const fieldSetting = (
  invoice: UnknownRecord,
  keys: string[]
): boolean | undefined => {
  const props = asRecord(invoice.invoiceValueProps);
  const names = Object.keys(props);
  return keys
    .map((key) =>
      names.find((name) => name.toLowerCase() === key.toLowerCase())
    )
    .filter((name): name is string => name !== undefined)
    .map((name) => {
      const prop = props[name];
      const record = asRecord(prop);
      const params = asRecord(record.params);
      return [
        prop,
        record.visible,
        record.isVisible,
        record.show,
        record.showInInvoice,
        params.visible,
        params.isVisible,
        params.showInInvoice,
      ]
        .map(optionalFlag)
        .find((value) => value !== undefined);
    })
    .find((value) => value !== undefined);
};

/*
 * Hide Totals: refrens.com keeps it on the document itself (the totals widget reads it there
 * first); the old advanceOptions copy, then the normalizer's answer, are the fallbacks.
 */
export const totalsShown = (state: UnknownRecord): boolean => {
  const hidden = [
    asRecord(state.invoice).hideTotals,
    asRecord(state.advanceOptions).hideTotals,
  ]
    .map(optionalFlag)
    .find((value) => value !== undefined);
  return hidden === undefined
    ? displaySettings(state).showTotals !== false
    : !hidden;
};

/*
 * The document's display settings, each under every name a host sends it (advanceOptions
 * first, then the document, whose root also carries the host-level fields), as the Sri Lankan
 * and Vaishnavi templates read them. Where the shared normalizer already resolves a setting,
 * its answer is the fallback, so a document with none of the aliases reads as before.
 */
export const resolveSettings = (state: UnknownRecord) => {
  const invoice = asRecord(state.invoice);
  const advanceOptions = asRecord(state.advanceOptions);
  const pdfOptions = asRecord(state.pdfOptions);
  const visibility = displaySettings(state);
  const read = (...keys: string[]): boolean | undefined =>
    [advanceOptions, invoice]
      .flatMap((source) => keys.map((key) => optionalFlag(source[key])))
      .find((value) => value !== undefined);
  // "show…" wins over "hide…"; with neither, the default.
  const showHide = (show: string[], hide: string[], fallback: boolean) => {
    const shown = read(...show);
    if (shown !== undefined) return shown;
    const hidden = read(...hide);
    return hidden === undefined ? fallback : !hidden;
  };
  const showTotals = totalsShown(state);
  return {
    descriptionFullWidth:
      read("showDescriptionInFullWidth", "isDescriptionFullWidth") ??
      Boolean(visibility.isDescriptionFullWidth),
    itemNameFullWidth:
      read("itemNameFullWidth", "showItemNameFullWidth") ??
      Boolean(visibility.itemNameFullWidth),
    // Serial numbers of serial-tracked stock, under the item's name (on unless switched off).
    serialNumbers:
      read("showSerialNumbersInDescription", "showSerialNumbersInInvoice") ??
      true,
    groupSubtotal: showHide(["showGroupSubTotal"], ["hideGroupSubTotal"], true),
    // The in-table Total row ("Show summarised total quantity").
    totalsRow:
      showTotals &&
      (read(
        "showSummarizedTotalQuantity",
        "showSummarisedTotalQuantity",
        "showTotalsRow"
      ) ??
        Boolean(visibility.showTotalsRow)),
    totalInWords: showHide(["showTotalInWords"], ["hideTotalInWords"], true),
    // The Balance Due row (shown once something is paid, unless switched off).
    dueAmount:
      fieldSetting(invoice, ["dueAmount", "balanceDue", "due", "toPay"]) ??
      showHide(
        ["showDueAmount", "showBalanceDue"],
        ["hideDueAmount", "hideBalanceDue"],
        true
      ),
    terms:
      fieldSetting(invoice, ["terms", "termsAndConditions"]) ??
      showHide(["showTerms"], ["hideTerms"], true),
    stockSummary: read("showStockSummary") ?? true,
    // Lydia's Pageless PDF: one page as tall as the content, so nothing repeats per page.
    pageless:
      [pdfOptions.pageless, pdfOptions.isPageless, pdfOptions.longPdf]
        .map(optionalFlag)
        .find((value) => value !== undefined) ?? false,
  };
};

export type TtbTechnologiesSettings = ReturnType<typeof resolveSettings>;

/* ------------------------------------------------------------------ parties */

/* Parties carry an ISO country code ("IN"); print the country's name. */
/* Country names refrens.com writes its own way. */
const REFRENS_COUNTRY_NAMES: Record<string, string> = {
  US: "United States of America (USA)",
  AE: "United Arab Emirates (UAE)",
};

const regionName = (code: string): string => {
  const own = REFRENS_COUNTRY_NAMES[code.toUpperCase()];
  if (own) return own;
  return /^[A-Za-z]{2}$/.test(code)
    ? (new Intl.DisplayNames(["en"], { type: "region", fallback: "code" }).of(
        code.toUpperCase()
      ) as string)
    : code;
};

const ownerConfiguration = (invoice: UnknownRecord): UnknownRecord =>
  asRecord(asRecord(invoice.owner).configuration);

/* `fieldVisibility.<key>.showInDocument` on the business, and the party's own map. */
const fieldShown = (
  invoice: UnknownRecord,
  party: UnknownRecord,
  key: string
): boolean => {
  const business = asRecord(
    asRecord(
      asRecord(ownerConfiguration(invoice).experimental).fieldVisibility
    )[key]
  );
  return (
    !isOff(business.showInDocument) &&
    !isOff(asRecord(party.fieldVisibility)[key])
  );
};

/* A party in India ("IN" or "India"). */
const isIndianParty = (party: UnknownRecord): boolean =>
  ["IN", "INDIA"].includes(text(party.country).toUpperCase());

/*
 * A party's VAT / TRN / TIN / SST / Tax ID prints only when the document carries it (user
 * rule: nothing that was not added in the form). A business profile keeps these numbers
 * whatever the document, so a stored value alone is not enough:
 *   - a switch that hides it anywhere (`<key>ShowInInvoice`, `hide<Key>`, the party's or the
 *     business's fieldVisibility) hides it;
 *   - an Indian GST document's form has GSTIN and PAN only, so there these show only when a
 *     switch turns them on explicitly; elsewhere (a VAT / TRN geography) they show by default.
 */
export const taxIdShown = (
  invoice: UnknownRecord,
  party: UnknownRecord,
  aliases: string[]
): boolean => {
  const names = aliases.map((alias) => alias.toLowerCase());
  const business = asRecord(
    asRecord(ownerConfiguration(invoice).experimental).fieldVisibility
  );
  const fromMap = (map: UnknownRecord) =>
    Object.keys(map)
      .filter((key) => names.includes(key.toLowerCase()))
      .map((key) => {
        const value = map[key];
        const record = asRecord(value);
        return [
          value,
          record.showInDocument,
          record.showInInvoice,
          record.visible,
        ]
          .map(optionalFlag)
          .find((flag) => flag !== undefined);
      });
  const switches = [
    ...aliases.flatMap((alias) => {
      const cap = alias.charAt(0).toUpperCase() + alias.slice(1);
      return [
        party[`${alias}ShowInInvoice`],
        party[`show${cap}InInvoice`],
        party[`show${cap}`],
      ].map(optionalFlag);
    }),
    ...fromMap(asRecord(party.fieldVisibility)),
    ...fromMap(business),
  ].filter((flag): flag is boolean => flag !== undefined);
  const hidden = aliases.some((alias) => {
    const cap = alias.charAt(0).toUpperCase() + alias.slice(1);
    return optionalFlag(party[`hide${cap}`]) === true;
  });
  if (hidden || switches.includes(false)) return false;
  if (switches.includes(true)) return true;
  // A party abroad prints its own tax number on an Indian GST document too (refrens.com).
  return (
    text(invoice.taxType).toUpperCase() !== "INDIA" || !isIndianParty(party)
  );
};

/* A party's field list, as an array or as a map keyed by field id (business profiles). */
const fieldList = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : Object.values(asRecord(value));

/*
 * A custom field's value as Refrens prints it, whatever its type: a multi-select or checkbox
 * list joined ("Option 2, Option 3"), a yes/no field as "Yes" / "No", the rest as text.
 */
/*
 * A choice field's stored values print as their options' labels, in the options' order, as
 * refrens.com prints them: stored ["Option 4", "Option 3"] with option "Option 4" labelled
 * "Option 5" reads "Option 3, Option 5".
 */
const optionLabels = (value: unknown, options: unknown): unknown => {
  const list = asArray(options).map(asRecord);
  if (!list.length) return value;
  const chosen = (Array.isArray(value) ? value : [value]).map((entry) =>
    isRecord(entry) ? text(entry.value) : text(entry)
  );
  const labelled = list
    .filter((option) => chosen.includes(text(option.value)))
    .map((option) => firstText(option.label, option.value));
  const unknown = chosen.filter(
    (entry) => !list.some((option) => text(option.value) === entry)
  );
  const all = [...labelled, ...unknown].filter(Boolean);
  return Array.isArray(value) ? all : all[0] ?? value;
};

export const customFieldText = (
  value: unknown,
  options?: unknown,
  locale = "en-IN"
): string => {
  if (options !== undefined)
    return customFieldText(optionLabels(value, options), undefined, locale);
  if (Array.isArray(value)) {
    return value
      .map((entry) =>
        isRecord(entry) ? firstText(entry.label, entry.value) : text(entry)
      )
      .filter(Boolean)
      .join(", ");
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  // A number field groups its digits in the document's locale, as refrens.com prints it
  // ("34,74,52,16,339" on an Indian document).
  if (typeof value === "number" && Number.isFinite(value)) {
    try {
      return new Intl.NumberFormat(locale || "en-IN", {
        maximumFractionDigits: 20,
      }).format(value);
    } catch {
      return String(value);
    }
  }
  // A currency field: "AED 200", as refrens.com prints it.
  if (isRecord(value) && hasValue(value.currency) && hasValue(value.amount)) {
    return `${text(value.currency)} ${text(value.amount)}`;
  }
  return text(value);
};

/*
 * A field a party has saved twice prints once (user, 2026-12-28): the same name and value
 * again, or a custom field's name repeated in the party's older lists (custom headers, further
 * ids). Custom fields that only share a name ("Custom Field") all print.
 */
const withoutRepeats = (rows: LabelValue[]): LabelValue[] => {
  const plain = (value: string) =>
    value
      .replace(/\s*:\s*$/, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  const isNamed = (one: LabelValue, other: LabelValue) =>
    plain(one.label) === plain(other.label);
  const filled = rows.filter((row) => row.value.trim());
  const own = filled.filter((row) => row.key === "customField");
  return filled.filter(
    (row, at) =>
      !filled
        .slice(0, at)
        .some(
          (other) =>
            other.key === row.key &&
            isNamed(row, other) &&
            plain(row.value) === plain(other.value)
        ) &&
      (row.key === "customField" || !own.some((other) => isNamed(row, other)))
  );
};

const extraRows = (party: UnknownRecord, locale?: string): LabelValue[] =>
  withoutRepeats([
    ...fieldList(party.additionalIds)
      .map(asRecord)
      .filter((entry) => !isOff(entry.showInInvoice))
      .map((entry) => ({
        key: "additionalId",
        label: text(entry.label),
        value: text(entry.value),
      })),
    ...fieldList(party.customFields)
      .map(asRecord)
      .filter((entry) => !isOff(asRecord(entry.params).showInInvoice))
      .map((entry) => ({
        key: "customField",
        label: firstText(entry.label, entry.name),
        value: customFieldText(entry.value, entry.options, locale),
        isDate: text(entry.dataType).toLowerCase() === "date",
      })),
    ...fieldList(party.customHeaders)
      .map(asRecord)
      .filter((entry) => !isOff(entry.showInInvoice))
      .map((entry) => ({
        key: "customHeader",
        label: text(entry.label),
        value: text(entry.value),
      })),
  ]);

/*
 * Indian GST state codes, as refrens.com names them: a party's state prints from its GST state
 * code when it has one (Refrens prints "Andhra Pradesh" for gstState "37", even over a different
 * typed state), and Place of Supply as "Andhra Pradesh (37)". Copied from the shared normalizer's
 * table (not exported there), with "Other Countries" (96).
 */
const GST_STATE_NAMES: Record<string, string> = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
  "96": "Other Countries",
  "97": "Other Territory",
  "99": "Other Countries", // as refrens.com names it
};

export const partyStateName = (party: UnknownRecord): string => {
  const code = text(party.gstState).match(/^0?(\d{1,2})$/);
  return (
    (code && GST_STATE_NAMES[code[1].padStart(2, "0")]) || text(party.state)
  );
};

export const mapParty = (
  invoice: UnknownRecord,
  partyValue: unknown,
  title: string,
  // A shipping address keeps its GSTIN / PAN abroad too, as refrens.com prints it.
  keepIndianIds = false
) => {
  const party = asRecord(partyValue);
  const name = text(party.name);
  if (!name) return null;

  // "Bengaluru, Karnataka, India - 560055", as refrens.com writes the city line; the state
  // is named from the party's GST state code when it has one (partyStateName).
  const pin = text(party.pincode || party.zipCode);
  const place = [
    text(party.city),
    text(party.district) === text(party.city) ? "" : text(party.district),
    partyStateName(party),
    regionName(text(party.country)),
  ]
    .filter(Boolean)
    .join(", ");
  const regionLine = [place, pin].filter(Boolean).join(" - ");
  const streetLine = [
    text(party.address),
    text(party.building),
    text(party.street),
  ]
    .filter(Boolean)
    .join(", ");

  const ids: LabelValue[] = [];
  // GSTIN and PAN are Indian numbers: refrens.com prints neither for a party abroad (a
  // shipping address keeps them).
  const domestic =
    keepIndianIds || isIndianParty(party) || !text(party.country);
  if (domestic && party.gstin && fieldShown(invoice, party, "gst")) {
    ids.push({ key: "gstin", label: "GSTIN", value: text(party.gstin) });
  }
  if (domestic && party.panNumber && fieldShown(invoice, party, "pan")) {
    ids.push({ key: "pan", label: "PAN", value: text(party.panNumber) });
  }
  const labels = asRecord(invoice.customLabels);
  // The other geographies' tax numbers (VAT, TRN, TIN, SST, Tax ID), labelled as
  // sr-trading-2-0 labels them — only where the document carries them (taxIdShown).
  [
    {
      key: "vatNumber",
      aliases: ["vat", "vatNumber"],
      label: firstText(
        labels.vat,
        labels.vatNumber,
        party.vatLabel,
        "VAT Number"
      ),
    },
    {
      key: "trnNumber",
      aliases: ["trn", "trnNumber"],
      label: firstText(labels.trn, labels.trnNumber, "TRN"),
    },
    {
      key: "tinNumber",
      aliases: ["tin", "tinNumber"],
      label: firstText(labels.tin, labels.tinNumber, "TIN"),
    },
    {
      key: "sstNumber",
      aliases: ["sst", "sstNumber"],
      label: firstText(labels.sst, labels.sstNumber, "SST"),
    },
    {
      key: "taxId",
      aliases: ["taxId"],
      label: firstText(labels.taxId, "Tax ID"),
    },
  ].forEach(({ key, aliases, label }) => {
    // refrens.com prints none of these for a party in India.
    if (
      text(party[key]) &&
      !isIndianParty(party) &&
      taxIdShown(invoice, party, aliases)
    ) {
      ids.push({ key, label, value: text(party[key]) });
    }
  });

  /*
   * The contact person reads as a field like the others, "Contact Person: …" as
   * Refrens prints it, unless one of the party's own fields already carries the name.
   */
  const extras = extraRows(party, text(invoice.locale) || undefined).filter(
    (row) => row.label && row.value
  );
  const contactPerson = asRecord(party.contactPerson);
  const personName = text(contactPerson.name);
  // The contact person's email and phone print too when the client's contact asks for them
  // (contactPerson.displayFields: ["name", "email", "phone"]).
  const shows = (field: string) =>
    asArray(contactPerson.displayFields).map(text).includes(field);
  const person: LabelValue[] = [
    ...(personName &&
    !extras.some((row) => row.value.toLowerCase() === personName.toLowerCase())
      ? [
          {
            key: "contactPerson",
            label: firstText(
              labels.contactPerson,
              labels.responsiblePerson,
              "Contact Person"
            ),
            value: personName,
          },
        ]
      : []),
    ...(shows("email") && text(contactPerson.email)
      ? [
          {
            key: "contactPersonEmail",
            label: labelOr(labels, "contactPersonEmail", "Contact Email"),
            value: text(contactPerson.email),
          },
        ]
      : []),
    ...(shows("phone") && text(contactPerson.phone)
      ? [
          {
            key: "contactPersonPhone",
            label: labelOr(labels, "contactPersonPhone", "Contact Phone"),
            value: text(contactPerson.phone),
          },
        ]
      : []),
  ];
  // Phone numbers never wrap (layout rule 4); an email address keeps to one line too. Party
  // boxes print the labels ("Phone: …"); the header prints the values alone.
  const contacts = [
    {
      key: "phone",
      label: labelOr(labels, "phone", "Phone"),
      value: isOff(party.phoneShowInInvoice) ? "" : text(party.phone),
      isNum: true,
    },
    {
      key: "email",
      label: labelOr(labels, "email", "Email"),
      value: isOff(party.emailShowInInvoice) ? "" : text(party.email),
      isNum: false,
    },
  ].filter((contact) => contact.value);

  /*
   * Every identifier line reads alike (12/500, label: value), in the header and the party
   * boxes: the tax numbers (GSTIN | PAN …), Phone | Email, then the responsible person and
   * the party's own fields (ID No., custom fields…) two to a line, in the order they were
   * filled in the form. Figures, codes, dates and one-word values never wrap
   * (isNum); an email stays on one line while it fits and breaks only when its box is too
   * narrow (isEmail), never overflowing; other text wraps.
   */
  const entry = (row: LabelValue & { isNum?: boolean }, isNum: boolean) => ({
    label: row.label,
    value: row.value,
    isDate: Boolean(row.isDate),
    isNum,
    noWrap: isNum,
    isEmail: row.key === "email",
    isPhone: row.key === "phone",
    // One unbroken word (an email, a GSTIN, a code): it starts on its label's line and only
    // what does not fit runs on to the next (user request), instead of the whole value
    // dropping below the label.
    isToken: !row.isDate && !/\s/.test(row.value),
  });
  const pairs = <T>(rows: T[]): T[][] =>
    rows
      .filter((_, index) => index % 2 === 0)
      .map((_, index) => rows.slice(index * 2, index * 2 + 2));
  const lines = [
    ids.map((row) => entry(row, true)),
    contacts.map((row) => entry(row, row.isNum)),
    ...pairs(
      [...person, ...extras].map((row) =>
        entry(row, Boolean(row.isDate) || /^\S+$/.test(row.value))
      )
    ),
  ].filter((line) => line.length > 0);

  return {
    title,
    name,
    // The street on its own line, then "City, State, Country - PIN" on the line below (user
    // request); `address` keeps both for checks and alt text.
    address: [streetLine, regionLine].filter(Boolean).join(", "),
    street: streetLine,
    region: regionLine,
    ids,
    contacts,
    extras,
    // The identifier lines share one grid in the party boxes, so their columns align.
    lines,
    hasIdLines: lines.length > 0,
  };
};

/* ------------------------------------------------------------------ QR codes */

/* eslint-disable no-bitwise, no-continue */

/*
 * Offline QR encoder (byte mode, error correction M, versions 1-20, up to 666 bytes), the
 * same one the Shree Vaishnavi template ships. The API hands the UPI QR as a `upi://` link
 * and the document QR as text, not images, so the template draws them itself.
 */

// [ecc codewords per block, group 1 blocks, group 1 data codewords,
//  group 2 blocks, group 2 data codewords] for error correction level M.
const ECC_M_BLOCKS: Array<[number, number, number, number, number]> = [
  [10, 1, 16, 0, 0],
  [16, 1, 28, 0, 0],
  [26, 1, 44, 0, 0],
  [18, 2, 32, 0, 0],
  [24, 2, 43, 0, 0],
  [16, 4, 27, 0, 0],
  [18, 4, 31, 0, 0],
  [22, 2, 38, 2, 39],
  [22, 3, 36, 2, 37],
  [26, 4, 43, 1, 44],
  [30, 1, 50, 4, 51],
  [22, 6, 36, 2, 37],
  [22, 8, 37, 1, 38],
  [24, 4, 40, 5, 41],
  [24, 5, 41, 5, 42],
  [28, 7, 45, 3, 46],
  [28, 10, 46, 1, 47],
  [26, 9, 43, 4, 44],
  [26, 3, 44, 11, 45],
  [26, 3, 41, 13, 42],
  // Versions 21–40: a signed e-invoice QR (irn.SignedQRCode, ~950 bytes) needs version 25.
  [26, 17, 42, 0, 0],
  [28, 17, 46, 0, 0],
  [28, 4, 47, 14, 48],
  [28, 6, 45, 14, 46],
  [28, 8, 47, 13, 48],
  [28, 19, 46, 4, 47],
  [28, 22, 45, 3, 46],
  [28, 3, 45, 23, 46],
  [28, 21, 45, 7, 46],
  [28, 19, 47, 10, 48],
  [28, 2, 46, 29, 47],
  [28, 10, 46, 23, 47],
  [28, 14, 46, 21, 47],
  [28, 14, 46, 23, 47],
  [28, 12, 47, 26, 48],
  [28, 6, 47, 34, 48],
  [28, 29, 46, 14, 47],
  [28, 13, 46, 32, 47],
  [28, 40, 47, 7, 48],
  [28, 18, 47, 31, 48],
];

const ALIGNMENT_POSITIONS: number[][] = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66],
  [6, 26, 48, 70],
  [6, 26, 50, 74],
  [6, 30, 54, 78],
  [6, 30, 56, 82],
  [6, 30, 58, 86],
  [6, 34, 62, 90],
  [6, 28, 50, 72, 94],
  [6, 26, 50, 74, 98],
  [6, 30, 54, 78, 102],
  [6, 28, 54, 80, 106],
  [6, 32, 58, 84, 110],
  [6, 30, 58, 86, 114],
  [6, 34, 62, 90, 118],
  [6, 26, 50, 74, 98, 122],
  [6, 30, 54, 78, 102, 126],
  [6, 26, 52, 78, 104, 130],
  [6, 30, 56, 82, 108, 134],
  [6, 34, 60, 86, 112, 138],
  [6, 30, 58, 86, 114, 142],
  [6, 34, 62, 90, 118, 146],
  [6, 30, 54, 78, 102, 126, 150],
  [6, 24, 50, 76, 102, 128, 154],
  [6, 28, 54, 80, 106, 132, 158],
  [6, 32, 58, 84, 110, 136, 162],
  [6, 26, 54, 82, 110, 138, 166],
  [6, 30, 58, 86, 114, 142, 170],
];

const dataCapacity = (version: number): number => {
  const [, blocks1, data1, blocks2, data2] = ECC_M_BLOCKS[version - 1];
  return blocks1 * data1 + blocks2 * data2;
};

const appendBits = (bits: number[], value: number, length: number): void => {
  for (let index = length - 1; index >= 0; index -= 1) {
    bits.push((value >>> index) & 1);
  }
};

const multiply = (left: number, right: number): number => {
  let result = 0;
  for (let index = 7; index >= 0; index -= 1) {
    result = (result << 1) ^ ((result >>> 7) * 0x11d);
    result ^= ((right >>> index) & 1) * left;
  }
  return result & 0xff;
};

const reedSolomonDivisor = (degree: number): number[] => {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let index = 0; index < degree; index += 1) {
    for (let term = 0; term < degree; term += 1) {
      result[term] = multiply(result[term], root);
      if (term + 1 < degree) result[term] ^= result[term + 1];
    }
    root = multiply(root, 0x02);
  }
  return result;
};

const reedSolomonRemainder = (data: number[], divisor: number[]): number[] => {
  const result = new Array(divisor.length).fill(0);
  data.forEach((byte) => {
    const factor = byte ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((coefficient, index) => {
      result[index] ^= multiply(coefficient, factor);
    });
  });
  return result;
};

const encodeCodewords = (bytes: Uint8Array, version: number): number[] => {
  const capacityBits = dataCapacity(version) * 8;
  const bits: number[] = [];
  appendBits(bits, 0b0100, 4);
  appendBits(bits, bytes.length, version <= 9 ? 8 : 16);
  bytes.forEach((byte) => appendBits(bits, byte, 8));
  appendBits(bits, 0, Math.min(4, capacityBits - bits.length));
  appendBits(bits, 0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacityBits; pad ^= 0xec ^ 0x11) {
    appendBits(bits, pad, 8);
  }
  const data: number[] = [];
  for (let index = 0; index < bits.length; index += 8) {
    data.push(
      bits.slice(index, index + 8).reduce((byte, bit) => (byte << 1) | bit, 0)
    );
  }

  const [eccLength, blocks1, data1, blocks2, data2] = ECC_M_BLOCKS[version - 1];
  const divisor = reedSolomonDivisor(eccLength);
  const dataBlocks: number[][] = [];
  const eccBlocks: number[][] = [];
  let offset = 0;
  [
    ...new Array(blocks1).fill(data1),
    ...new Array(blocks2).fill(data2),
  ].forEach((length: number) => {
    const block = data.slice(offset, offset + length);
    offset += length;
    dataBlocks.push(block);
    eccBlocks.push(reedSolomonRemainder(block, divisor));
  });

  const result: number[] = [];
  const longest = Math.max(data1, data2);
  for (let index = 0; index < longest; index += 1) {
    dataBlocks.forEach((block) => {
      if (index < block.length) result.push(block[index]);
    });
  }
  for (let index = 0; index < eccLength; index += 1) {
    eccBlocks.forEach((block) => result.push(block[index]));
  }
  return result;
};

type Matrix = { modules: boolean[][]; isFunction: boolean[][] };

const createBaseMatrix = (version: number): Matrix => {
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () =>
    new Array(size).fill(false)
  );
  const isFunction = Array.from({ length: size }, () =>
    new Array(size).fill(false)
  );
  const set = (x: number, y: number, dark: boolean): void => {
    modules[y][x] = dark;
    isFunction[y][x] = true;
  };

  for (let index = 0; index < size; index += 1) {
    set(6, index, index % 2 === 0);
    set(index, 6, index % 2 === 0);
  }
  [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ].forEach(([centerX, centerY]) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const x = centerX + dx;
        const y = centerY + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, distance !== 2 && distance !== 4);
      }
    }
  });

  const positions = ALIGNMENT_POSITIONS[version - 1];
  positions.forEach((y, row) => {
    positions.forEach((x, column) => {
      const last = positions.length - 1;
      if (
        (row === 0 && column === 0) ||
        (row === 0 && column === last) ||
        (row === last && column === 0)
      ) {
        return;
      }
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    });
  });

  // Reserve the format areas (drawn per mask later) and the dark module.
  for (let index = 0; index < 9; index += 1) {
    if (!isFunction[8][index]) set(index, 8, false);
    if (!isFunction[index][8]) set(8, index, false);
  }
  for (let index = 0; index < 8; index += 1) {
    set(size - 1 - index, 8, false);
    set(8, size - 1 - index, false);
  }
  set(8, size - 8, true);

  if (version >= 7) {
    let remainder = version;
    for (let index = 0; index < 12; index += 1) {
      remainder = (remainder << 1) ^ ((remainder >>> 11) * 0x1f25);
    }
    const bits = (version << 12) | remainder;
    for (let index = 0; index < 18; index += 1) {
      const dark = ((bits >>> index) & 1) === 1;
      const a = size - 11 + (index % 3);
      const b = Math.floor(index / 3);
      set(a, b, dark);
      set(b, a, dark);
    }
  }
  return { modules, isFunction };
};

const drawCodewords = (matrix: Matrix, codewords: number[]): void => {
  const { modules, isFunction } = matrix;
  const size = modules.length;
  let bitIndex = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vertical = 0; vertical < size; vertical += 1) {
      for (let column = 0; column < 2; column += 1) {
        const x = right - column;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vertical : vertical;
        if (isFunction[y][x]) continue;
        if (bitIndex < codewords.length * 8) {
          modules[y][x] =
            ((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex += 1;
        }
      }
    }
  }
};

const MASKS: Array<(x: number, y: number) => boolean> = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

const applyMask = (matrix: Matrix, mask: number): boolean[][] =>
  matrix.modules.map((row, y) =>
    row.map((dark, x) =>
      matrix.isFunction[y][x] ? dark : dark !== MASKS[mask](x, y)
    )
  );

const drawFormatBits = (modules: boolean[][], mask: number): void => {
  const size = modules.length;
  // Error correction level M is 0b00.
  const data = mask;
  let remainder = data;
  for (let index = 0; index < 10; index += 1) {
    remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
  }
  const bits = ((data << 10) | remainder) ^ 0x5412;
  const bit = (index: number): boolean => ((bits >>> index) & 1) === 1;
  for (let index = 0; index <= 5; index += 1) modules[index][8] = bit(index);
  modules[7][8] = bit(6);
  modules[8][8] = bit(7);
  modules[8][7] = bit(8);
  for (let index = 9; index < 15; index += 1) {
    modules[8][14 - index] = bit(index);
  }
  for (let index = 0; index < 8; index += 1) {
    modules[8][size - 1 - index] = bit(index);
  }
  for (let index = 8; index < 15; index += 1) {
    modules[size - 15 + index][8] = bit(index);
  }
  modules[size - 8][8] = true;
};

const penalty = (modules: boolean[][]): number => {
  const size = modules.length;
  let score = 0;
  const lineScore = (line: boolean[]): number => {
    let total = 0;
    let run = 1;
    for (let index = 1; index <= line.length; index += 1) {
      if (index < line.length && line[index] === line[index - 1]) {
        run += 1;
      } else {
        if (run >= 5) total += run - 2;
        run = 1;
      }
    }
    const bits = line.map((dark) => (dark ? "1" : "0")).join("");
    const finderLike = /(?=(10111010000|00001011101))/g;
    total += (bits.match(finderLike) || []).length * 40;
    return total;
  };
  for (let index = 0; index < size; index += 1) {
    score += lineScore(modules[index]);
    score += lineScore(modules.map((row) => row[index]));
  }
  let dark = 0;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (modules[y][x]) dark += 1;
      if (
        x < size - 1 &&
        y < size - 1 &&
        modules[y][x] === modules[y][x + 1] &&
        modules[y][x] === modules[y + 1][x] &&
        modules[y][x] === modules[y + 1][x + 1]
      ) {
        score += 3;
      }
    }
  }
  const total = size * size;
  score += Math.floor(Math.abs(dark * 20 - total * 10) / total) * 10;
  return score;
};

export const encodeQrMatrix = (payload: string): boolean[][] | null => {
  const bytes = new TextEncoder().encode(payload);
  const version = ECC_M_BLOCKS.findIndex(
    (_spec, index) =>
      4 + (index + 1 <= 9 ? 8 : 16) + bytes.length * 8 <=
      dataCapacity(index + 1) * 8
  );
  if (!bytes.length || version < 0) return null;
  const matrix = createBaseMatrix(version + 1);
  drawCodewords(matrix, encodeCodewords(bytes, version + 1));
  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = applyMask(matrix, mask);
    drawFormatBits(candidate, mask);
    const score = penalty(candidate);
    if (score < bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
};

/**
 * Returns an SVG data URL for the text, or "" when it cannot be encoded.
 * @param payload
 */
export const generateQrDataUrl = (payload: string): string => {
  const modules = encodeQrMatrix(String(payload ?? ""));
  if (!modules) return "";
  const quiet = 4;
  const size = modules.length + quiet * 2;
  const path = modules
    .flatMap((row, y) =>
      row.map((dark, x) => (dark ? `M${x + quiet} ${y + quiet}h1v1h-1z` : ""))
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

/* eslint-enable no-bitwise, no-continue */

const isImageSource = (value: string): boolean =>
  /^(data:image\/|https?:\/\/|blob:)/i.test(value);

/* An image source as given, or the text drawn as a QR. */
export const qrImage = (value: string): string =>
  !value || isImageSource(value) ? value : generateQrDataUrl(value);

/*
 * The UPI intent the platform encodes: payee address and name, the amount still due (UPI
 * caps a transfer at 1,00,000; left out when the business accepts part payments) and the
 * document reference as the note (50 characters at most).
 */
export const upiIntent = (invoice: UnknownRecord, upiId: string): string => {
  const due = toAmount(
    pickFirst(asRecord(invoice.balance).due, asRecord(invoice.finalTotal).total)
  );
  const partial =
    asRecord(asRecord(invoice.paymentOptions).meta).allowPartialPayment ===
    true;
  const params = [
    ["pa", upiId],
    ["pn", text(asRecord(invoice.billedBy).name)],
    ["am", !partial && due > 0 ? Math.min(due, 100000).toFixed(2) : ""],
    ["cu", text(invoice.currency) || "INR"],
    [
      "tn",
      [text(invoice.invoiceTitle), text(invoice.invoiceNumber)]
        .filter(Boolean)
        .join(" ")
        .slice(0, 50),
    ],
  ].filter(([, value]) => value);
  return `upi://pay?${params
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&")}`;
};

/* ------------------------------------------------------------------ meta */

/*
 * IRN and e-way rows follow the business settings in owner.configuration (einvoice / eway),
 * overridden by the host's einvoiceConfig / ewayConfig. A row shows when it has a value and
 * its setting is not false — a missing setting does not hide it.
 */
const complianceSettings = (invoice: UnknownRecord) => {
  const configuration = ownerConfiguration(invoice);
  return {
    einvoice: {
      ...asRecord(configuration.einvoice),
      ...asRecord(invoice.einvoiceConfig),
    },
    eway: { ...asRecord(configuration.eway), ...asRecord(invoice.ewayConfig) },
  };
};

const gstCode = (value: unknown): string => {
  const match = text(value).match(/^0?(\d{1,2})(?:\D|$)/);
  return match ? match[1].padStart(2, "0") : "";
};

/*
 * Indian place of supply prints as "State (code)". The name comes from the shared
 * normalizer; the code from the same raw value it read, so the two cannot disagree.
 */
export const placeOfSupplyText = (invoice: UnknownRecord): string => {
  const contractInvoice = invoice as unknown as FlattenedInvoicePayload;
  const typed = normalizePlaceOfSupply(contractInvoice).replace(
    /^0?\d{1,2}\s*[-:]\s*/,
    ""
  );
  const country = normalizeCountryOfSupply(contractInvoice).toUpperCase();
  const billedTo = asRecord(invoice.billedTo);
  const code = gstCode(
    pickFirst(
      invoice.placeOfSupply,
      invoice.pos,
      billedTo.gstState,
      billedTo.state,
      billedTo.stateCode
    )
  );
  // The state named from its GST code, as refrens.com names it ("Karnataka (29)"), whatever
  // state name was typed.
  const name = (code && GST_STATE_NAMES[code.padStart(2, "0")]) || typed;
  return code && name !== code && (!country || country === "IN")
    ? `${name} (${code})`
    : name;
};

/*
 * Country / Place of Supply show whenever they have a value — the document's own, or the
 * buyer's country / state as Refrens falls back to — unless the document hides them. Each
 * field's settings: its field setting (invoiceValueProps), show…, hide… (advanceOptions,
 * then the invoice).
 */
const flag = (value: unknown): boolean | undefined => {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return undefined;
};

const supplySetting = (
  state: UnknownRecord,
  field: "countryOfSupply" | "placeOfSupply"
) => {
  const invoice = asRecord(state.invoice);
  const advanceOptions = asRecord(state.advanceOptions);
  const suffix = field[0].toUpperCase() + field.slice(1);
  const props = asRecord(invoice.invoiceValueProps);
  const propKey = Object.keys(props).find(
    (key) => key.toLowerCase() === field.toLowerCase()
  );
  const prop = propKey === undefined ? undefined : props[propKey];
  const configured =
    flag(prop) ??
    flag(asRecord(prop).visible) ??
    flag(asRecord(prop).showInInvoice);
  const shown = flag(
    pickFirst(advanceOptions[`show${suffix}`], invoice[`show${suffix}`])
  );
  const hidden = flag(
    pickFirst(advanceOptions[`hide${suffix}`], invoice[`hide${suffix}`])
  );
  return { configured, shown, hidden };
};

const customFieldValue = (field: UnknownRecord, ctx: FormatContext) => {
  const dataType = text(field.dataType).toLowerCase();
  if (dataType === "currency" && !isRecord(field.value))
    return formatMoney(field.value, ctx);
  // Choice, yes/no, number and currency fields as refrens.com prints them.
  return customFieldText(field.value, field.options, ctx.locale);
};

/*
 * The invoice details grid (spec v2 §4.3): document fields and header fields, then the
 * transport fields when they sit in the grid. Country / Place of Supply have their own row
 * (mapSupply); document custom fields go to Additional Info.
 */
/* Characters beyond which a header detail's value moves under its label. */
const META_LONG = 30;

/*
 * The business's saved order for the document details (documentFieldOrder /
 * documentDetailsOrder / headerFieldOrder, on the document or its template): entries are
 * keys, or { key | field | fieldKey | name | label }, matched to a row's key or label
 * case- and punctuation-blind. Rows it does not name keep their place after the named ones.
 */
const orderName = (value: unknown): string =>
  text(value)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export const orderByConfig = <T extends { key: string; label: string }>(
  rows: T[],
  ...configs: unknown[]
): T[] => {
  const keys = configs
    .flatMap((config) => (Array.isArray(config) ? config : []))
    .map((entry) => {
      const record = asRecord(entry);
      return orderName(
        typeof entry === "string"
          ? entry
          : firstText(
              record.key,
              record.field,
              record.fieldKey,
              record.name,
              record.label
            )
      );
    })
    .filter(Boolean);
  if (!keys.length) return rows;
  const remaining = [...rows];
  const ordered: T[] = [];
  keys.forEach((key) => {
    const index = remaining.findIndex(
      (row) => orderName(row.key) === key || orderName(row.label) === key
    );
    if (index >= 0) ordered.push(...remaining.splice(index, 1));
  });
  return [...ordered, ...remaining];
};

/* The number's caption when the document carries none of its own. */
const NUMBER_LABELS: Record<string, string> = {
  QUOTATION: "Quotation No",
  PURCHASEORDER: "Purchase Order No",
  SALESORDER: "Sales Order No",
  PROFORMAINV: "Proforma Invoice No",
  DELIVERYCHALLAN: "Delivery Challan No",
  CREDITNOTE: "Credit Note No",
  DEBITNOTE: "Debit Note No",
};

export const mapMeta = (state: UnknownRecord, transportRows: LabelValue[]) => {
  const invoice = asRecord(state.invoice);
  const labels = asRecord(invoice.customLabels);

  const rows: LabelValue[] = [
    // An expenditure carries its own number in expenseNumber; its invoiceNumber is the vendor's
    // bill number and is often empty.
    {
      key: "expenseNumber",
      label: labelOr(labels, "expenseNumber", "Expense No"),
      value:
        invoice.isExpenditure === true || invoice.isQuickExpenditure === true
          ? text(invoice.expenseNumber)
          : "",
    },
    {
      key: "invoiceNumber",
      label: labelOr(
        labels,
        "invoiceNumber",
        NUMBER_LABELS[text(invoice.billType).toUpperCase()] || "Invoice No."
      ),
      value: text(invoice.invoiceNumber),
    },
    {
      key: "invoiceDate",
      label: labelOr(
        labels,
        "invoiceDate",
        (
          NUMBER_LABELS[text(invoice.billType).toUpperCase()] || "Invoice No"
        ).replace(/No$/, "Date")
      ),
      value: firstText(invoice.invoiceDate),
      isDate: true,
    },
    {
      key: "dueDate",
      label: labelOr(labels, "dueDate", "Due Date"),
      value: firstText(invoice.dueDate),
      isDate: true,
    },
    // A credit / debit note's linked invoice, by number, as refrens.com prints it under the
    // dates. Only the notes' own endpoints (/creditnotes, /debitnotes) carry the number
    // ({ _id, invoiceNumber }); a bare id prints nothing (no empty fields, user rule).
    {
      key: "linkedDocument",
      label: labelOr(labels, "linkedDocument", "Linked Document"),
      value: [
        ...asArray(invoice.linkedInvoices),
        ...asArray(invoice.linkedDocuments),
      ]
        .map((linked) => text(asRecord(linked).invoiceNumber))
        .filter(Boolean)
        .join(", "),
    },
    // A credit / debit note's reason ("Product Return", "Correction In Invoice"), as Refrens
    // prints it under the dates.
    {
      key: "documentReason",
      label: labelOr(labels, "documentReason", "Reason"),
      value: text(invoice.documentReason),
    },
    {
      key: "purchaseOrderNumber",
      label: labelOr(labels, "purchaseOrderNumber", "PO No."),
      value: text(invoice.purchaseOrderNumber),
    },
    ...asArray(invoice.customHeaders)
      .map(asRecord)
      .map((entry) => ({
        key: "customHeader",
        label: text(entry.label),
        value: customFieldText(entry.value),
      })),
    ...transportRows,
    // "Created By <name>" when the document's "Show in Invoice" toggle beside its creator is
    // on (advanceOptions.showCreatorInInvoice).
    {
      key: "createdBy",
      label: labelOr(labels, "createdBy", "Created By"),
      value:
        asRecord(invoice.advanceOptions).showCreatorInInvoice === true
          ? text(asRecord(invoice.creator).name)
          : "",
    },
    {
      key: "reverseCharge",
      label: labelOr(labels, "reverseCharge", "Reverse Charge"),
      value:
        invoice.reverseCharge === true ||
        asRecord(invoice.advanceOptions).reverseCharge === true
          ? "Yes"
          : "",
    },
  ];

  // Figures, codes and dates never wrap (layout rule 4); text values do, and a long one
  // (more than META_LONG characters) takes a line of its own under its label (user request).
  // A field the business has switched off in its field settings stays off; the rest follow
  // the business's saved order.
  const template = asRecord(invoice.template);
  return orderByConfig(
    rows,
    invoice.documentFieldOrder,
    invoice.documentDetailsOrder,
    invoice.headerFieldOrder,
    template.documentFieldOrder,
    template.documentDetailsOrder
  )
    .filter((row) => row.label && row.value)
    .filter((row) => fieldSetting(invoice, [row.key]) !== false)
    .map((row) => ({
      ...row,
      isLong: !row.isDate && row.value.length > META_LONG,
      isNum:
        Boolean(row.isDate) ||
        (Boolean(row.isNum) && isFigureLike(row.value)) ||
        (["invoiceNumber", "purchaseOrderNumber"].includes(row.key) &&
          isFigureLike(row.value)) ||
        (row.key.startsWith("custom") && /^\S+$/.test(row.value)),
    }));
};

/*
 * Country of Supply | Place of Supply: a row of their own above the items table (as Refrens
 * prints them). Refrens has one toggle for both, "Show Place/Country Of Supply", stored as
 * hideCountryOfSupply: it shows or hides the whole row (data-ceres-country-of-supply, the
 * host's live toggle target). Place of Supply's own keys, when a document has them, act on
 * its cell (data-ceres-place-of-supply). Everything stays in the page, hidden, so the live
 * toggles have a target.
 */
export const mapSupply = (state: UnknownRecord) => {
  const invoice = asRecord(state.invoice);
  const labels = asRecord(invoice.customLabels);
  const country = supplySetting(state, "countryOfSupply");
  const place = supplySetting(state, "placeOfSupply");
  const rowShown =
    country.shown ?? (country.hidden === undefined ? true : !country.hidden);
  const rows = [
    {
      key: "countryOfSupply",
      label: labelOr(labels, "countryOfSupply", "Country of Supply"),
      value: regionName(
        normalizeCountryOfSupply(invoice as unknown as FlattenedInvoicePayload)
      ),
      isHidden: country.configured === false,
      attr: "",
    },
    {
      key: "placeOfSupply",
      label: labelOr(labels, "placeOfSupply", "Place of Supply"),
      value: placeOfSupplyText(invoice),
      isHidden: !(
        place.configured ??
        place.shown ??
        (place.hidden === undefined ? true : !place.hidden)
      ),
      attr: "data-ceres-place-of-supply",
    },
  ].filter((row) => row.value);
  return { rows, show: rows.length > 0, hidden: !rowShown };
};

/*
 * Additional Info (spec v2 §4.11): the document's Additional Info fields (customFooters, as
 * Refrens prints them at the foot) and its custom fields, as label / value rows, any number
 * of them, values wrapping.
 */
export const mapAdditionalInfo = (state: UnknownRecord, ctx: FormatContext) => {
  const invoice = asRecord(state.invoice);
  const labels = asRecord(invoice.customLabels);
  // The document's Additional Info fields (customFooters / footers), then its custom fields.
  const footerRows = [
    ...asArray(invoice.customFooters),
    ...asArray(invoice.footers),
  ]
    .map(asRecord)
    .map((entry) => ({
      key: "footer",
      label: firstText(entry.label, entry.defaultValue),
      value: customFieldText(entry.value, entry.options, ctx.locale),
      isDate: false,
    }))
    .filter((row) => row.value);
  const fieldRows = asArray(invoice.customFields)
    .map(asRecord)
    .filter((entry) => !isOff(asRecord(entry.params).showInInvoice))
    .map((entry) => ({
      key: "customField",
      label: firstText(entry.label, entry.name),
      value: customFieldValue(entry, ctx),
      isDate: text(entry.dataType).toLowerCase() === "date",
    }))
    .filter((row) => row.label && row.value);
  const rows = [...footerRows, ...fieldRows];
  return rows.length
    ? {
        title: heading(labels, "additionalInfo", "Additional Information"),
        rows,
      }
    : null;
};

/*
 * Transport details: in the invoice details grid by default, or their own box beside Shipped
 * From (template setting transportPosition = "section"). Any transport value, or an e-way
 * bill alone, shows them; each row shows only when it has a value.
 */
/*
 * The e-way bill (number, date, valid till, cancelled on): printed in the compliance box under
 * the IRN details (user request), each row unless the business's e-way settings hide it.
 */
export const mapEway = (state: UnknownRecord): LabelValue[] => {
  const invoice = asRecord(state.invoice);
  const labels = asRecord(invoice.customLabels);
  const irn = asRecord(invoice.irn);
  const { eway } = complianceSettings(invoice);
  const rows: LabelValue[] = [
    ...(isOff(eway.billNumber)
      ? []
      : [
          {
            key: "ewayBillNumber",
            // "Eway Bill", as refrens.com labels it.
            label: labelOr(labels, "ewayBillNumber", "Eway Bill"),
            value: text(irn.EwbNo),
            isNum: true,
          },
        ]),
    ...(isOff(eway.billDate)
      ? []
      : [
          {
            key: "ewayBillDate",
            label: labelOr(labels, "ewayBillDate", "Eway Date"),
            value: text(irn.EwbDt),
            isUtcDate: true,
          },
        ]),
    ...(isOff(eway.billValidTillDate)
      ? []
      : [
          {
            key: "ewayValidTill",
            label: labelOr(labels, "ewayValidTill", "Eway Valid Till"),
            value: text(irn.EwbValidTill),
            isUtcDate: true,
          },
        ]),
    ...(isOff(eway.billCancelledDate)
      ? []
      : [
          {
            key: "ewayCancelled",
            label: labelOr(labels, "ewayCancelledDate", "E-Way Cancelled On"),
            value: text(irn.ewayCancelDate),
            isUtcDate: true,
          },
        ]),
  ];
  return rows.filter((row) => row.label && row.value);
};

/*
 * Refrens stores transport choices as codes ("RAIL", "OVERDIMENSIONALCARGO"); the document
 * prints their names, as Refrens does. An unknown code reads in title case ("NEW_MODE" →
 * "New Mode"); free text prints as typed.
 */
const TRANSPORT_NAMES: Record<string, string> = {
  ROAD: "Road",
  RAIL: "Rail",
  AIR: "Air",
  SHIP: "Ship",
  REGULAR: "Regular",
  OVERDIMENSIONALCARGO: "Over Dimensional Cargo",
};

export const transportName = (value: unknown): string => {
  const raw = text(value);
  if (!/^[A-Z][A-Z0-9_]*$/.test(raw)) return raw;
  return (
    TRANSPORT_NAMES[raw] ||
    raw
      .split("_")
      .filter(Boolean)
      .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
      .join(" ")
  );
};

/*
 * Transport Details in the order the form fills them and Refrens prints them (user request: no
 * reordering): Transport Mode, Transporter, Transporter ID, Distance, Challan Date, Challan
 * Number, Vehicle Type, Vehicle Number, then any extra information. Transaction Type and Sub
 * Supply Type belong to the e-way bill and are not printed here, as on Refrens.
 */
export const mapTransport = (state: UnknownRecord) => {
  const invoice = asRecord(state.invoice);
  const labels = asRecord(invoice.customLabels);
  const transport = asRecord(invoice.transportDetails);
  const transporter = asRecord(transport.transporter);

  const rows: LabelValue[] = [
    {
      key: "transportMode",
      label: labelOr(labels, "transportMode", "Transport Mode"),
      value: transportName(
        firstText(transport.transportMode, transport.transport)
      ),
    },
    {
      key: "transportName",
      // "Transporter", as Refrens prints it: the business's transportName label ("Transport")
      // is not the one Refrens uses for this line.
      label: labelOr(labels, "transporter", "Transporter"),
      value: firstText(transporter.name, transport.transporterName),
    },
    {
      key: "transporterId",
      label: labelOr(labels, "transporterId", "Transporter ID"),
      value: firstText(transporter.transporterId, transport.transporterId),
      isNum: true,
    },
    {
      key: "distance",
      label: labelOr(labels, "distance", "Distance"),
      value: text(transport.distance),
      isNum: true,
    },
    {
      key: "challanDate",
      label: labelOr(labels, "challanDate", "Challan Date"),
      value: text(transport.challanDate),
      isDate: true,
    },
    {
      key: "challanNumber",
      label: labelOr(labels, "challanNumber", "Challan Number"),
      value: text(transport.challanNumber),
      isNum: true,
    },
    {
      key: "vehicleType",
      label: labelOr(labels, "vehicleType", "Vehicle Type"),
      value: transportName(transport.vehicleType),
    },
    {
      key: "vehicleNumber",
      label: labelOr(labels, "vehicleNumber", "Vehicle Number"),
      value: text(transport.vehicleNumber),
      isNum: true,
    },
    {
      key: "transportExtraInfo",
      label: labelOr(labels, "transportExtraInfo", "Extra Information"),
      value: text(transport.extraInformation),
    },
  ]
    .filter((row) => row.label && row.value)
    .map((row) => ({
      ...row,
      // A code or figure keeps to one line; a worded entry in a number field wraps.
      isNum: Boolean(row.isDate || (row.isNum && isFigureLike(row.value))),
    }));

  // Any transport value shows the block.
  return rows.length
    ? { title: heading(labels, "transport", "Transport Details"), rows }
    : null;
};

export const mapCompliance = (state: UnknownRecord) => {
  const invoice = asRecord(state.invoice);
  const labels = asRecord(invoice.customLabels);
  const irn = asRecord(invoice.irn);
  const { einvoice } = complianceSettings(invoice);
  const isCancelled = asRecord(asRecord(state.mapped).irn).isCancelled === true;
  // The e-invoice QR: an image when the host sends one, else drawn from the IRP's signed QR
  // string (irn.SignedQRCode), as refrens.com prints it once the IRN is generated.
  const irnQr =
    firstText(invoice.qrCode, irn.qrCode) ||
    (text(irn.SignedQRCode) ? qrImage(text(irn.SignedQRCode)) : "");
  const configuration = ownerConfiguration(invoice);
  // refrens.com prints the document QR whenever the document carries one, whatever
  // enableQrCode / showQrCode say (checked on real PDFs, 2026-10-23).
  const documentQr = text(invoice.documentQr);

  const rows: LabelValue[] = [
    {
      key: "ackNo",
      label: labelOr(labels, "irnAcknowledgementNumber", "Ack No."),
      value:
        isOff(einvoice.irnAcknowledgementNumber) || isCancelled
          ? ""
          : text(irn.AckNo),
    },
    {
      key: "ackDate",
      label: labelOr(labels, "irnAcknowledgementDate", "Ack Date"),
      value:
        isOff(einvoice.irnAcknowledgementDate) || isCancelled
          ? ""
          : text(irn.AckDt),
      isUtcDate: true,
    },
    {
      key: "irnCancelled",
      label: labelOr(labels, "irnCancelledDate", "IRN Cancelled On"),
      value: isOff(einvoice.irnCancelledDate) ? "" : text(irn.CancelDate),
      isDate: true,
    },
    // The e-way bill follows the IRN details (user request).
    ...mapEway(state),
  ].filter((row) => row.value);

  return {
    // Above the item table unless the business places it below (irnPosition).
    isBelowItems:
      firstText(invoice.irnPosition, configuration.irnPosition)
        .toUpperCase()
        .replace(/[^A-Z]/g, "") === "BELOWLINEITEMS",
    showIrn: !isOff(einvoice.irnNumber),
    irnLabel: labelOr(labels, "irn", "IRN No."),
    irn: isOff(einvoice.irnNumber) ? "" : text(irn.Irn),
    rows,
    // Two to a line (Ack No. | Ack Date), like the party fields.
    rowLines: rows
      .filter((_, index) => index % 2 === 0)
      .map((_, index) => rows.slice(index * 2, index * 2 + 2)),
    qr: {
      irn: isCancelled ? "" : irnQr,
      zatca: text(invoice.zatcaQrCode),
      lhdn: text(invoice.lhdnQrCode),
      // One QR only (standing decision): the e-invoice QR while the IRN is active, otherwise
      // the document QR. documentQr arrives as text (a JSON summary of the document): draw it.
      document: irnQr && !isCancelled ? "" : qrImage(documentQr),
    },
  };
};

/* ------------------------------------------------------------------ items */

/*
 * Units. An item's unit is either its name ("PCS") or the key of a unit the business set up
 * ("1ohfdis0uax"), resolved through the business's unit configuration, whatever its shape: a
 * list of { _id | id | key | value | code | unit, name … } entries, a { key: name } map, a
 * { name: key } map, or groups of these (same rules as the Solvin template). A key that
 * resolves nowhere is never printed: the item's own unit name fields are tried, else nothing.
 */
const UNIT_IDS = ["_id", "id", "key", "value", "code", "unit"];

const unitName = (entry: unknown, raw: string): string => {
  if (!isRecord(entry)) {
    const value = text(entry);
    return value === raw ? "" : value;
  }
  return firstText(
    entry.displayName,
    entry.label,
    entry.name,
    entry.symbol,
    entry.unitName,
    entry.code,
    text(entry.value) === raw ? "" : entry.value
  );
};

const matchesUnit = (entry: unknown, raw: string): boolean =>
  isRecord(entry) && UNIT_IDS.some((key) => text(entry[key]) === raw);

const findUnit = (units: unknown, raw: string, depth: number): string => {
  if (!units || depth > 3) return "";
  if (Array.isArray(units)) {
    return (
      units
        .filter((entry) => matchesUnit(entry, raw))
        .map((entry) => unitName(entry, raw))
        .find(Boolean) || ""
    );
  }
  const map = asRecord(units);
  const direct = Object.prototype.hasOwnProperty.call(map, raw)
    ? unitName(map[raw], raw)
    : "";
  if (direct) return direct;
  return (
    Object.entries(map)
      .map(([key, entry]) => {
        if (!isRecord(entry) && !Array.isArray(entry)) {
          return text(entry) === raw && key !== raw ? key : "";
        }
        return matchesUnit(entry, raw)
          ? unitName(entry, raw)
          : findUnit(entry, raw, depth + 1);
      })
      .find(Boolean) || ""
  );
};

/* A generated key (letters and digits, 8+ long) is an id, not a name. */
const isUnitKey = (value: string): boolean =>
  value.length >= 8 && /[a-z]/i.test(value) && /\d/.test(value);

export const unitText = (invoice: UnknownRecord, item: UnknownRecord) => {
  const raw = isRecord(item.unit)
    ? firstText(
        item.unit.value,
        item.unit.code,
        item.unit.symbol,
        item.unit.name,
        item.unit.label
      )
    : text(item.unit);
  const configured = raw
    ? [
        ownerConfiguration(invoice).units,
        asRecord(asRecord(invoice.business).configuration).units,
        asRecord(asRecord(invoice.ownerBusiness).configuration).units,
        asRecord(invoice.configuration).units,
        invoice.units,
      ]
        .map((units) => findUnit(units, raw, 0))
        .find(Boolean)
    : "";
  return (
    configured ||
    firstText(item.unitName, item.uomName, item.uom) ||
    (isUnitKey(raw) ? "" : raw)
  );
};

export const batchText = (item: UnknownRecord): string =>
  [
    ...asArray(item.batchSummary).map((entry) =>
      firstText(asRecord(entry).batchName, asRecord(entry).name)
    ),
    ...asArray(item.allocations).map((entry) => {
      const allocation = asRecord(entry);
      const { batch } = allocation;
      return isRecord(batch)
        ? firstText(batch.batchName, batch.name)
        : firstText(
            asRecord(allocation.batchData).batchName,
            allocation.batchName,
            batch
          );
    }),
  ]
    // A bare batch id (24 hex characters) is never printed.
    .filter((value) => !/^[0-9a-f]{24}$/i.test(value))
    .filter((value, index, all) => value && all.indexOf(value) === index)
    .join(", ");

/*
 * The batches an item is drawn from: its allocations' batch data (a batch-tracked line
 * carries { batch: <id>, batchData: { batchName, batchCode, expiryDate, … } }), else the batch
 * itself when it came populated, then the item's own batchSummary entries. A bare batch id is
 * never one of them.
 */
const itemBatches = (item: UnknownRecord): UnknownRecord[] => [
  ...asArray(item.allocations).map((entry) => {
    const allocation = asRecord(entry);
    return {
      ...(isRecord(allocation.batch) ? allocation.batch : {}),
      ...asRecord(allocation.batchData),
    };
  }),
  ...asArray(item.batchSummary).map((entry) => {
    const record = asRecord(entry);
    return { ...asRecord(record.batch), ...record };
  }),
];

/*
 * Refrens' batch columns in the items table (the business's own columns: Batch Name, Batch
 * Code, Expiry Date, Mfg Date, Mfg Name, Mfg Batch No.): each batch's value, once each.
 */
const BATCH_FIELD_KEYS = [
  "batchName",
  "batchCode",
  "expiryDate",
  "manufacturingDate",
  "manufacturerName",
  "manufacturerBatchNumber",
];

const batchFieldText = (
  item: UnknownRecord,
  key: string,
  ownerOffset: unknown
): string =>
  itemBatches(item)
    .map((batch) => {
      const value =
        key === "batchName"
          ? pickFirst(batch.batchName, batch.name)
          : batch[key];
      if (!hasValue(value)) return "";
      return /date$/i.test(key)
        ? formatDocumentDate(value, ownerOffset)
        : text(value);
    })
    .filter((value, index, all) => value && all.indexOf(value) === index)
    .join(", ");

/*
 * An item's serial numbers (serial-tracked stock): its own list, then those of its batches,
 * each a plain value or { serialNumber | serialNo | serial | code | value | name }, once each.
 */
const serialText = (value: unknown): string => {
  if (!isRecord(value)) return text(value);
  return firstText(
    value.serialNumber,
    value.serialNo,
    value.serial,
    value.code,
    value.value,
    value.name
  );
};

const listOf = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value;
  return hasValue(value) || isRecord(value) ? [value] : [];
};

export const itemSerialNumbers = (item: UnknownRecord): string =>
  [
    ...listOf(
      pickFirst(
        item.serialNumbers,
        item.serials,
        item.inventorySerialNumbers,
        item.serialNumber,
        item.serialNo
      )
    ),
    ...asArray(item.batchSummary).flatMap((entry) => {
      const batch = asRecord(entry);
      return listOf(
        pickFirst(
          batch.serialNumbers,
          batch.serials,
          batch.inventorySerialNumbers
        )
      );
    }),
  ]
    .map(serialText)
    .filter((value, index, all) => value && all.indexOf(value) === index)
    .join(", ");

const columnKind = (column: UnknownRecord): ColumnKind => {
  const key = text(column.key);
  const semantic = text(column.semanticType).toLowerCase();
  if (key === "name") return "name";
  if (CODE_KEYS.includes(key)) return "code";
  if (key === "quantity") return "qty";
  if (key === "gstRate" || semantic === "percentage") return "percent";
  if (key === "discount") return "discount";
  if (
    MONEY_KEYS.includes(key) ||
    semantic === "currency" ||
    text(column.fxReturnType).toLowerCase() === "currency"
  ) {
    return "money";
  }
  // Cess columns and number formulas print as plain figures ("0.00", "100.00"), as
  // refrens.com prints them.
  const dataType = text(column.dataType).toLowerCase();
  return column.isCessColumn === true ||
    dataType === "number" ||
    (dataType === "formula" &&
      text(column.fxReturnType).toLowerCase() === "number")
    ? "number"
    : "text";
};

const makeColumn = (column: UnknownRecord): ItemColumn => {
  const key = text(column.key);
  const kind = columnKind(column);
  const summable =
    (["qty", "money", "discount"].includes(kind) && key !== "rate") ||
    (kind === "number" && column.summarise === true);
  return {
    key,
    label: text(column.label),
    kind,
    className: `tb-col-${key.replace(/[^A-Za-z0-9_-]/g, "")} ${
      NUMERIC_KINDS.includes(kind) || kind === "code" ? "is-fixed" : "is-text"
    }${NUMERIC_KINDS.includes(kind) ? " is-num" : ""}`,
    summable,
  };
};

const customCellValue = (item: UnknownRecord, column: ItemColumn): unknown =>
  pickFirst(
    item[column.key],
    asRecord(item.custom)[column.key],
    asRecord(
      asArray(item.customFields)
        .map(asRecord)
        .find((field) =>
          [field.key, field.name, field.label]
            .map(text)
            .some((name) => name === column.key || name === column.label)
        )
    ).value
  );

/* The discount column holds either a flat amount or `{ amount, discountType }`. */
const discountParts = (item: UnknownRecord) => {
  const { discount } = item;
  if (!isRecord(discount)) return { amount: discount, isPercent: false };
  return {
    amount: discount.amount,
    isPercent: /percent/i.test(text(discount.discountType)),
  };
};

export const columnNumber = (
  item: UnknownRecord,
  column: ItemColumn
): unknown => {
  if (column.key === "total") return pickFirst(item.total, item.subTotal);
  if (column.key === "sgst") return pickFirst(item.sgst, item.utgst);
  if (column.key === "gstRate") return pickFirst(item.gstRate, item.taxRate);
  if (column.kind === "discount") return discountParts(item).amount;
  return customCellValue(item, column);
};

const cellValue = (
  invoice: UnknownRecord,
  visibility: UnknownRecord,
  item: UnknownRecord,
  column: ItemColumn,
  ctx: FormatContext,
  mergeUnit: boolean
): string => {
  if (BATCH_FIELD_KEYS.includes(column.key)) {
    const own = customCellValue(item, column);
    return hasValue(own)
      ? text(own)
      : batchFieldText(item, column.key, invoice.ownerOffset);
  }
  const value = columnNumber(item, column);
  switch (column.kind) {
    case "code":
      if (column.key === "batch") return batchText(item);
      if (column.key === "unit") return unitText(invoice, item);
      return text(value);
    case "qty": {
      // "10 PCS": the account's choice, or the table's last-but-one width fallback.
      const unit =
        visibility.showUnitInQuantity || mergeUnit
          ? unitText(invoice, item)
          : "";
      const quantity = formatQuantity(value, ctx);
      // "1 (LDS)", as refrens.com writes a unit merged into Quantity.
      return quantity && unit ? `${quantity} (${unit})` : quantity;
    }
    case "percent":
      // A custom percentage column left empty reads "0%", as refrens.com prints it.
      return formatPercent(
        hasValue(value) || column.key === "gstRate" ? value : 0,
        ctx
      );
    case "discount":
      // A percentage discount left empty reads "0%"; a flat one as entered ("₹50"), as
      // refrens.com prints them.
      return discountParts(item).isPercent || !hasValue(value)
        ? formatPercent(hasValue(value) ? value : 0, ctx)
        : formatRate(value, ctx);
    case "money":
      // The unit price as entered ("₹15,000", "₹180.5"); the amounts with the currency sign
      // at the document's decimal places ("₹13,050.00"), as refrens.com and the design print them.
      return column.key === "rate"
        ? formatRate(value, ctx)
        : formatMoney(value, ctx);
    case "number": {
      // A custom number or formula column: grouped at the document's decimal places, no
      // currency sign, a negative with its minus ("-8.00"), as refrens.com prints them.
      const figure = formatFigure(value, ctx);
      return figure.startsWith("(") ? `-${figure.slice(1, -1)}` : figure;
    }
    default:
      return Array.isArray(value) ? value.map(text).join(", ") : text(value);
  }
};

/*
 * MSIC: the shared normalizer always drops it; refrens.com prints the column (unless hidden) on
 * quotations and delivery challans, not on invoices, proformas or sales orders (checked on
 * real test documents).
 */
const MSIC_TYPES = ["QUOTATION", "DELIVERYCHALLAN"];

const resolveColumns = (state: UnknownRecord, items: UnknownRecord[]) => {
  const invoice = asRecord(state.invoice);
  const visibility = displaySettings(state);
  const labels = asRecord(invoice.customLabels);
  // Normalization drops semanticType / isCessColumn; read them off the account's column.
  const raw = asArray(invoice.columns).map(asRecord);
  const columns = asArray(asRecord(state.mapped).columns)
    .map(asRecord)
    .filter(
      (column) =>
        text(column.key) &&
        (column.isHidden !== true ||
          (column.key === "msic" &&
            MSIC_TYPES.includes(text(invoice.billType).toUpperCase()) &&
            raw.some(
              (entry) => entry.key === "msic" && entry.isHidden !== true
            )))
    )
    .map((column) =>
      makeColumn({
        ...raw.find((entry) => entry.key === column.key),
        ...column,
      })
    );
  const has = (key: string) => columns.some((column) => column.key === key);

  // An export invoice without GST still carries the HS code: Refrens drops the HSN column
  // off GST documents, but the business's HSN column (under its own label, e.g. "HS Code")
  // prints when it is shown in Refrens and an item has a code (user, 2026-12-23).
  const hsnColumn = raw.find((entry) => entry.key === "hsn");
  if (
    !has("hsn") &&
    text(invoice.taxType).toUpperCase() !== "INDIA" &&
    hsnColumn &&
    hsnColumn.isHidden !== true &&
    items.some((item) => text(item.hsn) !== "")
  ) {
    // Where Refrens puts it on a GST invoice: before the quantity (else the rate, the amount).
    const at = ["quantity", "rate", "amount"]
      .map((key) => columns.findIndex((column) => column.key === key))
      .find((index) => index >= 0);
    columns.splice(
      at ?? columns.length,
      0,
      makeColumn({ ...hsnColumn, label: text(hsnColumn.label) || "HSN/SAC" })
    );
  }

  // Unit is not an account column: it comes from the item itself. Batches print in the
  // business's own batch columns (Batch Name, Batch Code, Expiry Date…), filled from the
  // item's batches; the template adds no Batch column of its own (it showed a batch id).
  const quantityIndex = columns.findIndex(
    (column) => column.key === "quantity"
  );
  // No item with a unit: no Unit column (as refrens.com).
  const anyUnit = items.some((item) => !item.group && unitText(invoice, item));
  if (!anyUnit && has("unit")) {
    columns.splice(
      columns.findIndex((column) => column.key === "unit"),
      1
    );
  }
  if (
    visibility.showUnitAsColumn &&
    anyUnit &&
    !has("unit") &&
    quantityIndex >= 0
  ) {
    columns.splice(
      quantityIndex + 1,
      0,
      makeColumn({ key: "unit", label: labelOr(labels, "unit", "Unit") })
    );
  }
  return columns;
};

/*
 * Item images arrive as plain URLs or as { url } / { src } objects, in an array or alone —
 * read them through the image widget's own normalizer so every shape renders.
 */
const imageList = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value])
    .map((entry) => toImageSrc(entry as ImageInput))
    .filter((src): src is string => src !== null);

/*
 * "Show thumbnail as column" puts the item's own `thumbnail` beside its name — a separate
 * field from `images[]` (the API never repeats it there), so an item without one shows none
 * rather than borrowing a gallery image.
 */
export const thumbnailOf = (item: UnknownRecord): string =>
  imageList(item.thumbnail)[0] || "";

const isRealItem = (item: UnknownRecord) =>
  item.group !== true &&
  item.isGroupItemTotalRow !== true &&
  item.isAdditionalCharge !== true;

/*
 * Table layout. Columns start at their Figma widths (node 18843:3442) and grow only when their
 * widest value needs it; Description takes the rest of the 960 px design width and keeps at
 * least 22% of the table. When it would fall below that, these fallbacks apply in order:
 * columns shrink to their content, headers wrap (after "/"), Unit merges into Qty, numbers get
 * 10% smaller. Below the table's minimum width the table scrolls inside its own box. Widths
 * are estimated from the text with bold glyph widths, which errs wide for the regular cells.
 */
/* 960 px of content less the table's own 1 px outline on each side. */
const DESIGN_TABLE_WIDTH = 958; // the 1000 px canvas less 2 × 20 px, less the table's 1 px edges (TtbTechnologies design)
/* The serial column: its "S.No." heading with 6 px either side (user, 2026-11-18: S.No., not #). */
const SERIAL_WIDTH = 44;
// The most figure columns a tablet lays out side by side under the item's name (styles.css).
const TABLET_FIGURE_COLUMNS = 8;
const MIN_DESCRIPTION_SHARE = 0.22;
const CELL_PADDING = 17; // 8 px each side and the rule (styles.css)
// The Total column is narrower: 4 px each side and the rule (user, 2027-01-02; styles.css).
const TOTAL_PADDING = 9;
const HEADER_PADDING = 13; // 6 px each side and the rule

/*
 * Advance widths of Inter Bold at 12 px (measured in Chrome). Headers, item amounts and the
 * Total row are bold, so every estimate uses them; regular figures are a little narrower.
 * Lower-case letters count as their capitals, which errs wide.
 */
const BOLD_WIDTHS: Record<string, number> = {
  "0": 8.09,
  "1": 5.18,
  "2": 7.56,
  "3": 7.74,
  "4": 8.12,
  "5": 7.46,
  "6": 7.8,
  "7": 6.98,
  "8": 7.81,
  "9": 7.8,
  A: 8.96,
  B: 7.94,
  C: 8.88,
  D: 8.67,
  E: 7.29,
  F: 7.04,
  G: 9.01,
  H: 8.96,
  I: 3.37,
  J: 7.01,
  K: 8.63,
  L: 6.79,
  M: 11.18,
  N: 9.15,
  O: 9.25,
  P: 7.78,
  Q: 9.32,
  R: 7.88,
  S: 7.86,
  T: 8.01,
  U: 8.78,
  V: 8.96,
  W: 12.45,
  X: 8.86,
  Y: 8.77,
  Z: 7.97,
  ",": 4.01,
  ".": 4.01,
  "/": 4.66,
  "-": 5.61,
  ":": 4.01,
  " ": 3.2,
  "%": 12.19,
  "(": 4.53,
  ")": 4.53,
  "&": 8.06,
};
const DEFAULT_CHAR_WIDTH = 8;

/* The text size of styles.css (--tb-font-size-text), px. */
const TEXT_SIZE = 15;
/* Carlito Bold against the Inter Bold 12 px measured above: 0.96 at 14 px, a little spare. */
const TABLE_TEXT_SCALE = (0.96 * TEXT_SIZE) / 14;

/* One-line width of a value in the table's bold text. */
const textWidth = (value: string): number =>
  Array.from(value.toUpperCase()).reduce(
    (total, char) => total + (BOLD_WIDTHS[char] ?? DEFAULT_CHAR_WIDTH),
    0
  ) * TABLE_TEXT_SCALE;

/*
 * data-col (the test hook) and the starting width of each account column: the Figma widths
 * (Unit Price 103, Qty / Unit 61, Model 78), the rest sized alike.
 */
const COLUMN_SPEC: Record<string, { col: string; width: number }> = {
  name: { col: "desc", width: 0 },
  itemCode: { col: "code", width: 78 },
  sku: { col: "code", width: 78 },
  batch: { col: "batch", width: 78 },
  hsn: { col: "hsn", width: 78 },
  quantity: { col: "qty", width: 61 },
  unit: { col: "unit", width: 61 },
  rate: { col: "rate", width: 103 },
  discount: { col: "disc", width: 78 },
  amount: { col: "tx", width: 103 },
  gstRate: { col: "gst", width: 61 },
  cgst: { col: "c", width: 93 },
  sgst: { col: "s", width: 93 },
  igst: { col: "ig", width: 103 },
  total: { col: "amt", width: 86 },
};
const CUSTOM_COLUMN_WIDTH = 78;

/* Header words, with a break opportunity after every "/" ("HSN/" + "SAC"). */
export const headerParts = (label: string): string[] =>
  label.replace(/\//g, "/\u0000").split("\u0000").filter(Boolean);

const headerWidth = (label: string): number =>
  Math.max(0, ...label.split(/\s+/).flatMap(headerParts).map(textWidth)) +
  HEADER_PADDING;

const longestWordWidth = (value: string): number =>
  Math.max(0, ...value.split(/\s+/).map(textWidth));

interface WidthInput {
  column: ItemColumn;
  values: string[];
  /* Qty's values as they print once Unit merges into it ("10 PCS"). */
  mergedValues?: string[];
}

/* The narrowest one-line width a column's content needs, at a given figure scale. */
const contentWidth = (
  { column, values }: { column: ItemColumn; values: string[] },
  scale: number
): number =>
  Math.max(
    headerWidth(column.label),
    ...values.map(
      (value) =>
        (column.kind === "text" ? longestWordWidth(value) : textWidth(value)) *
          scale +
        (column.key === "total" ? TOTAL_PADDING : CELL_PADDING)
    )
  );

export interface TableLayout {
  /* Final width per column key, in px. */
  widths: Record<string, number>;
  mergeUnit: boolean;
  smallNumbers: boolean;
  /* Description's width at the design width, and the minimum it is held to. */
  descriptionWidth: number;
  descriptionMin: number;
  /* Every column but Description, shrunk to content at full size: what print has to fit. */
  printFixedWidth: number;
}

/* A Markdown table: a row of cells over its "| --- | --- |" divider. */
export const hasMarkdownTable = (value: string): boolean =>
  /^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(\|[ \t]*:?-{3,}:?[ \t]*)+\|?[ \t]*$/m.test(
    value
  ) || /<\s*table\b/i.test(value);

/*
 * A table cell of several lines, saved with plain line breaks: its row is put back on one line,
 * the breaks as <br>, or the table would end at the first of them.
 */
export const joinTableCells = (value: string): string => {
  if (!hasMarkdownTable(value)) return value;
  const lines = value.split(/\r?\n/);
  const rows: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    let row = lines[index];
    if (/^\s*\|/.test(row) && !/\|\s*$/.test(row.slice(row.indexOf("|") + 1))) {
      // The row's end: the first later line closed by "|", before a blank line or a new row.
      let end = index + 1;
      while (
        end < lines.length &&
        lines[end].trim() &&
        !/^\s*\|\s*\S/.test(lines[end]) &&
        !/\|\s*$/.test(lines[end])
      ) {
        end += 1;
      }
      if (
        end < lines.length &&
        /\|\s*$/.test(lines[end]) &&
        !/^\s*\|\s*\S/.test(lines[end])
      ) {
        row = lines
          .slice(index, end + 1)
          .map((line) => line.trim())
          .join("<br>");
        index = end;
      }
    }
    rows.push(row);
  }
  return rows.join("\n");
};

/* A table's "| --- | --- |" divider line, of one column or more. */
const isTableDivider = (line: string): boolean =>
  line.includes("|") && /^[\s|:-]*-{2,}[\s|:-]*$/.test(line);

/* The cells of a table's line; a "\|" typed inside a cell does not end it. */
const tableCells = (line: string): string[] =>
  line
    .trim()
    .split("\\|")
    .join("\u0000")
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.split("\u0000").join("\\|"));

/* Nothing to read: white space, a line break, empty tags or an empty bold. */
const isBlankMarkdown = (value: string): boolean =>
  !value.replace(/<(?!\s*img\b)[^>]*>|&nbsp;|\*|\u200b/gi, "").trim();

/*
 * One long table saved in parts: Refrens' editor stops a table at 15 rows, so the rest of it is
 * a second table under it with its heading left empty. The empty heading and the gap go and the
 * rows carry on in the table above, one table with one heading (user, 2026-12-24). A table with
 * a heading of its own, or with text between the two, stays apart.
 */
export const joinTableParts = (value: string): string => {
  const lines = value.split(/\r?\n/);
  const out: string[] = [];
  let headingAt = -1; // where the open table's heading line stands in out
  let ended = false; // a blank line since the table's last row
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const opens =
      line.includes("|") &&
      !isTableDivider(line) &&
      isTableDivider(lines[index + 1] || "") &&
      (headingAt < 0 || ended);
    if (opens && headingAt >= 0 && tableCells(line).every(isBlankMarkdown)) {
      while (isBlankMarkdown(out[out.length - 1])) out.pop();
      // A wider part widens the table: cells past its heading's would be dropped.
      const extra = tableCells(line).length - tableCells(out[headingAt]).length;
      if (extra > 0) {
        const widen = (row: string, cell: string) =>
          `| ${[
            ...tableCells(row).map((part) => part.trim()),
            ...Array(extra).fill(cell),
          ].join(" | ")} |`;
        out[headingAt] = widen(out[headingAt], "");
        out[headingAt + 1] = widen(out[headingAt + 1], "---");
      }
      ended = false;
      index += 1; // its divider
    } else {
      if (opens) {
        headingAt = out.length;
        ended = false;
      } else if (isBlankMarkdown(line)) {
        ended = true;
      } else if (ended) {
        headingAt = -1;
      }
      // A heading with nothing to read is saved truly empty, so it prints no coloured strip
      // (styles.css), whatever the editor left in its cells.
      out.push(
        opens && tableCells(line).every(isBlankMarkdown)
          ? `|${"  |".repeat(tableCells(line).length)}`
          : line
      );
    }
  }
  return out.join("\n");
};

/* Bold saved as HTML, in Markdown. */
const markdownBold = (value: string): string =>
  value.replace(/<\s*(strong|b)\s*>([\s\S]*?)<\s*\/\s*\1\s*>/gi, "**$2**");

/*
 * An item description saved with inline HTML ("<strong>100 to 200 words</strong>") reads as
 * refrens.com renders it: the shared Markdown viewer drops the tags and their emphasis, so
 * bold, italics and line breaks become Markdown and any other tag is dropped.
 */
export const htmlToMarkdown = (value: string): string => {
  const markdown = joinTableParts(joinTableCells(value));
  if (!/<\/?[a-z][^>]*>/i.test(markdown)) return markdown;
  const inTable = hasMarkdownTable(markdown);
  return markdown
    .split("\n")
    .map((line) =>
      // A new line would end a table's row in the middle of a cell: there <br> stays.
      inTable && line.includes("|")
        ? line.replace(/<\s*br\s*\/?>/gi, "<br>")
        : line.replace(/<\s*br\s*\/?>/gi, "\n")
    )
    .join("\n")
    .replace(/<\s*(strong|b)\s*>([\s\S]*?)<\s*\/\s*\1\s*>/gi, "**$2**")
    .replace(/<\s*(em|i)\s*>([\s\S]*?)<\s*\/\s*\1\s*>/gi, "*$2*")
    .replace(/<(?!br>)\/?[a-z][^>]*>/gi, "");
};

/*
 * A table in a description stays inside the item's column, however many columns stand beside it
 * (user, 2026-12-23: it took the full width with "Show Description In Full Width" off). The
 * column is held wider for it, by the table's own columns; the others shrink to their content.
 */
const tableDescriptionShare = (columns: number): number =>
  Math.min(0.45, 0.26 + 0.04 * columns);

interface DescriptionTable {
  /* Its columns, and the width that keeps every word whole. */
  columns: number;
  words: number;
  /* The same with the first of two columns at its 58 % (styles.css). */
  even: number;
}

/* A description cell's padding and rule; and the item cell's around the table. */
const DESCRIPTION_CELL_PADDING = 13;
const DESCRIPTION_TABLE_EDGE = 10;

/* What the tables in the descriptions need, the largest of each; undefined without one. */
const descriptionTable = (
  descriptions: string[]
): DescriptionTable | undefined => {
  const tables = descriptions.filter(hasMarkdownTable).map((description) => {
    const rows = description
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("|") && !/^[|\s:-]+$/.test(line))
      .map((line) =>
        line
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((cell) => cell.replace(/\*\*|<br>/g, " ").trim())
      );
    const columns = Math.max(0, ...rows.map((cells) => cells.length));
    const widths = Array.from(
      { length: columns },
      (_, at) =>
        Math.max(
          0,
          ...rows
            // A heading alone on its row runs over the empty cells beside it (styles.css).
            .filter((cells) => cells.filter(Boolean).length > 1)
            .map((cells) => longestWordWidth(cells[at] || ""))
        ) + DESCRIPTION_CELL_PADDING
    );
    const words =
      widths.reduce((sum, width) => sum + width, 0) + DESCRIPTION_TABLE_EDGE;
    return {
      columns,
      words,
      even:
        columns === 2
          ? Math.max(widths[0] / 0.58, widths[1] / 0.42) +
            DESCRIPTION_TABLE_EDGE
          : words,
    };
  });
  if (!tables.length) return undefined;
  const most = (pick: (table: DescriptionTable) => number) =>
    Math.max(...tables.map(pick));
  return {
    columns: most((table) => table.columns),
    words: most((table) => table.words),
    even: most((table) => table.even),
  };
};

export const planTableLayout = (
  inputs: WidthInput[],
  // The tables in the descriptions, inside the item's column (descriptionTable).
  inner?: DescriptionTable
): TableLayout => {
  const fixed = inputs.filter(({ column }) => column.kind !== "name");
  const startOf = (column: ItemColumn) =>
    (COLUMN_SPEC[column.key] || { width: CUSTOM_COLUMN_WIDTH }).width;
  const minDescription = DESIGN_TABLE_WIDTH * MIN_DESCRIPTION_SHARE;

  const attempt = (shrink: boolean, mergeUnit: boolean, scale: number) => {
    const widths: Record<string, number> = {};
    fixed
      .filter(({ column }) => !(mergeUnit && column.key === "unit"))
      .forEach((input) => {
        const values =
          mergeUnit && input.mergedValues ? input.mergedValues : input.values;
        const needed = Math.ceil(
          contentWidth({ column: input.column, values }, scale)
        );
        widths[input.column.key] = shrink
          ? needed
          : Math.max(startOf(input.column), needed);
      });
    const others = Object.values(widths).reduce(
      (total, width) => total + width,
      SERIAL_WIDTH
    );
    return { widths, others, mergeUnit, smallNumbers: scale < 1 };
  };

  // The unit stays where the business put it (its own column, merged into Quantity or beside
  // the name): a crowded table shrinks to content and then to the small step, never moving it.
  const steps = [
    attempt(false, false, 1),
    attempt(true, false, 1), // shrink to content; headers already wrap after "/"
    attempt(true, false, 0.9),
  ];
  const tableMin = inner
    ? Math.max(
        DESIGN_TABLE_WIDTH * tableDescriptionShare(inner.columns),
        Math.min(inner.even, DESIGN_TABLE_WIDTH * 0.45)
      )
    : 0;
  const chosen =
    // Room for a description's table; text is never made smaller for it.
    (inner
      ? steps
          // Two columns, label | value: the other columns shrink to their content first, so the
          // values take as few lines as they can (user, 2027-01-02).
          .slice(inner.columns === 2 ? 1 : 0, 2)
          .find((step) => DESIGN_TABLE_WIDTH - step.others >= tableMin) ||
        [steps[1]].find(
          (step) => DESIGN_TABLE_WIDTH - step.others >= minDescription
        )
      : undefined) ||
    steps.find((step) => DESIGN_TABLE_WIDTH - step.others >= minDescription) ||
    steps[steps.length - 1];

  return {
    widths: chosen.widths,
    mergeUnit: chosen.mergeUnit,
    smallNumbers: chosen.smallNumbers,
    descriptionWidth: DESIGN_TABLE_WIDTH - chosen.others,
    // Content width that holds the Description cell at ≥ 22% of the table even when the
    // table must scroll (2 px spare for rounding); the cell adds its own padding and rule.
    descriptionMin:
      Math.ceil(
        (chosen.others * MIN_DESCRIPTION_SHARE) / (1 - MIN_DESCRIPTION_SHARE)
      ) +
      2 -
      CELL_PADDING,
    printFixedWidth: attempt(true, chosen.mergeUnit, 1).others,
  };
};

const NUMBER_KINDS: ColumnKind[] = [...NUMERIC_KINDS, "code"];
/* Text values up to this many characters never wrap in the item table. */
const SHORT_TEXT = 12;

const TAX_COLUMN = /^(igst|cgst|sgst|utgst|cess|vat|tax)/i;

/*
 * Group subtotals, as refrens.com prints them: a document with groups but no stored total rows
 * gets a "Sub total" row after each group's items, summing the quantity and the amounts (never
 * the taxes). Stored total rows (isGroupItemTotalRow) are used as they are.
 */
const withGroupSubtotals = (
  items: UnknownRecord[],
  columns: ItemColumn[],
  enabled: boolean
): UnknownRecord[] => {
  const hasGroups = items.some((item) => item.group === true);
  const hasTotals = items.some((item) => item.isGroupItemTotalRow === true);
  if (!enabled || !hasGroups || hasTotals) return items;
  const summed = columns.filter(
    (column) =>
      column.summable &&
      !TAX_COLUMN.test(column.key) &&
      column.kind !== "discount"
  );
  const out: UnknownRecord[] = [];
  let members: UnknownRecord[] = [];
  let open = false;
  const close = () => {
    if (open && members.length) {
      const total: UnknownRecord = {
        isGroupItemTotalRow: true,
        name: "Sub total",
        custom: {},
      };
      summed.forEach((column) => {
        const sum = members.reduce(
          (all, item) => all + toAmount(columnNumber(item, column)),
          0
        );
        total[column.key] = sum;
        asRecord(total.custom)[column.key] = sum;
      });
      out.push(total);
    }
    members = [];
  };
  items.forEach((item) => {
    if (item.group === true) {
      close();
      open = true;
    } else if (open && item.isGroupItemTotalRow !== true) {
      members.push(item);
    }
    out.push(item);
  });
  close();
  return out;
};

export const mapItemTable = (
  state: UnknownRecord,
  ctx: FormatContext,
  settings: TtbTechnologiesSettings = resolveSettings(state)
) => {
  const invoice = asRecord(state.invoice);
  const visibility = displaySettings(state);
  const labels = asRecord(invoice.customLabels);
  const listed = asArray(invoice.items)
    .map(asRecord)
    // item.hidden is never read: a quick expenditure's only item carries it, and refrens.com
    // prints it all the same.
    .filter((item) => item.isAdditionalCharge !== true);
  const realItems = listed.filter(isRealItem);
  const allColumns = resolveColumns(state, realItems);
  const items = withGroupSubtotals(listed, allColumns, settings.groupSubtotal);
  const showThumbnail =
    Boolean(visibility.showThumbnailAsColumn) &&
    realItems.some((item) => thumbnailOf(item) !== "");
  const fullWidth = settings.descriptionFullWidth;
  const { itemNameFullWidth } = settings;
  const discountsArePercent = realItems.some(
    (item) => discountParts(item).isPercent
  );

  const footerValue = (column: ItemColumn): string => {
    if (
      !column.summable ||
      (column.kind === "discount" && discountsArePercent)
    ) {
      return "";
    }
    const sum = realItems.reduce(
      (total, item) => total + toAmount(columnNumber(item, column)),
      0
    );
    return column.kind === "money" || column.kind === "discount"
      ? formatMoney(sum, ctx)
      : formatQuantity(sum, ctx);
  };
  const valuesOf = (column: ItemColumn, mergeUnit: boolean) => [
    ...realItems.map((item) =>
      cellValue(invoice, visibility, item, column, ctx, mergeUnit)
    ),
    footerValue(column),
  ];

  const unitMergeable = allColumns.some((column) => column.key === "quantity");
  const inner = fullWidth
    ? undefined
    : descriptionTable(
        realItems.map((item) => htmlToMarkdown(text(item.description)))
      );
  const layout = planTableLayout(
    allColumns.map((column) => ({
      column,
      values: valuesOf(column, false),
      // Qty as it would print once Unit merges into it (the third fallback).
      ...(column.key === "quantity" && unitMergeable
        ? { mergedValues: valuesOf(column, true) }
        : {}),
    })),
    inner
  );
  const { mergeUnit } = layout;
  const columns = allColumns.filter(
    (column) => !(mergeUnit && column.key === "unit")
  );
  const colspan = columns.length + 1;

  const header = columns.map((column) => ({
    key: column.key,
    col: (COLUMN_SPEC[column.key] || { col: column.key }).col,
    className: column.className,
    isName: column.kind === "name",
    labelParts: headerParts(column.label),
    width: column.kind === "name" ? 0 : layout.widths[column.key],
    // The same width as a share of the table, used on screen and in print alike, so the
    // columns keep the design's proportions at any paper width (user, 2026-11-13: the PDF
    // and the print must look as the design).
    share:
      column.kind === "name"
        ? 0
        : Math.round((layout.widths[column.key] / DESIGN_TABLE_WIDTH) * 1e5) /
          1e3,
  }));

  /*
   * Groups read as the design's section rows, "A. <group name>", and number their items from
   * 1 again (a group name that already carries its own letter keeps it). Without groups the
   * items number straight through.
   */
  let serial = 0;
  let itemIndex = -1;
  // Zebra position: group rows take their turn in the stripes with the items (user, 2026-10-24).
  let stripeIndex = -1;
  // Group names print as entered, as refrens.com prints them.
  const groupName = (name: string): string => name;
  const rows = items
    .filter(
      (item) => !(item.isGroupItemTotalRow === true && !settings.groupSubtotal)
    )
    .map((item) => {
      if (item.group === true) {
        serial = 0;
        stripeIndex += 1;
        // A group carries images of its own, as an item does (the line item editor's "Upload
        // Image" on a group; user, 2026-11-03, as refrens.com's TtbTechnologies template): images[] as
        // thumbnails under its name, originalImages[] in a full-width row below it.
        return {
          isGroupHeader: true,
          isStripe: stripeIndex % 2 === 0,
          name: groupName(text(item.name)),
          images: imageList(item.images),
          originalImages: imageList(item.originalImages),
          colspan,
        };
      }
      itemIndex += 1;
      stripeIndex += 1;
      const isGroupTotal = item.isGroupItemTotalRow === true;
      if (!isGroupTotal) serial += 1;
      const inlineCodes = [
        visibility.showSkuInName && item.showSku !== false && text(item.sku)
          ? `${labelOr(labels, "sku", "SKU")}: ${text(item.sku)}`
          : "",
        visibility.showInlineHsn && text(item.hsn)
          ? `${labelOr(labels, "hsn", "HSN/SAC")}: ${text(item.hsn)}`
          : "",
        visibility.showInlineClassification && text(item.classification)
          ? `${labelOr(labels, "classification", "Classification")}: ${text(
              item.classification
            )}`
          : "",
        visibility.showUnitInName && unitText(invoice, item)
          ? `${labelOr(labels, "unit", "Unit")}: ${unitText(invoice, item)}`
          : "",
        settings.serialNumbers && !isGroupTotal && itemSerialNumbers(item)
          ? `${labelOr(
              labels,
              "serialNumbers",
              "Serial No."
            )}: ${itemSerialNumbers(item)}`
          : "",
      ].filter(Boolean);
      const description = isGroupTotal
        ? ""
        : htmlToMarkdown(text(item.description));
      // images[] travel with the description, wherever it is placed. originalImages[] always
      // take a row of their own under the item, across the whole table at its full width,
      // whether or not the description is full width.
      const images = isGroupTotal ? [] : imageList(item.images);
      const originalImages = isGroupTotal ? [] : imageList(item.originalImages);
      const hasDetail = description !== "" || images.length > 0;
      // Under the item across the table only when the document asks for it ("Show Description
      // In Full Width"); a table in the description too.
      const inDetailRow = hasDetail && fullWidth;
      return {
        isItem: !isGroupTotal,
        isGroupTotal,
        itemIndex,
        // Zebra rows as refrens.com's TtbTechnologies template: the first row tinted, the second
        // white, and so on (seen on its own render, 2026-11-04); an item's name, detail and
        // image rows share its colour.
        isStripe: stripeIndex % 2 === 0,
        // "1.", as in the client's quotation (from 1 again in each group).
        serial: isGroupTotal ? "" : `${serial}.`,
        name: text(item.name),
        inlineCodes,
        description,
        images,
        originalImages,
        hasDetail,
        // Rows are vertically centred; one with a note or images reads from the top.
        isRich: hasDetail || (showThumbnail && thumbnailOf(item) !== ""),
        detailInline: hasDetail && !inDetailRow,
        detailRow: inDetailRow,
        // The full-width row keeps the serial column and spans everything after it; one holding
        // a table spans the serial column too, the table edge to edge (user rule, 2026-10-20).
        detailColspan: colspan - 1,
        detailSpansAll: inDetailRow && hasMarkdownTable(description),
        // "Item name full width": the name (and its codes) reads across the row above the
        // item's figures, the name cell below left for the description.
        nameRow: itemNameFullWidth && !isGroupTotal,
        imageRow: originalImages.length > 0,
        thumbnail: showThumbnail ? thumbnailOf(item) : "",
        // The line item itself, for the export layer (mapExportTable): HS code, quantity and
        // the inventory custom fields (bag weights).
        source: item,
        cells: columns.map((column) => {
          // A group total row only repeats its money figures.
          const value =
            isGroupTotal && !["money", "qty"].includes(column.kind)
              ? ""
              : cellValue(invoice, visibility, item, column, ctx, mergeUnit);
          // A one-word or short value in a text column (a date, a code, "BLOCK - 1") stays
          // on one line too; longer text wraps.
          const isWord =
            column.kind === "text" &&
            (/^\S+$/.test(value) || value.length <= SHORT_TEXT);
          return {
            key: column.key,
            col: (COLUMN_SPEC[column.key] || { col: column.key }).col,
            // A value with a figure in it (a date, "BLOCK - 1") never wraps, in print either.
            className: isWord
              ? `${column.className} is-word${
                  /\d/.test(value) ? " has-digits" : ""
                }`
              : column.className,
            isName: column.kind === "name",
            isNum:
              value !== "" && (NUMBER_KINDS.includes(column.kind) || isWord),
            // The column's heading beside the figure where a phone lists an item's figures.
            label: column.label,
            value,
          };
        }),
        colspan,
      };
    });

  const footerCells = columns.map((column) => {
    const value = footerValue(column);
    return {
      key: column.key,
      col: (COLUMN_SPEC[column.key] || { col: column.key }).col,
      className: column.className,
      isName: column.kind === "name",
      isNum: value !== "",
      label: column.label,
      value,
    };
  });

  return {
    columns,
    header,
    rows,
    colspan,
    showThumbnail,
    // The figure columns (every column but the item's name): a tablet lays them out in as
    // many equal tracks under the item's name (styles.css); more than TABLET_FIGURE_COLUMNS
    // cannot sit side by side there, so such a table shows its items as cards.
    figureCount: columns.filter((column) => column.kind !== "name").length,
    manyFigures:
      columns.filter((column) => column.kind !== "name").length >
      TABLET_FIGURE_COLUMNS,
    serialLabel: labelOr(labels, "serialNumber", "S.No."),
    serialWidth: SERIAL_WIDTH,
    serialShare: Math.round((SERIAL_WIDTH / DESIGN_TABLE_WIDTH) * 1e5) / 1e3,
    mergeUnit,
    smallNumbers: layout.smallNumbers,
    descriptionMin: layout.descriptionMin,
    // How a description's table fits the item's column (styles.css): its first column at its
    // content's width, not 58 %; and too narrow for whole words, broken to stay inside.
    innerAuto: Boolean(inner && layout.descriptionWidth < inner.even),
    innerTight: Boolean(inner && layout.descriptionWidth < inner.words),
    printFixedWidth: layout.printFixedWidth,
    footer: {
      show: settings.totalsRow && realItems.length > 0,
      // No customLabels key exists for the in-table summary row (see architect-template).
      label: "Total",
      labelInSerial: !columns.some((column) => column.kind === "name"),
      cells: footerCells,
    },
  };
};

/* ------------------------------------------------------------------ summaries */

/*
 * Batch Summary, Refrens' "Show Batch Summary in Invoice" (advanceOptions.showStockSummary):
 * one row per batch drawn — the document's own batchSummary (sent only for batch-tracked
 * documents with the setting on), else, when the setting is explicitly on, the items' batches.
 * Columns follow the business's batch summary config (stockSummaryConfig.batchSummaryColumns:
 * order, labels, hidden ones left out, the item's SKU and the batch's code in brackets when
 * switched on), as Refrens' own invoice prints them; without one, Item Name | Batch Name | Qty |
 * Warehouse | Mfg Name | Mfg Date | Expiry Date, a column no row fills left out. Kept in the
 * page, hidden, while switched off (data-ceres-batch-summary), like the other summaries.
 */
type BatchColumn = {
  key: string;
  label: string;
  showSku?: boolean;
  showBatchCode?: boolean;
};

const BATCH_COLUMNS: BatchColumn[] = [
  { key: "itemName", label: "Item Name", showSku: true },
  { key: "batchName", label: "Batch Name", showBatchCode: true },
  { key: "quantity", label: "Qty" },
  { key: "warehouse", label: "Warehouse" },
  { key: "manufacturerName", label: "Mfg Name" },
  { key: "manufacturingDate", label: "Mfg Date" },
  { key: "expiryDate", label: "Expiry Date" },
];

/* "Name (code)", or whichever of the two there is. */
const withCode = (name: unknown, code: unknown, show?: boolean): string => {
  const main = text(name);
  const extra = show ? text(code) : "";
  if (main && extra) return `${main} (${extra})`;
  return main || extra;
};

const batchValue = (entry: UnknownRecord, column: BatchColumn): unknown => {
  const batch = isRecord(entry.batch) ? entry.batch : {};
  if (column.key === "itemName") {
    return withCode(
      entry.itemName,
      pickFirst(entry.sku, batch.sku),
      column.showSku
    );
  }
  if (column.key === "batchName") {
    return withCode(
      pickFirst(
        entry.batchName,
        batch.batchName,
        batch.name,
        typeof entry.batch === "string" ? entry.batch : undefined
      ),
      pickFirst(entry.batchCode, batch.batchCode),
      column.showBatchCode
    );
  }
  if (column.key === "warehouse") {
    return pickFirst(
      entry.warehouseName,
      batch.warehouseName,
      isRecord(entry.warehouse) ? undefined : entry.warehouse
    );
  }
  return pickFirst(
    entry[column.key],
    batch[column.key],
    asRecord(entry.custom)[column.key],
    asRecord(batch.custom)[column.key]
  );
};

export const mapStockSummary = (
  state: UnknownRecord,
  ctx: FormatContext,
  settings: TtbTechnologiesSettings = resolveSettings(state)
) => {
  const invoice = asRecord(state.invoice);
  const labels = asRecord(invoice.customLabels);
  const advanceOptions = asRecord(state.advanceOptions);
  const explicit = optionalFlag(
    pickFirst(advanceOptions.showStockSummary, invoice.showStockSummary)
  );
  const documentRows = asArray(invoice.batchSummary).map(asRecord);
  const itemRows = (): UnknownRecord[] =>
    asArray(invoice.items)
      .map(asRecord)
      .filter(isRealItem)
      .flatMap((item) =>
        asArray(item.batchSummary)
          .map(asRecord)
          .map((batch) => ({
            ...batch,
            itemName: firstText(batch.itemName, item.name),
            sku: pickFirst(batch.sku, item.sku),
          }))
      );
  let entries = documentRows;
  if (!entries.length && explicit === true) entries = itemRows();
  if (!entries.length) return null;

  const configured: BatchColumn[] = asArray(
    pickFirst(
      asRecord(invoice.stockSummaryConfig).batchSummaryColumns,
      invoice.defaultBatchColumns
    )
  )
    .map(asRecord)
    .filter((column) => column.isHidden !== true)
    .map((column) => ({
      key: firstText(column.key, column.name),
      label: firstText(column.label, column.name, column.key),
      showSku: column.showSku === true,
      showBatchCode: column.showBatchCode === true,
    }))
    .filter((column) => column.key && column.label);
  const format = (key: string, value: unknown): string => {
    if (!hasValue(value)) return "";
    if (/date$/i.test(key))
      return formatDocumentDate(value, invoice.ownerOffset);
    if (/^(?:quantity|qty)$/i.test(key)) return formatQuantity(value, ctx);
    return text(value);
  };
  const source = configured.length ? configured : BATCH_COLUMNS;
  const rows = entries.map((entry) =>
    source.map((column) => ({
      key: column.key,
      value: format(column.key, batchValue(entry, column)),
      // Quantities and dates stay on one line; the text columns wrap when the table is tight.
      isNum: /^(?:quantity|qty)$|date$/i.test(column.key),
    }))
  );
  // The business's own columns all print, filled or not (Refrens does the same).
  const columns = source
    .map((column, index) => ({ key: column.key, label: column.label, index }))
    .filter(
      (column) =>
        configured.length || rows.some((row) => row[column.index].value)
    );
  if (!columns.length) return null;

  return {
    title: heading(labels, "batchSummary", "Batch Summary"),
    hidden: !settings.stockSummary,
    columns,
    rows: rows.map((row) => columns.map((column) => row[column.index])),
  };
};

/*
 * Payments: one table, as refrens.com prints it — Date | Mode | Amount Received | Payment
 * Account | Transaction Charge | TDS | Notes (the last three when a payment has one).
 */
/*
 * The payment widget names the modes it knows; one the API sends in another case ("CHEQUE",
 * not the widget's "Cheque") would print as the raw code. Codes are named as refrens.com
 * names them; anything else prints as given.
 */
const PAYMENT_MODE_NAMES: Record<string, string> = {
  ACCOUNT_TRANSFER: "Account Transfer",
  BANK_TRANSFER: "Account Transfer",
  CASH: "Cash Payment",
  CHEQUE: "Cheque",
  CHECK: "Cheque",
  DD: "Demand Draft",
  CREDIT_CARD: "Credit Card",
  DEBIT_CARD: "Debit Card",
  UPI: "UPI",
  WALLET: "Digital Wallet",
  PREPAID_CARD: "Prepaid Card",
  NET_BANKING: "Net Banking",
  OTHER: "Other",
};

export const paymentModeName = (value: unknown): string => {
  const raw = text(value);
  return PAYMENT_MODE_NAMES[raw.toUpperCase().replace(/[\s-]+/g, "_")] || raw;
};

export const mapPayments = (state: UnknownRecord) => {
  const invoice = asRecord(state.invoice);
  const advanceOptions = asRecord(state.advanceOptions);
  const ctx = formatContext(invoice);
  const sourcePayments = asArray(invoice.allPayments)
    .filter(Boolean)
    .map(asRecord);
  // The payment widget carries no notes; refrens.com adds a Notes column when any payment
  // has one (user report), so they come from the payments themselves.
  const showNotes = sourcePayments.some(
    (payment) => text(payment.notes) !== ""
  );
  const model = computePaymentColumns(sourcePayments, {
    businessCurrency:
      firstText(invoice.businessCurrency, asRecord(invoice.owner).currency) ||
      undefined,
    currency: text(invoice.currency) || undefined,
  });
  const rows = model.payments.map((payment, index) => [
    { label: "Date", value: payment.paymentDate, isDate: true },
    {
      label: "Mode",
      value: paymentModeName(payment.paymentMethodLabel),
      isDate: false,
    },
    {
      label: "Amount Received",
      value: formatMoney(payment.amount, ctx),
      isDate: false,
      // On a document in another currency, the amount in the business's currency under it,
      // in brackets, as refrens.com prints it: "530.580 / (₹50,378.84)".
      converted:
        model.showBizAmount && payment.amountInBizCurrencyFormatted
          ? `(${payment.amountInBizCurrencyFormatted})`
          : "",
    },
    {
      label: "Payment Account",
      value: payment.paymentAccountName,
      isDate: false,
      isText: true,
    },
    ...(model.showTransactionCharge
      ? [
          {
            label: "Transaction Charge",
            value: formatMoney(payment.transactionCharge, ctx),
            isDate: false,
          },
        ]
      : []),
    ...(model.showTds
      ? [
          {
            label: "TDS",
            value: formatMoney(payment.tds, ctx),
            isDate: false,
          },
        ]
      : []),
    ...(showNotes
      ? [
          {
            label: "Notes",
            value: text(sourcePayments[index]?.notes),
            isDate: false,
            isText: true,
          },
        ]
      : []),
  ]);
  /*
   * One table, as the payment widget and refrens.com print it (user request): the headings
   * once, a row per payment and, with more than one payment, a Total row summing the amount
   * received, the transaction charges and the TDS.
   */
  const columns = rows.length ? rows[0].map((field) => field.label) : [];
  const totalOf: Record<string, string> = {
    "Amount Received": formatMoney(model.totalAmount, ctx),
    "Transaction Charge": formatMoney(model.totalTransactionCharge, ctx),
    TDS: formatMoney(model.totalTds, ctx),
  };
  const total =
    rows.length > 1
      ? columns.map((label, index) => ({
          value: index === 0 ? "Total" : totalOf[label] || "",
        }))
      : null;
  return {
    // "Payments" over the table, as refrens.com titles it (user request).
    title: labelOr(asRecord(invoice.customLabels), "payments", "Payments"),
    columns,
    total,
    show: rows.length > 0,
    // Printed only when the document turns "Show Payments Table" on, as refrens.com does
    // (verified on 41 real invoices with payments); the host's live toggle can still show it.
    hidden: !(
      advanceOptions.showPaymentsTable === true ||
      invoice.showPaymentsTable === true
    ),
    rows,
  };
};

/* ------------------------------------------------------------------ payment */

/* Below this total refrens.com shows no UPI limit note (none seen under ₹6, all from ₹100). */
const UPI_NOTE_MIN = 10;

export const mapBank = (state: UnknownRecord) => {
  const invoice = asRecord(state.invoice);
  const visibility = displaySettings(state);
  const bank = asRecord(invoice.bankAccount);
  const labels = {
    ...asRecord(invoice.customLabels),
    ...asRecord(bank.customLabels),
  };
  const upiQr = text(asRecord(asRecord(state.mapped).qr).upi);

  // In the order and wording of Refrens' bank account form: Account Name, Account Number,
  // IFSC (with IBAN / SWIFT / Sort Code beside it), Account Type, Bank, Branch, then the rest.
  const rows: LabelValue[] = visibility.showBankAccount
    ? [
        {
          key: "accountHolderName",
          label: labelOr(labels, "accountHolderName", "Account Name"),
          value: firstText(bank.name, bank.accountHolderName),
        },
        {
          key: "accountNumber",
          label: firstText(
            labels.accountNumber,
            labels.accountNo,
            "Account Number"
          ),
          value: firstText(bank.accountNo, bank.accountNumber),
        },
        {
          key: "ifsc",
          label: firstText(labels.ifsc, labels.ifscCode, "IFSC"),
          value: firstText(bank.ifsc, bank.ifscCode),
        },
        {
          key: "iban",
          label: labelOr(labels, "iban", "IBAN"),
          value: text(bank.iban),
        },
        {
          key: "swift",
          label: firstText(labels.swiftCode, labels.swift, "SWIFT Code"),
          value: firstText(bank.swift, bank.swiftCode),
        },
        {
          key: "sortCode",
          label: labelOr(labels, "sortCode", "Sort Code"),
          value: text(bank.sortCode),
        },
        // "Savings" / "Current": shown by the design and by refrens.com's other layouts.
        {
          key: "accountType",
          label: labelOr(labels, "accountType", "Account Type"),
          value: text(bank.accountType)
            .toLowerCase()
            .replace(/\b\w/g, (letter) => letter.toUpperCase()),
        },
        {
          key: "bankName",
          label: labelOr(labels, "bankName", "Bank"),
          value: firstText(bank.bank, bank.bankName),
        },
        {
          key: "branch",
          label: labelOr(labels, "branch", "Branch"),
          value: text(bank.branch),
        },
        ...asArray(bank.customFields)
          .map(asRecord)
          .filter((field) => !isOff(asRecord(field.params).showInInvoice))
          .map((field) => ({
            key: "customField",
            label: firstText(field.label, field.name),
            value: customFieldText(field.value, field.options),
          })),
      ].filter((row) => row.label && row.value)
    : [];

  const upiId = visibility.showUpi
    ? text(asRecord(asRecord(state.mapped).upi).id)
    : "";
  const NUMERIC_BANK_ROWS = [
    "accountNumber",
    "ifsc",
    "iban",
    "swift",
    "sortCode",
  ];
  const isRupees = firstText(invoice.currency, "INR").toUpperCase() === "INR";
  const upiQrImage = isImageSource(upiQr)
    ? upiQr
    : qrImage(upiIntent(invoice, upiId));
  // A delivery challan asks for no payment: refrens.com prints no bank or UPI details on one.
  const isChallan = text(invoice.billType).toUpperCase() === "DELIVERYCHALLAN";

  return {
    show:
      !isChallan &&
      Boolean(visibility.showBankUpiSection) &&
      (rows.length > 0 || upiId !== ""),
    // With bank transfer off, the box holds UPI alone and says so.
    title:
      rows.length > 0
        ? heading(labels, "bankDetails", "Bank Details")
        : heading(labels, "upiDetails", "UPI Details"),
    rows: rows.map((row) => ({
      ...row,
      isNum: NUMERIC_BANK_ROWS.includes(row.key) && isFigureLike(row.value),
    })),
    upi: upiId
      ? {
          label: labelOr(labels, "upi", "UPI"),
          id: upiId,
          scanLabel: labelOr(labels, "scanToPay", "Scan to pay via UPI"),
          // A pre-resolved QR image as given; otherwise the platform's UPI intent, drawn here.
          // UPI pays in rupees: refrens.com draws the QR on INR documents only.
          qr: isRupees ? upiQrImage : "",
          // The daily-limit note, as refrens.com shows it: under the QR, on a document still
          // to be paid, and not for a token amount.
          note:
            isRupees &&
            text(invoice.status).toUpperCase() !== "PAID" &&
            toAmount(asRecord(invoice.finalTotal).total) >= UPI_NOTE_MIN
              ? labelOr(
                  labels,
                  "upiLimitNote",
                  "Maximum of 1 lakh can be transferred via upi in a single day"
                )
              : "",
        }
      : null,
  };
};

/*
 * The amount in words on a document in another currency, as refrens.com writes it: thousands,
 * millions and billions, the currency's own unit names ("TWELVE THOUSAND FOUR HUNDRED NINETEEN
 * DOLLARS AND FIFTY CENTS ONLY"). Rupees keep the shared Indian-system converter.
 */
const CURRENCY_UNITS: Record<string, [string, string]> = {
  USD: ["Dollars", "Cents"],
  HKD: ["Dollars", "Cents"],
  SGD: ["Dollars", "Cents"],
  AUD: ["Dollars", "Cents"],
  CAD: ["Dollars", "Cents"],
  NZD: ["Dollars", "Cents"],
  EUR: ["Euros", "Cents"],
  GBP: ["Pounds", "Pence"],
  AED: ["Dirhams", "Fils"],
  SAR: ["Riyals", "Halalas"],
  QAR: ["Riyals", "Dirhams"],
  OMR: ["Rials", "Baisa"],
  MYR: ["Ringgit", "Sen"],
  LKR: ["Rupees", "Cents"],
  NPR: ["Rupees", "Paisa"],
  KWD: ["Dinars", "Fils"],
  BHD: ["Dinars", "Fils"],
  JOD: ["Dinars", "Fils"],
  CNY: ["Yuan", "Fen"],
  CHF: ["Francs", "Centimes"],
  JPY: ["Yen", ""],
  ZAR: ["Rand", "Cents"],
  THB: ["Baht", "Satang"],
  PHP: ["Pesos", "Centavos"],
  BDT: ["Taka", "Poisha"],
  KES: ["Shillings", "Cents"],
  XOF: ["CFA Francs", ""],
};

const SMALL_WORDS = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS_WORDS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

const belowThousand = (n: number): string => {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const restWords =
    rest < 20
      ? SMALL_WORDS[rest]
      : [TENS_WORDS[Math.floor(rest / 10)], SMALL_WORDS[rest % 10]]
          .filter(Boolean)
          .join(" ");
  return [hundreds ? `${SMALL_WORDS[hundreds]} Hundred` : "", restWords]
    .filter(Boolean)
    .join(" ");
};

export const internationalWords = (whole: number): string => {
  if (whole === 0) return "Zero";
  const scales = ["", "Thousand", "Million", "Billion", "Trillion"];
  const parts: string[] = [];
  let n = Math.floor(whole);
  for (let i = 0; n > 0 && i < scales.length; i += 1) {
    const chunk = n % 1000;
    if (chunk)
      parts.unshift(
        [belowThousand(chunk), scales[i]].filter(Boolean).join(" ")
      );
    n = Math.floor(n / 1000);
  }
  return parts.join(" ");
};

/*
 * An amount in words in its own currency, to the document's decimal places (Refrens'
 * subUnitLength): 2 → cents, 3 → fils / baisa (1000 to the unit), 0 → none. The fraction is
 * never dropped: a currency whose sub-unit has no name here reads "And 25/100" (a government
 * document, user 2026-12-22; it once read "… KWD Only" for 1,500.25).
 */
// One of a unit reads singular: "One Euro", "One Penny"; fils, baisa and the like do not change.
const SINGULAR_EXCEPTIONS: Record<string, string> = {
  Pence: "Penny",
  Fils: "Fils",
};
const currencyUnitName = (name: string, count: number): string => {
  if (count !== 1) return name;
  return SINGULAR_EXCEPTIONS[name] ?? name.replace(/s$/, "");
};

export const foreignAmountInWords = (
  amount: number,
  currency: string,
  digits = 2
): string => {
  if (!Number.isFinite(amount)) return "";
  const [major, minor] = CURRENCY_UNITS[currency] || [currency, ""];
  const places = Number.isInteger(digits) && digits >= 0 ? digits : 2;
  const scale = 10 ** places;
  const units = Math.round(Math.abs(amount) * scale);
  const whole = Math.floor(units / scale);
  const fraction = units % scale;
  const fractionWords = minor
    ? `${internationalWords(fraction)} ${currencyUnitName(minor, fraction)}`
    : `${String(fraction).padStart(places, "0")}/${scale}`;
  const minorPart = fraction ? ` And ${fractionWords}` : "";
  const majorName = CURRENCY_UNITS[currency]
    ? currencyUnitName(major, whole)
    : major;
  return `${internationalWords(whole)} ${majorName}${minorPart} Only`;
};

export const mapWords = (
  state: UnknownRecord,
  settings: TtbTechnologiesSettings = resolveSettings(state)
) => {
  const invoice = asRecord(state.invoice);
  const labels = asRecord(invoice.customLabels);
  if (!totalsShown(state)) return null;

  const stored = text(labels.totalInWordsValue);
  // Rupees by the shared Indian-system converter; another currency in its own units, as
  // refrens.com writes it ("… DOLLARS AND FIFTY CENTS ONLY").
  const currency = firstText(invoice.currency, "INR").toUpperCase();
  const computed =
    currency === "INR"
      ? amountInWords(toAmount(asRecord(invoice.finalTotal).total))
      : foreignAmountInWords(
          toAmount(asRecord(invoice.finalTotal).total),
          currency,
          moneyDigits(invoice)
        );
  // Every word capitalised, as Refrens' own TtbTechnologies template writes the amount ("Nine Lakh …
  // Rupees And Sixty Four Paise Only", its real PDF of MMS/IN/26-27/082); the label is
  // editable and keeps its own case.
  const value = (stored || computed)
    .toLowerCase()
    .replace(
      /(^|[\s(/-])(\p{L})/gu,
      (_, lead: string, letter: string) => lead + letter.toUpperCase()
    );
  // Switched off, the line stays in the page, hidden, as the Subtotal widget keeps it, so
  // the host's live toggle (data-ceres-total-in-words) can bring it back. A document with
  // more decimal places than the currency (3) still shows it, in rupees and paise (user request).
  return value
    ? {
        label: labelOr(labels, "totalInWords", "Total (in words)"),
        value,
        hiddenBySetting: !settings.totalInWords,
      }
    : null;
};

/* ------------------------------------------------------------------ totals */

/* Rows whose value is free text, not money — never strip anything from these. */
const isTextRow = (row: SubtotalRow): boolean =>
  row.key === "conversionRate" || row.key.startsWith("extra:");

/* Each row's kind; "EarlyPay Discount" as refrens.com spells it. */
const plainRow = (row: SubtotalRow) => {
  const label = row.label.replace(/^Early Pay Discount/i, "EarlyPay Discount");
  return isTextRow(row)
    ? { ...row, label, isNum: false, isGrand: false }
    : { ...row, label, isNum: true, isGrand: row.key === "total" };
};

/*
 * The totals block: the shared Subtotal widget decides every row, label, figure (with the
 * currency symbol) and visibility rule, at the document's decimal places. No Round Off row:
 * refrens.com prints none, the rounding is already in the total.
 */

/*
 * "Show Applied Exchange Rate" (the document settings' checkbox
 * advanceOptions.showExchangeRateOnPdf): on a document in another currency than the
 * business's, the Subtotal widget adds the business-currency figure under every amount and a
 * Conversion Rate row whatever the setting. They print only when it is on; off or unset,
 * neither does, as on refrens.com.
 */
export const showsExchangeRate = (state: UnknownRecord): boolean => {
  const invoice = asRecord(state.invoice);
  const sources = [
    asRecord(state.advanceOptions),
    asRecord(invoice.advanceOptions),
    invoice,
  ];
  const keys = [
    "showExchangeRateOnPdf",
    "showAppliedExchangeRate",
    "showExchangeRate",
  ];
  const found = sources
    .flatMap((source) => keys.map((key) => source[key]))
    .find((value) => [true, false, "true", "false"].includes(value as never));
  return found === true || found === "true";
};

/* The totals rows with the business-currency figures and the Conversion Rate row taken out. */
const withoutExchange = <T extends SubtotalRow>(row: T): T => ({
  ...row,
  converted: null,
  extra: row.extra ? { ...row.extra, converted: null } : row.extra,
});

export const mapTotals = (
  state: UnknownRecord,
  settings: TtbTechnologiesSettings = resolveSettings(state)
) => {
  const invoice = asRecord(state.invoice);
  const advanceOptions = asRecord(invoice.advanceOptions);
  // Tax rows as refrens.com prints them: the document's own tax view (one "CGST" row unless the
  // business breaks taxes up by rate).
  const model = computeSubtotalRows(
    {
      ...invoice,
      subUnitLength: moneyDigits(invoice),
      advanceOptions,
    },
    {
      columns: asRecord(state.mapped).columns,
      businessCurrency: invoice.businessCurrency,
      businessLocale: invoice.businessLocale,
    }
  );
  const ctx = formatContext(invoice);
  // "BGN 1 = ₹57.22": the unit side stays a whole 1, whatever the decimal places.
  // Its label reads "Applied Exchange Rate" (user, 2026-11-13; the default for every new
  // template), unless the business named the row itself.
  const unitRate = (row: SubtotalRow): SubtotalRow =>
    row.key === "conversionRate"
      ? {
          ...row,
          label:
            row.label === "Conversion Rate"
              ? "Applied Exchange Rate"
              : row.label,
          value: row.value.replace(
            /^.*? = /,
            `${formatCurrency(
              1,
              ctx.currency,
              ctx.locale,
              undefined,
              ctx.symbol || undefined
            )} = `
          ),
        }
      : row;
  // A tax row reads the business's own column wording ("Tax (10%)" for a column it named
  // "Tax"), as refrens.com prints it.
  const columnLabels = new Map(
    asArray(invoice.columns)
      .map(asRecord)
      .map((column) => [text(column.key), text(column.label)] as const)
  );
  const withColumnWord = (row: SubtotalRow): SubtotalRow => {
    const key = row.key.split(":")[0];
    const own = ["igst", "cgst", "sgst", "utgst"].includes(key)
      ? columnLabels.get(key) || ""
      : "";
    return own && own.toUpperCase() === "TAX"
      ? { ...row, label: row.label.replace(/^(IGST|CGST|SGST|UTGST)\b/i, own) }
      : row;
  };
  const exchange = showsExchangeRate(state);
  const exchangeRow = <T extends SubtotalRow>(row: T): T =>
    exchange ? row : withoutExchange(row);
  return {
    hidden: model.hidden,
    hideTaxes: model.hideTaxes,
    main: model.groups.main
      .filter((row) => exchange || row.key !== "conversionRate")
      .map(unitRate)
      // "Discount", as refrens.com prints it (the widget writes "Discount(10%)").
      .map((row) =>
        row.key === "discount"
          ? { ...row, label: row.label.replace(/\s*\([^)]*%\)\s*$/, "") }
          : row
      )
      .map(withColumnWord)
      .map(exchangeRow)
      .map(plainRow),
    extra: model.groups.extra.map(exchangeRow).map(plainRow),
    // "Show balance due" off drops the Balance Due row; what was paid still prints.
    due: model.groups.due
      .filter((row) => settings.dueAmount || row.key !== "dueAmount")
      .map(exchangeRow)
      .map(plainRow),
  };
};

/* ------------------------------------------------------------------ footer */

const fileName = (url: string): string => {
  const last = url.split("?")[0].split("/").pop() as string;
  try {
    return decodeURIComponent(last) || url;
  } catch {
    return last;
  }
};

/*
 * Notes, block by block (the paragraphs, lists and tables between blank lines; a fenced code
 * block stays whole): each prints as a row of its own (template.hbs tb-notes), so a long note
 * breaks across pages between blocks and each page's piece closes at its foot. One row split
 * inside carried no closing rule in Chrome 122 (the PDF service's), 2026-11-18.
 */
/*
 * A notes block that only names what follows (a heading, or a line wholly bold, like
 * "**Components Warranty**"): it stays on the page of the block after it (user, 2026-11-19:
 * the label was left at a page's foot, its table on the next page).
 */
export const isLeadBlock = (block: unknown): boolean => {
  const line = text(block).trim();
  if (!line || line.includes("\n")) return false;
  return (
    /^#{1,6}\s+\S/.test(line) ||
    /^(\*\*|__)[^*_]+(\*\*|__):?$/.test(line) ||
    /^<(strong|b)>[^<]+<\/(strong|b)>:?$/i.test(line)
  );
};

export const markdownBlocks = (source: string): string[] => {
  const blocks: string[] = [];
  let current: string[] = [];
  let fenced = false;
  source
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .forEach((line) => {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
      if (!fenced && line.trim() === "") {
        if (current.length) blocks.push(current.join("\n"));
        current = [];
        return;
      }
      current.push(line);
    });
  if (current.length) blocks.push(current.join("\n"));
  return blocks.length ? blocks : [source];
};

export const mapNotes = (state: UnknownRecord) => {
  const invoice = asRecord(state.invoice);
  const labels = asRecord(invoice.customLabels);
  const notesHidden =
    invoice.hideNotes === true ||
    [
      invoice.notesShowInInvoice,
      invoice.showNotesInInvoice,
      invoice.showNotes,
    ].some(isOff);
  const notes = notesHidden
    ? ""
    : markdownBold(joinTableParts(joinTableCells(text(invoice.notes))));

  const terms = asArray(invoice.terms)
    .map(asRecord)
    .map((group) => ({
      title: firstText(group.label, labels.terms, "Terms and Conditions"),
      items: asArray(group.terms).map(text).filter(Boolean),
    }))
    .filter((group) => group.items.length > 0);

  const attachments = asArray(invoice.attachments)
    .map((entry) =>
      isRecord(entry) ? firstText(entry.url, entry.link) : text(entry)
    )
    .filter(Boolean)
    .map((url) => ({ url, name: fileName(url) }));

  const notesBlock = notes
    ? {
        title: heading(labels, "notes", "Notes"),
        body: notes,
        blocks: markdownBlocks(notes),
      }
    : null;
  const attachmentsBlock = attachments.length
    ? {
        title: heading(labels, "attachment", "Attachments"),
        files: attachments,
      }
    : null;

  return { terms, notes: notesBlock, attachments: attachmentsBlock };
};

export const mapSignature = (state: UnknownRecord) => {
  const invoice = asRecord(state.invoice);
  const labels = asRecord(invoice.customLabels);
  const isDigital = text(invoice.signatureMethod).toUpperCase() === "DIGITAL";
  const request = asRecord(invoice.documentSignatureRequest);
  const isSigned = text(request.status).toUpperCase() === "SIGNED";
  const signer = asRecord(asArray(request.signers)[0]);

  const image = isDigital ? "" : text(invoice.signature);
  return {
    // The block prints only for a signature the document has — an image, or a digital
    // signing request (user rule); without one there is no "For … / Authorised Signatory".
    show: image !== "" || isDigital,
    hasMark: image !== "" || isDigital,
    image,
    awaitingDigital: isDigital && !isSigned,
    signedDigital: isDigital && isSigned,
    signerName: text(signer.signerName),
    verifyUrl: text(asRecord(invoice.share).pdf),
    label: heading(labels, "signature", "Authorized Signatory"),
  };
};

/*
 * The document's Contact Details (invoice.contact), worded as refrens.com closes a document:
 * "For any enquiry, reach out via email at …, call on …". Only with an email or a phone; each
 * phrase is the business's own label when set (customLabels contact / contactEmail /
 * contactPhone).
 */
export const mapDocumentContact = (state: UnknownRecord) => {
  const invoice = asRecord(state.invoice);
  const labels = asRecord(invoice.customLabels);
  const contact = asRecord(invoice.contact);
  const email = text(contact.email);
  const phone = text(contact.phone);
  return email || phone
    ? {
        lead: labelOr(labels, "contact", "For any enquiry, reach out via"),
        emailLabel: labelOr(labels, "contactEmail", "email at"),
        phoneLabel: labelOr(labels, "contactPhone", "call on"),
        email,
        phone,
      }
    : null;
};

/* ------------------------------------------------------------------ view */

/*
 * Print and PDF print at true size (design-to-template §4a): no page-fit zoom, so 13 px text
 * prints at 13 px. The page is the paper width less the browser's default 1 cm margins
 * (A4: 718 px; the document has no padding of its own); it depends only on the format, never on the
 * window, because the PDF service renders in a window narrower than its page.
 *
 * zoomSize is the print size picked in Lydia (0.8 smaller … 1.2 larger). The page prints zoomed
 * by it (the renderer's html zoom, or the template's own at 0.8 and when unset), which narrows
 * the page in CSS px. textScale scales text only.
 *
 * Nothing shrinks to fit the paper: every text, the item table's included, prints at the
 * print size, and a table too wide for the page is cut off at its edge; landscape gives it
 * room (user, 2026-11-01, replacing the whole-document fit of 2026-10-31).
 */
const PAPER_WIDTH_MM: Record<string, number> = {
  a3: 297,
  a4: 210,
  a5: 148,
  letter: 215.9,
  legal: 215.9,
  // Refrens' sixth paper size (11 × 17 in): unknown formats fell back to A4, so a Tabloid page
  // printed an A4-wide column (real PDF, proforma A00012, 1 Nov 2026).
  tabloid: 279.4,
};

const positiveNumber = (value: unknown): number | undefined => {
  const parsed = hasValue(value) ? Number(text(value)) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

const compactDecimal = (value: number): string =>
  String(Number(value.toFixed(4)));

/* Paper heights, for a landscape page (its width is the paper's height). */
const PAPER_HEIGHT_MM: Record<string, number> = {
  a3: 420,
  a4: 297,
  a5: 210,
  letter: 279.4,
  legal: 355.6,
  tabloid: 431.8,
};

/*
 * Print at the screen's size (user, 2026-11-02: like the E-commerce template; Refrens' own 75 %
 * read too small), zoomed by the text scale alone: Smaller 0.8 (Refrens' default, also when
 * unset), Small 0.9, Normal 1, Large 1.1, Larger 1.2, each at its own size (user, 2026-11-02:
 * "the smaller text scale is equal to normal, there is no difference"; 0.8 and 0.9 printed as
 * 1). Refrens' renderer zooms <html> by it except at 0.8 and when unset (src/main/commonUtils.ts),
 * so the template draws that zoom itself then (ownPrintZoom, template.hbs).
 */
/*
 * TtbTechnologies prints at Refrens' own 75 % (user, 2026-11-19: "make this template dense as the
 * existing TtbTechnologies template"; Refrens' native TtbTechnologies prints 12 px text at 6.8 pt): the
 * text scale multiplies it as before.
 */
const PRINT_BASE_SCALE = 0.75;
export const printScaleFor = (): number => PRINT_BASE_SCALE;

export const mapPrint = (state: UnknownRecord) => {
  const pdfOptions = asRecord(state.pdfOptions);
  const format = text(pdfOptions.format).toLowerCase();
  const landscape = optionalFlag(pdfOptions.landscape) === true;
  const paperMm = landscape
    ? PAPER_HEIGHT_MM[format] ?? PAPER_HEIGHT_MM.a4
    : PAPER_WIDTH_MM[format] ?? PAPER_WIDTH_MM.a4;
  const rendererZoom = positiveNumber(pdfOptions.zoomSize) ?? 0.8;
  const rawZoom = Number(text(pdfOptions.zoomSize));
  const ownPrintZoom =
    !hasValue(pdfOptions.zoomSize) ||
    !Number.isFinite(rawZoom) ||
    rawZoom <= 0 ||
    rawZoom === 0.8
      ? compactDecimal(rendererZoom)
      : undefined;
  /*
   * The printable width in the document's own pixels, which caps the page in print
   * (styles.css): Refrens' PDF service lays the page out in a window wider than the paper
   * before it prints, and a table fitted there was clipped on the page (user report). Side
   * margins are xMargins centimetres (1 when unset; 0 is a real setting, edge to edge). The
   * page's margins stay their size in the PDF whatever the print zoom, so the zoom divides
   * the width between them (measured 2026-10-23: subtracting the margins after the zoom ran
   * the page into the margins at 0.9 and left them wider at 1.1 and 1.2); 4 px kept back for
   * rounding. Side margins are Refrens' own: xMargins steps of 30 px of the paper at either side
   * (Narrow 0.5 is the default, also when unset; 0 is a real setting, edge to edge), never
   * centimetres (they printed a quarter wider than Refrens', user rule 2026-11-02).
   */
  const marginSetting = hasValue(pdfOptions.xMargins)
    ? Number(text(pdfOptions.xMargins))
    : NaN;
  const sideMarginPx =
    (Number.isFinite(marginSetting) && marginSetting >= 0
      ? marginSetting
      : 0.5) * MARGIN_STEP_PX;
  // The printable width at zoom 1 (syncPrintWidths divides it by a print zoom set later).
  const printableBase = (marginPx: number) =>
    (paperMm / 25.4) * 96 - 2 * marginPx;
  const printableWidth = (marginPx: number) =>
    Math.floor(printableBase(marginPx) / rendererZoom - 4);
  // The PDF service's margins grow with a print zoom above 1 (Chrome scales them): at 1.2 with
  // wide margins the page's right edge was cut off by 9 pt (2026-12-23). The page keeps clear
  // of the grown margins, centred whether they grow or not.
  const printWidth = printableWidth(sideMarginPx * Math.max(1, rendererZoom));
  // The page's height in a browser's own print (its 1 cm margins), for the measurement made
  // before it prints, in the window's height otherwise (prepareBrowserPrint).
  const paperHeightMm = landscape
    ? PAPER_WIDTH_MM[format] ?? PAPER_WIDTH_MM.a4
    : PAPER_HEIGHT_MM[format] ?? PAPER_HEIGHT_MM.a4;
  const browserPrintHeight = Math.floor(
    ((paperHeightMm / 25.4) * 96 - (2 * 96) / 2.54) / rendererZoom
  );
  // A browser's own print (Lydia's print button, Ctrl+P) takes the document's side margins too
  // (applyBrowserPrintPage: an @page rule outside the PDF service; user, 2026-11-02: it kept the
  // browser's 1 cm whatever the setting).
  const browserPrintWidth = printableWidth(sideMarginPx);
  const rawScale =
    positiveNumber(pdfOptions.textScale) ?? positiveNumber(pdfOptions.scale);
  // A percentage (110) or a ratio (1.1); kept readable either way.
  const ratio =
    rawScale !== undefined && rawScale > 2 ? rawScale / 100 : rawScale;
  const textScale = Math.min(2, Math.max(0.3, ratio ?? 1));
  return {
    textScale: compactDecimal(textScale),
    printScale: compactDecimal(printScaleFor()),
    ownPrintZoom,
    printWidth,
    browserPrintWidth,
    browserPrintHeight,
    printBase: compactDecimal(printableBase(sideMarginPx)),
    browserPrintBase: compactDecimal(printableBase(sideMarginPx)),
    // The side margins in cm, for a browser's own print (applyBrowserPrintPage).
    // In px of the paper (applyBrowserPrintPage).
    sideMargin: compactDecimal(sideMarginPx),
    // The paper's width in px, as printed (placeStampRoom).
    paperWidth: compactDecimal((paperMm / 25.4) * 96),
    // And its height, for a browser's own print (stretchItemTable).
    paperHeight: compactDecimal((paperHeightMm / 25.4) * 96),
    // The document's own paper and orientation for a browser's own print (applyBrowserPrintPage):
    // an A5 or landscape document printed on whatever the print dialog had (2026-12-23).
    pageSize: `${compactDecimal(paperMm)}mm ${compactDecimal(paperHeightMm)}mm`,
    // The document's decimal places, for the summaries' amount in words (respellTaxWords).
    moneyDigits: moneyDigits(asRecord(state.invoice)),
    /*
     * The printed item table runs down to the foot of the page it ends on, always (user,
     * 2026-11-04: "stretch ke baare me kitna batana padega", as the E-commerce and TtbTechnologies
     * Manufacturing templates): neither the business's "Stretch invoice & quotation tables"
     * (owner.configuration.experimental.stretchInvoiceTable) nor the document's own
     * (pdfOptions.fullHeightTable) changes it. Every document type. Not a Long PDF (one page as
     * tall as its content, stretchItemTable). The preview fills its A4 sheet as before.
     */
    stretchTable: true,
  };
};

/*
 * Refrens' own defaults the shared normalizer reads differently, applied before it:
 * a document that never chose how units print (advanceOptions.unitColumn unset) shows them
 * in their own Unit column, as refrens.com does (verified on 124 real documents); the
 * normalizer would merge them into Quantity.
 */
export const withRefrensDefaults = <T>(payload: T): T => {
  const root = asRecord(payload);
  const wrapped = isRecord(root.invoice);
  const invoice = wrapped ? asRecord(root.invoice) : root;
  // Refrens' PDF service reads a sales order from /salesorders/<id>, where bankAccount is only
  // the account's id and the account itself is bankAccountDetails: the bank details went
  // missing from real sales-order PDFs (inventoryinc A00009, 1 Nov 2026).
  const bankDetails = asRecord(invoice.bankAccountDetails);
  if (!isRecord(invoice.bankAccount) && Object.keys(bankDetails).length > 0) {
    const withBank = { ...invoice, bankAccount: bankDetails };
    return withRefrensDefaults(
      (wrapped ? { ...root, invoice: withBank } : withBank) as T
    );
  }
  const options = asRecord(invoice.advanceOptions);
  const chosen = [
    "unitColumn",
    "unitDisplay",
    "showUnit",
    "showUnitInName",
    "showUnitInQuantity",
    "showUnitAsColumn",
    "showUnitColumn",
  ].some((key) => options[key] !== undefined && options[key] !== null);
  const fixed = {
    ...invoice,
    ...(chosen
      ? {}
      : { advanceOptions: { ...options, unitColumn: "SEPARATE_COLUMN" } }),
  };
  return (wrapped ? { ...root, invoice: fixed } : fixed) as T;
};

/*
 * An Indian GST document's tax columns are CGST, SGST and IGST (or the business's custom label
 * for them). A document can carry another country's tax name on its saved igst column — "PPN",
 * "VAT", left over from an earlier tax-name setting — and the shared widgets would print it
 * (column label before the fallback word). On taxType INDIA the template puts the GST word
 * back on such a column before anything reads it (user report: "PPN" instead of IGST), so the
 * item table, the totals and the HSN / tax summaries agree. A rename of the column the
 * business made itself ("Tax Amount") stays; other tax types keep their own word.
 */
const GST_COLUMN_WORDS: Record<string, string> = {
  igst: "IGST",
  cgst: "CGST",
  sgst: "SGST",
};

/*
 * Other tax systems' names, which only a stale tax-name setting puts on an Indian document's
 * tax column. A business's own rename of the column ("Tax Amount") is kept.
 */
const FOREIGN_TAX_NAMES = [
  "PPN",
  "VAT",
  "SST",
  "TAX",
  "SALES TAX",
  "HST",
  "PST",
  "QST",
  "IVA",
  "TVA",
  "MWST",
  "KDV",
  "ITBIS",
  "ICMS",
];

export const withGstColumnLabels = <T>(payload: T): T => {
  const root = asRecord(payload);
  const wrapped = isRecord(root.invoice);
  const invoice = wrapped ? asRecord(root.invoice) : root;
  if (text(invoice.taxType).toUpperCase() !== "INDIA") return payload;
  const labels = asRecord(invoice.customLabels);
  const columns = asArray(invoice.columns).map((entry) => {
    const column = asRecord(entry);
    const key = text(column.key);
    const label = text(column.label);
    const word = GST_COLUMN_WORDS[key];
    // refrens.com keeps the business's own "Tax" wording on the column (and its totals row);
    // only another tax system's name ("PPN", "VAT") reads IGST / CGST / SGST.
    if (
      word &&
      label.toUpperCase() !== "TAX" &&
      FOREIGN_TAX_NAMES.includes(label.toUpperCase())
    ) {
      return { ...column, label: firstText(labels[key], word) };
    }
    // The rate column: "PPN Rate" / "VAT %" read "GST Rate" / "GST %".
    const lead = FOREIGN_TAX_NAMES.find((name) =>
      label.toUpperCase().startsWith(`${name} `)
    );
    if (key === "gstRate" && lead) {
      // refrens.com keeps the business's own "Tax Rate" wording, in capitals ("TAX Rate").
      const taxWord = lead === "TAX" ? "TAX" : "GST";
      return {
        ...column,
        label: firstText(
          labels.gstRate,
          `${taxWord}${label.slice(lead.length)}`
        ),
      };
    }
    return entry;
  });
  const fixed = { ...invoice, columns };
  return (wrapped ? { ...root, invoice: fixed } : fixed) as T;
};

/*
 * The template's data mapper, before the shared normalizer: a host that wraps the document
 * ({ invoice, template }) may send the template settings (pdfOptions, primaryColor, fonts,
 * script…) beside the invoice instead of on it; the normalizer keeps only invoice.template,
 * so they are merged onto it here (the document's own values win).
 */
export const withTemplateSettings = <T>(payload: T): T => {
  const root = asRecord(payload);
  if (!isRecord(root.invoice) || !isRecord(root.template)) return payload;
  const invoice = asRecord(root.invoice);
  const own = asRecord(invoice.template);
  const host = asRecord(root.template);
  return {
    ...root,
    invoice: {
      ...invoice,
      template: {
        ...host,
        ...own,
        pdfOptions: {
          ...asRecord(host.pdfOptions),
          ...asRecord(own.pdfOptions),
        },
      },
    },
  } as T;
};

/* A party's identifier lines as one flat list: the design prints them one per line. */
const partyFields = (party: ReturnType<typeof mapParty>) =>
  party ? party.lines.reduce((all, line) => all.concat(line), []) : [];

/*
 * The status tag as refrens.com shows it on each kind of document (checked on 360 real
 * documents): invoices, proformas and debit notes "Paid" / "Part Paid" (nothing while unpaid);
 * challans, purchase orders and quotations "Created", or "<Type> Sent" / "<Type> Seen" once
 * emailed (reminders.views: an opened email is Seen); credit notes "Issued" (none once
 * overdue), "Partially Utilised", "Redeemed"; sales orders none; any document "Draft" or
 * "Canceled" ("Cancelled" on a quotation). Checked on 465 real documents. Colours: the status
 * widget's.
 */
const SENT_TYPE_NAMES: Record<string, string> = {
  DELIVERYCHALLAN: "Delivery Challan",
  PURCHASEORDER: "Purchase Order",
  QUOTATION: "Quotation",
};
export const statusTag = (
  invoice: UnknownRecord
): { text: string; color: string } | null => {
  const type = text(invoice.billType).toUpperCase();
  const status = text(invoice.status).toUpperCase();
  if (status === "DRAFT") return { text: "Draft", color: "devider" };
  if (status === "CANCELED" || status === "CANCELLED") {
    return {
      text: type === "QUOTATION" ? "Cancelled" : "Canceled",
      color: "danger",
    };
  }
  if (["INVOICE", "PROFORMAINV", "DEBITNOTE"].includes(type)) {
    if (status === "PAID") return { text: "Paid", color: "success" };
    if (status === "PARTIAL" || status === "PARTIALLY_PAID") {
      return { text: "Part Paid", color: "info" };
    }
    return null;
  }
  if (SENT_TYPE_NAMES[type]) {
    // A purchase order goes to its vendor: refrens.com marks it sent once the vendor send has
    // recipients (vendorReminder), with no client email views (seen on a real purchase order).
    const vendor = asRecord(invoice.vendorReminder);
    const emails = [
      ...asArray(asRecord(invoice.reminders).views),
      ...asArray(vendor.views),
    ].map(asRecord);
    if (emails.some((email) => Number(email.open) > 0)) {
      return { text: `${SENT_TYPE_NAMES[type]} Seen`, color: "success" };
    }
    if (
      emails.length ||
      (type === "PURCHASEORDER" && asArray(vendor.recipients).length > 0)
    ) {
      return { text: `${SENT_TYPE_NAMES[type]} Sent`, color: "info" };
    }
    return { text: "Created", color: "info" };
  }
  if (type === "CREDITNOTE") {
    const credit = text(invoice.creditNoteStatus).toUpperCase();
    if (credit === "PARTIAL") {
      return { text: "Partially Utilised", color: "info" };
    }
    if (credit === "REDEEMED") return { text: "Redeemed", color: "success" };
    if (credit === "ISSUED" && optionalFlag(invoice.isOverdue) !== true) {
      return { text: "Issued", color: "info" };
    }
  }
  return null;
};

/*
 * The E-Invoice / E-Way Bill card's title (Figma "Eway Bill Details"): the e-invoice's while an
 * IRN prints, else the e-way bill's; a card holding only a QR has none.
 */
const complianceTitle = (
  labels: UnknownRecord,
  compliance: ReturnType<typeof mapCompliance>
): string => {
  const hasIrn =
    (compliance.showIrn && compliance.irn !== "") ||
    compliance.rows.some((row) => /^(ack|irn)/i.test(row.key));
  if (hasIrn) return heading(labels, "eInvoiceDetails", "E-Invoice Details");
  return compliance.rows.length
    ? heading(labels, "ewayBillDetails", "Eway Bill Details")
    : "";
};

const qrInDetails = (invoice: UnknownRecord): boolean => {
  const placement = text(
    asRecord(ownerConfiguration(invoice).experimental).qrCodePlacement
  ).toUpperCase();
  return placement === "" || placement === "IN_DOCUMENT_DETAILS";
};

const statusInPrint = (invoice: UnknownRecord, tag: string): boolean =>
  !SENT_TYPE_NAMES[text(invoice.billType).toUpperCase()] ||
  ["Draft", "Canceled", "Cancelled"].includes(tag);

/*
 * The document's E-commerce Operator (GST), after the dates as refrens.com prints it:
 * "E-commerce Operator  test (24AAAAA0000A1Z5)", the GSTIN in brackets when there is one.
 */
const mapEcommerceOperator = (invoice: UnknownRecord) => {
  const operator = asRecord(invoice.ecommerceOperator);
  const name = text(operator.name);
  if (!name) return [];
  const gstin = text(operator.gstin);
  return [
    {
      key: "ecommerceOperator",
      label: labelOr(
        asRecord(invoice.customLabels),
        "ecommerceOperator",
        "E-commerce Operator"
      ),
      value: gstin ? `${name} (${gstin})` : name,
      isDate: false,
      isNum: false,
    },
  ];
};

/*
 * Billed To and Shipped To are one box, "Billed To & Shipped To", when they name the same
 * party at the same address (Refrens' native TtbTechnologies template, user 2026-11-19): same name
 * and address (case and spacing ignored), and no field both carry (by label) differs. A field only the
 * shipping address carries (a phone, say) still prints in the merged box.
 */
const sameText = (a: unknown, b: unknown) =>
  text(a).replace(/\s+/g, " ").trim().toLowerCase() ===
  text(b).replace(/\s+/g, " ").trim().toLowerCase();
export const mergeSameParties = <
  P extends {
    name: string;
    address: string;
    fields: Array<Record<string, unknown>>;
  }
>(
  billed: P | null,
  shipped: P | null
): Array<Record<string, unknown>> | null => {
  if (!billed || !shipped) return null;
  if (!sameText(billed.name, shipped.name)) return null;
  if (!sameText(billed.address, shipped.address)) return null;
  const byKey = new Map(
    billed.fields.map((field) => [text(field.label).toLowerCase(), field])
  );
  const differs = shipped.fields.some((field) => {
    const own = byKey.get(text(field.label).toLowerCase());
    return Boolean(own) && !sameText(own?.value, field.value);
  });
  if (differs) return null;
  const extra = shipped.fields.filter(
    (field) => !byKey.has(text(field.label).toLowerCase())
  );
  return [...billed.fields, ...extra];
};

const buildBaseView = (root: unknown) => {
  const state = asRecord(root);
  const invoice = asRecord(state.invoice);
  const visibility = displaySettings(state);
  const labels = asRecord(invoice.customLabels);
  const ctx = formatContext(invoice);
  const seller = mapParty(
    invoice,
    invoice.billedBy,
    heading(labels, "billedBy", "Billed By")
  );
  const logo = firstText(invoice.logo, asRecord(invoice.billedBy).logo);

  const settings = mapSettings(state);
  const options = resolveSettings(state);
  const withFields = (party: ReturnType<typeof mapParty>) =>
    party ? { ...party, fields: partyFields(party) } : null;
  const shippedFrom = visibility.shippedFrom
    ? withFields(
        mapParty(
          invoice,
          invoice.shippedFrom,
          heading(labels, "shippedFrom", "Shipped From"),
          true
        )
      )
    : null;
  const shippedTo = visibility.shippedTo
    ? withFields(
        mapParty(
          invoice,
          invoice.shippedTo,
          heading(labels, "shippedTo", "Shipped To"),
          true
        )
      )
    : null;
  const supply = mapSupply(state);
  // Transport Details is a card of its own (Figma), beside the E-Invoice / E-Way Bill card.
  const transport = mapTransport(state);
  const meta = [...mapMeta(state, []), ...mapEcommerceOperator(invoice)];
  const notes = mapNotes(state);
  const terms = options.terms ? notes.terms : [];
  const additional = mapAdditionalInfo(state, ctx);
  // Billed By | Billed To, side by side (Figma).
  const parties = [
    seller ? { ...withFields(seller), role: "billed-by" } : null,
    withFields(
      mapParty(
        invoice,
        invoice.billedTo,
        heading(labels, "billedTo", "Billed To")
      )
    ),
  ]
    .filter(Boolean)
    .map((party, index) =>
      index === 1 || !seller ? { ...party, role: "billed-to" } : party
    );
  const billedToParty =
    (parties.find((party) => asRecord(party).role === "billed-to") as
      | (NonNullable<ReturnType<typeof withFields>> & { role: string })
      | undefined) || null;
  const mergedFields = mergeSameParties(billedToParty, shippedTo);
  // One "Billed To & Shipped To" box when both name the same party at the same address.
  const buyer = billedToParty
    ? {
        ...billedToParty,
        // Always "Billed To & Shipped To" when merged, whatever the business calls Billed To
        // (user, 2026-11-19: "Quotation For & Shipped To" → "Billed To & Shipped To").
        title: mergedFields ? "Billed To & Shipped To" : billedToParty.title,
        fields: (mergedFields || billedToParty.fields) as Array<
          Record<string, unknown>
        >,
        isMerged: Boolean(mergedFields),
      }
    : null;
  const shipTo =
    shippedTo && !mergedFields
      ? { ...shippedTo, role: "shipped-to", isShippedTo: true }
      : null;
  const table = mapItemTable(state, ctx, options);
  const totals = mapTotals(state, options);
  const bank = mapBank(state);
  const compliance = mapCompliance(state);
  const hasCompliance = Boolean(
    (compliance.showIrn && compliance.irn) ||
      compliance.rows.length ||
      compliance.qr.irn ||
      compliance.qr.zatca ||
      compliance.qr.lhdn
  );
  const status = statusTag(invoice);
  const print = mapPrint(state);
  return {
    brand: { name: seller ? seller.name : "", logo },
    title: firstText(invoice.invoiceTitle),
    subtitle: text(invoice.invoiceSubTitle),
    copy: firstText(invoice.copy),
    // The status tag as refrens.com shows it for the document type (statusTag). Its PDFs
    // print every tag but a challan's, purchase order's or quotation's "Created" / "… Sent" /
    // "… Seen" (checked on real PDFs of each type, 2026-10-23).
    status: status
      ? { ...status, inPrint: statusInPrint(invoice, status.text) }
      : null,
    theme: settings.theme,
    meta,
    documentQr: compliance.qr.document,
    // refrens.com puts the document QR under the document details unless the business places
    // it elsewhere (owner.configuration.experimental.qrCodePlacement).
    qrInDetails: qrInDetails(invoice),
    hasBrandRow: Boolean(logo) || !qrInDetails(invoice),
    compliance: {
      ...compliance,
      title: complianceTitle(labels, compliance),
      // The IRN / e-way bill box before the items shows while it has a line (its QR prints in
      // the header).
      hasText: Boolean(
        (compliance.showIrn && compliance.irn) || compliance.rows.length
      ),
      // The box's two halves (design): the e-invoice lines | the e-way bill lines.
      irnRows: compliance.rows.filter((row) => !/^eway/i.test(row.key)),
      ewayRows: compliance.rows.filter((row) => /^eway/i.test(row.key)),
      hasIrnSide: Boolean(
        (compliance.showIrn && compliance.irn) ||
          compliance.rows.some((row) => !/^eway/i.test(row.key))
      ),
    },
    hasCompliance,

    parties,
    // The band (TtbTechnologies design): the seller beside the logo, Billed To on the right.
    seller:
      parties.find((party) => asRecord(party).role === "billed-by") || null,
    buyer,
    // The band's details strip: the document details, then what is due.
    details: meta,
    // Country / Place of Supply print under Shipped To (fixed decision, all templates); in the
    // document details only when the document has no Shipped To.
    supplyInShipping: shippedTo !== null,
    // A table whose columns cannot fit the printed width at the design's 12 px cell padding
    // prints with 6 px (text keeps its size; tables never shrink, user rule 2026-11-01).
    printTight: table.printFixedWidth + 160 > print.printWidth,
    // The details strip shows while it has a detail, the supply cells or the document QR's
    // place (kept for the host's live QR).
    hasDetailsRow:
      meta.length > 0 || supply.show || Boolean(compliance.qr.document),
    // Shipped From in the left column, Shipped To in the right one, whichever is present.
    dispatchParties: [
      shippedFrom ? { ...shippedFrom, role: "shipped-from", column: 1 } : null,
      shippedTo
        ? { ...shippedTo, role: "shipped-to", column: 2, isShippedTo: true }
        : null,
    ].filter(Boolean),
    // Shipped To beside Billed To, Shipped From beside Transport Details (design).
    shipTo,
    shipFrom: shippedFrom ? { ...shippedFrom, role: "shipped-from" } : null,
    hasShipping: shippedFrom !== null || shippedTo !== null,
    // The Shipped From | Shipped To | Transport row shows while it has one of them.
    hasLogistics: shippedFrom !== null || Boolean(transport),
    // Country / Place of Supply in a row of their own just above the items, as refrens.com's
    // default layout prints them, with or without a Shipped To (user, 2026-10-23).
    supply: supply.show ? supply : null,
    transport,
    table,
    descriptionFullWidth: options.descriptionFullWidth,
    bank,
    totals: {
      ...totals,
      // One list in the side column: the totals, the grand total between its rules, then
      // what was paid and what is due.
      rows: [
        ...totals.main,
        ...totals.extra.map((row) => ({
          ...row,
          isExtra: true,
          emphasis: "normal",
        })),
        ...totals.due,
      ],
    },
    words: mapWords(state, options),
    terms,
    notes: notes.notes,
    additional,
    attachments: notes.attachments,
    // Terms on the left of the bank (template.hbs is-solo otherwise); attachments are a part
    // of their own after the notes (Refrens' own TtbTechnologies, 2026-11-19).
    hasBottomLines: terms.length > 0,
    /*
     * The summaries render whenever there is data, hidden while their setting is off, so the
     * host's live toggles (data-ceres-hsn-summary / -tax-summary / -payment-table) can show
     * them without a re-render.
     */
    hsn: {
      hidden: !visibility.showHsnSummary,
      title: heading(labels, "hsnSummary", "HSN Summary"),
    },
    taxSummary: {
      hidden: !visibility.showTaxTable,
      title: heading(labels, "taxSummary", "Tax Summary"),
    },
    stock: mapStockSummary(state, ctx, options),
    payments: mapPayments(state),
    enquiry: mapDocumentContact(state),
    signature: mapSignature(state),
    // The letterhead footer repeats at the foot of every printed page unless the document
    // asks for it on the last page only (pdfOptions.footerOnLastPage).
    // Pageless PDF is one page as tall as the content: letterhead and footer once each.
    footerEveryPage: !visibility.footerOnLastPage && !options.pageless,
    // Refrens' PDF service draws that every-page footer itself, unless "Hide footer" turns
    // its footer off (only the "electronically generated" line is meant): the template then
    // draws the letterhead footer in the PDF too.
    // A Long PDF (Pageless) too: the service stamps them at the top and foot of its one page,
    // and the template's own copies printed them twice (user, 2026-11-02).
    serviceFooter:
      !visibility.footerOnLastPage &&
      ![
        asRecord(state.pdfOptions).hideFooter,
        asRecord(state.template).hideFooter,
        invoice.hideFooter,
      ].some((value) => optionalFlag(value) === true),
    /*
     * "This is an electronically generated document, no signature is required." Refrens' PDF
     * service prints it at the foot of every page of an unsigned document, in its own page
     * footer; with the footer on the last page only it leaves that footer out for a custom
     * template, the line with it (user, 2026-11-03), while its own templates keep the line on
     * every page. The template prints it then, in the PDF's pages (not a Long PDF, where the
     * service still prints it); "Hide footer" drops it, as it does Refrens' own.
     */
    // Refrens' PDF service prints "This is an electronically generated document…" itself on
    // an unsigned document; the template never prints its own (it printed twice, user
    // 2026-11-05).
    ownSignatureNote: false,
    // The letterhead repeats at the top of every printed page unless the document asks for
    // it on the first page only (pdfOptions.letterHeadOnFirstPage).
    letterheadEveryPage: !visibility.letterHeadOnFirstPage && !options.pageless,
    // The service stamps the letterhead itself unless it is for the first page only.
    serviceLetterhead: !visibility.letterHeadOnFirstPage,
    pageless: options.pageless,
    print,
    script: mapScript(state),
  };
};

/* ------------------------------------------------------------------ TTB layout */

/*
 * The client's quotation (three-page sample, 2026-12-23). Everything printed is a Refrens
 * field, matched to its place in the sample, under the name Refrens gives it: the sample's own
 * captions ("Ph", "GSTN", "SL NO") are not used (user, 2026-12-23).
 */

/* "25/11/2026": the sample's date, in the business's own offset (formatDocumentDate). */
export const formatSlashDate = (value: unknown, offset?: unknown): string => {
  const shown = formatDocumentDate(value, offset);
  const match = /^([A-Z][a-z]{2}) (\d{2}), (\d{4})$/.exec(shown);
  return match
    ? `${match[2]}/${String(MONTHS.indexOf(match[1]) + 1).padStart(2, "0")}/${
        match[3]
      }`
    : shown;
};

/*
 * On a purchase order or an expenditure Refrens keeps the vendor in Billed By and this
 * business in Billed To; the letterhead is always this business's.
 */
export const isPurchaseSide = (invoice: UnknownRecord): boolean =>
  text(invoice.billType).toUpperCase() === "PURCHASEORDER" ||
  invoice.isExpenditure === true;

type PartyRow = {
  key: string;
  label: string;
  value: string;
  isDate?: boolean;
  isNum?: boolean;
  isEmail?: boolean;
  isToken?: boolean;
  attr?: string;
  isHidden?: boolean;
};

/* A label typed with its own colon ("PORT OF LOADING:") prints without it. */
const withoutColon = <T extends { label: string }>(row: T): T => ({
  ...row,
  label: row.label.replace(/\s*:\s*$/, ""),
});

const PHONE_LABEL =
  /\b(ph|phone|mobile|mob|tel|telephone|contact no|whatsapp)\b/i;
const WEBSITE_LABEL = /\b(web|website|web site|url)\b/i;
const WEBSITE_VALUE = /^(https?:\/\/|www\.)\S+$/i;
const SIGNATORY_LABEL =
  /\b(signatory|signed by|proprietor|partner|director)\b/i;

/*
 * TTB's own website and email, for the strip under the header when the document carries none
 * (user, 2027-01-02). The document's own always win; another business never gets these.
 */
const TTB_NAME = /\bttb\b/i;
const TTB_WEBSITE = "www.ttbtechnologies.org";
const TTB_EMAIL = "info@ttbtechnologies.co.in";

/*
 * The letterhead: name, address, every phone on one line, the tax numbers and the business's
 * other fields on the next, the website and the email in the band. The website, IEC, further
 * phone numbers and the signatory's name are the business's custom fields, told by label.
 */
export const mapLetterhead = (invoice: UnknownRecord) => {
  const own = asRecord(
    isPurchaseSide(invoice) ? invoice.billedTo : invoice.billedBy
  );
  const party = mapParty(invoice, own, "");
  if (!party) return null;
  const rest = party.lines
    .reduce((all, line) => all.concat(line), [])
    .map(withoutColon)
    .filter(
      (row) =>
        !party.ids.some(
          (id) => id.label === row.label && id.value === row.value
        ) && !party.contacts.some((contact) => contact.value === row.value)
    );
  const isWebsite = (row: { label: string; value: string }) =>
    WEBSITE_LABEL.test(row.label) || WEBSITE_VALUE.test(row.value);
  const isSignatory = (row: { label: string }) =>
    SIGNATORY_LABEL.test(row.label);
  const isPhone = (row: { label: string; value: string }) =>
    PHONE_LABEL.test(row.label) && /\d{5}/.test(row.value.replace(/\s/g, ""));
  const website = rest.find(isWebsite);
  const signatory = rest.find((row) => !isWebsite(row) && isSignatory(row));
  const phones = rest.filter(
    (row) => row !== website && row !== signatory && isPhone(row)
  );
  const contact = (key: string) =>
    party.contacts.find((row) => row.key === key)?.value || "";
  const isTtb = TTB_NAME.test(party.name);
  // Each number under its field's own name; those that share one stand together.
  const phoneFields: Array<{ label: string; value: string }> = [];
  [...party.contacts.filter((row) => row.key === "phone"), ...phones].forEach(
    ({ label, value }) => {
      const same = phoneFields.find((field) => field.label === label);
      if (same) same.value += ` / ${value}`;
      else phoneFields.push({ label, value });
    }
  );
  return {
    name: party.name,
    address: party.address,
    // One list, three to a row, read left to right (user, 2026-12-23): the phones, the tax
    // numbers, then the business's other fields.
    fields: [
      ...phoneFields.map((row) => ({ ...row, isDate: false })),
      ...party.ids.map(({ label, value }) => ({ label, value, isDate: false })),
      ...rest
        .filter(
          (row) => row !== website && row !== signatory && !phones.includes(row)
        )
        .map(({ label, value, isDate }) => ({ label, value, isDate })),
    ].map((row) => ({ ...row, noWrap: row.isDate || row.value.length <= 20 })),
    website: website
      ? website.value.replace(/^https?:\/\//i, "")
      : (isTtb && TTB_WEBSITE) || "",
    email: contact("email") || (isTtb && TTB_EMAIL) || "",
    signatory: signatory ? signatory.value : "",
  };
};

/* The client's rows under the document number: name, address, phone, tax numbers, the rest. */
export const mapClientRows = (invoice: UnknownRecord): PartyRow[] => {
  const purchase = isPurchaseSide(invoice);
  const party = mapParty(
    invoice,
    purchase ? invoice.billedBy : invoice.billedTo,
    ""
  );
  if (!party) return [];
  const who = purchase ? "Vendor" : "Client";
  const known = new Set([
    ...party.ids.map((row) => row.value),
    ...party.contacts.map((row) => row.value),
  ]);
  const contactRow = (key: string): PartyRow[] =>
    party.contacts
      .filter((row) => row.key === key)
      .map((row) => ({
        key,
        label: row.label,
        value: row.value,
        isNum: row.isNum,
        isEmail: key === "email",
      }));
  return [
    { key: "clientName", label: `${who} Name`, value: party.name },
    { key: "clientAddress", label: `${who} Address`, value: party.address },
    ...contactRow("phone"),
    ...party.ids.map((row) => ({
      key: row.key,
      label: row.label,
      value: row.value,
      isNum: true,
    })),
    ...contactRow("email"),
    ...party.lines
      .reduce((all, line) => all.concat(line), [])
      .filter((row) => !known.has(row.value))
      .map((row) => ({
        key: "clientField",
        label: row.label,
        value: row.value,
        isDate: row.isDate,
        isNum: row.noWrap,
        isToken: row.isToken,
      })),
  ].filter((row) => row.value);
};

/*
 * A term with points of its own ("WARRANTY :" and its ticked lines): the lines after the first
 * that start with a mark (✓ • - *), or a term made of such a line alone, which goes under the
 * term before it. Everything else prints as typed, line breaks kept.
 */
const POINT = /^\s*(?:[✓✔☑•●▪➢➤·]|[-–*](?=\s))\s*/;

export const mapTermItems = (terms: string[]) => {
  const items: Array<{ text: string; points: string[]; isStripe: boolean }> =
    [];
  terms.forEach((term) => {
    const lead: string[] = [];
    const points: string[] = [];
    term.split(/\r?\n/).forEach((line) => {
      if (!line.trim()) return;
      if (POINT.test(line)) points.push(line.replace(POINT, "").trim());
      else if (points.length) points[points.length - 1] += ` ${line.trim()}`;
      else lead.push(line.trim());
    });
    const last = items[items.length - 1];
    if (!lead.length && last) {
      last.points.push(...points);
      return;
    }
    items.push({
      text: lead.join("\n"),
      points,
      isStripe: items.length % 2 === 0,
    });
  });
  return items.map((item) => ({
    ...item,
    isLead: item.points.length > 0 && item.text !== "",
  }));
};

/*
 * A size typed with asterisks ("2450*536*1316") keeps them: in Markdown they would read as
 * italics and vanish.
 */
export const prepareSpecification = (description: string): string =>
  description.replace(/(\d\s?)\*(?=\s?\d)/g, "$1\\*");

/*
 * A plain field's text in parts, what the business made bold ("**…**" or <b>) apart: bold
 * prints red wherever it is typed (user, 2026-12-23; styles.css).
 */
export const boldParts = (
  value: unknown
): Array<{ text: string; bold: boolean }> =>
  markdownBold(text(value))
    .split(/(\*\*(?=\S)[\s\S]*?\S\*\*)/)
    .filter(Boolean)
    .map((part) => {
      const match = /^\*\*([\s\S]+)\*\*$/.exec(part);
      return match
        ? { text: match[1], bold: true }
        : { text: part, bold: false };
    });

// invoiceType says how the document is taxed (INVOICE / BOS), whatever its kind.
const isQuotation = (invoice: UnknownRecord): boolean =>
  text(invoice.billType).toUpperCase() === "QUOTATION";

const BANK_LEAD = ["accountHolderName", "accountNumber"];
const TAX_KEYS = ["igst", "cgst", "sgst", "utgst", "cess", "vat", "tax"];

/*
 * TTB's supply statement under the totals, on its quotations and invoices whose Notes are empty
 * (user, 2027-01-02): the wording is fixed, the amount and its words are the document's own
 * total. It goes in as the document's notes, so the notes' settings and bold red apply to it.
 */
const STATEMENT_TITLE = "TRANSPORTATION EXTRA AS APPLICABLE : FOB GUWAHATI";

const statementAmount = (invoice: UnknownRecord, total: number): string => {
  const { currency, locale, digits, symbol } = formatContext(invoice);
  if (currency.toUpperCase() !== "INR") {
    return formatCurrency(total, currency, locale, digits, symbol);
  }
  const whole = Math.round(total * 100) % 100 === 0;
  const figure = total.toLocaleString("en-IN", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
  return `Rs. ${figure}${whole ? "/-" : ""}`;
};

const withSupplyStatement = (state: UnknownRecord): UnknownRecord => {
  const invoice = asRecord(state.invoice);
  const total = toAmount(asRecord(invoice.finalTotal).total);
  if (
    text(invoice.notes) ||
    !["QUOTATION", "INVOICE"].includes(text(invoice.billType).toUpperCase()) ||
    isPurchaseSide(invoice) ||
    !TTB_NAME.test(text(asRecord(invoice.billedBy).name)) ||
    !(total > 0)
  ) {
    return state;
  }
  const words = mapWords(state)?.value.replace(/ Rupees(?= Only$)/, "");
  if (!words) return state; // the totals are hidden: no amount anywhere
  return {
    ...state,
    invoice: {
      ...invoice,
      notes:
        "We agree to supply the above goods in accordance with the technical specifications " +
        `for a total contract price of **${statementAmount(
          invoice,
          total
        )}** ` +
        `(Amount in figures) **${words} (amount in words)** within the period specified in ` +
        "the Invitation for Quotations.",
      customLabels: {
        ...asRecord(invoice.customLabels),
        notes: STATEMENT_TITLE,
      },
    },
  };
};

export const buildTtbTechnologiesView = (root: unknown) => {
  const state = withSupplyStatement(asRecord(root));
  const base = buildBaseView(state);
  const invoice = asRecord(state.invoice);
  const labels = asRecord(invoice.customLabels);
  const visibility = displaySettings(state);
  const quotation = isQuotation(invoice);
  const letterhead = mapLetterhead(invoice);

  /* The details table: number | date, the client, then every other document detail. */
  const details = base.details as PartyRow[];
  const detail = (key: string) => details.find((row) => row.key === key);
  const number = detail("expenseNumber") || detail("invoiceNumber");
  const date = detail("invoiceDate");
  const supplyRows = (base.supply?.rows || []) as unknown as PartyRow[];
  // Country / Place of Supply under Shipped To (fixed decision), here without one.
  const withFields = (party: ReturnType<typeof mapParty>) =>
    party ? { ...party, fields: partyFields(party).map(withoutColon) } : null;
  const shipTo = visibility.shippedTo
    ? withFields(
        mapParty(
          invoice,
          invoice.shippedTo,
          text(labels.shippedTo) || "Shipped To",
          true
        )
      )
    : null;
  const rows = [
    ...mapClientRows(invoice),
    ...details.filter((row) => row !== number && row !== date),
  ].map(withoutColon);

  /* Items: the specification tables, then the TOTAL row. */
  const totalRows = base.totals.rows as Array<Record<string, unknown>>;
  const grand = totalRows.find((row) => row.isGrand === true);
  const { footer } = base.table;
  const lastFigure = [...footer.cells]
    .reverse()
    .find((cell) => cell.key === "total" || cell.key === "amount");
  /*
   * The sample closes the items on one TOTAL row and prints no totals under it. That holds on a
   * quotation whose grand total is exactly the sum of the Total column (Refrens' own figure
   * checks it): no discount, charge, rounding or payment line would be lost. Otherwise the
   * totals print in full under the table.
   */
  const plain =
    quotation &&
    Boolean(grand && lastFigure && lastFigure.isNum) &&
    !base.totals.hidden &&
    totalRows.every(
      (row) =>
        row.isGrand === true ||
        row.isTaxRow === true ||
        ["subTotal", "subtotal", "amount", "taxableAmount"].includes(
          text(row.key)
        )
    ) &&
    !grand?.converted &&
    lastFigure?.value === grand?.value &&
    (!totalRows.some((row) => row.isTaxRow === true) ||
      base.table.header.some((cell) =>
        TAX_KEYS.includes(cell.key.toLowerCase())
      ));
  const table = {
    ...base.table,
    rows: base.table.rows.map((row) => {
      const item = row as Record<string, unknown>;
      return typeof item.description === "string" && item.description
        ? { ...item, description: prepareSpecification(item.description) }
        : item;
    }),
    footer: {
      ...footer,
      show: footer.show || plain,
      isGrand: plain,
      // The sample's TOTAL row carries the quantity and the total only.
      cells: plain
        ? footer.cells.map((cell) =>
            cell.key === "quantity" || cell === lastFigure
              ? cell
              : { ...cell, value: "", isNum: false }
          )
        : footer.cells,
    },
  };

  /* The notes under the business's own Notes label, or TTB's statement (withSupplyStatement). */
  const { words, notes } = base;

  return {
    ...base,
    letterhead,
    // No document prints its title or subtitle (user, 2026-12-23): the first row names it
    // ("Quotation No", "Invoice No"). A quotation prints no status tag either; on the
    // others it stands beside the date.
    title: "",
    subtitle: "",
    status: quotation ? null : base.status,
    number: number
      ? withoutColon({ label: number.label, value: number.value })
      : null,
    date: date ? withoutColon({ label: date.label, value: date.value }) : null,
    rows,
    supplyRows: shipTo ? [] : supplyRows,
    supplyHidden: Boolean(base.supply?.hidden),
    shipping: {
      show: Boolean(shipTo || base.shipFrom || base.transport),
      from: base.shipFrom,
      to: shipTo,
      supply: shipTo ? supplyRows : [],
      transport: base.transport,
    },
    table,
    totals: { ...base.totals, inTable: plain },
    words,
    statement: notes
      ? {
          title: notes.title || text(labels.notes) || "Notes",
          blocks: notes.blocks,
        }
      : null,
    terms: base.terms.map((group) => ({
      title: group.title,
      items: mapTermItems(group.items),
    })),
    signatory: {
      business: letterhead ? letterhead.name : "",
      person: letterhead ? letterhead.signatory : "",
    },
    // Bank before IFSC and branch, as in the sample; the other rows keep Refrens' order.
    bank: {
      ...base.bank,
      rows: [
        ...base.bank.rows.filter((row) => BANK_LEAD.includes(row.key)),
        ...base.bank.rows.filter((row) => row.key === "bankName"),
        ...base.bank.rows.filter(
          (row) => !BANK_LEAD.includes(row.key) && row.key !== "bankName"
        ),
      ],
    },
    hasClosing: base.bank.show || base.signature.show,
  };
};

interface HelperRegistry {
  registerHelper: (
    name: string,
    helper: (...args: unknown[]) => unknown
  ) => void;
}

export const registerTtbTechnologiesHelpers = (
  HB: HelperRegistry | undefined
): void => {
  if (!HB) return;
  HB.registerHelper("tbView", (root: unknown) =>
    buildTtbTechnologiesView(root)
  );
  HB.registerHelper("tbParts", (value: unknown) => boldParts(value));
  HB.registerHelper("tbLeadBlock", (block: unknown) => isLeadBlock(block));
  // `{{tbDate value offset}}` — Handlebars appends its options object, so only a string or
  // number second argument is an offset.
  HB.registerHelper("tbDate", (value: unknown, offset: unknown) =>
    formatSlashDate(
      value,
      typeof offset === "string" || typeof offset === "number"
        ? offset
        : undefined
    )
  );
};

/* ------------------------------------------------------------------ business logo */

/* ------------------------------------------------------------------ failed images */

/*
 * An image that fails to load (an expired or private link) prints nothing: not the browser's
 * broken-image mark, not its alt text (user rule). Load events do not bubble, so the listener
 * sits on the document's capture phase, ahead of every render.
 */
/*
 * Text on the theme colour stays readable when Lydia's colour picker changes the colour live (it
 * sets --primary-color on <html>, no re-render): a light colour (white, yellow) takes ink text on
 * the band and grand total and ink headings and table rules on the paper, as at render
 * (mapSettings onAccent / accentText); any other colour takes white on it and itself on paper.
 */
const INK_ON_LIGHT = "#22272f";
export const syncThemeContrast = (root: ParentNode = document): void => {
  root.querySelectorAll<HTMLElement>(".tb-doc").forEach((doc) => {
    const accent = getComputedStyle(doc).getPropertyValue("--tb-accent").trim();
    if (!accent) return;
    const probe = document.createElement("i");
    probe.style.color = accent;
    probe.style.display = "none";
    doc.appendChild(probe);
    const rgb = (getComputedStyle(probe).color.match(/[\d.]+/g) || []).map(
      Number
    );
    probe.remove();
    if (rgb.length < 3) return;
    const lum = rgb
      .slice(0, 3)
      .map((value) => value / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const light = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2] > 0.5;
    doc.style.setProperty("--tb-on-accent", light ? INK_ON_LIGHT : "#ffffff");
    if (light) doc.style.setProperty("--tb-accent-text", INK_ON_LIGHT);
    else doc.style.removeProperty("--tb-accent-text");
  });
};

export const registerTtbTechnologiesThemeContrast = (): void => {
  if (typeof window === "undefined" || typeof MutationObserver === "undefined")
    return;
  const registry = window as unknown as { tbThemeRegistered?: boolean };
  if (registry.tbThemeRegistered) return;
  registry.tbThemeRegistered = true;
  let queued = false;
  const run = () => {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      syncThemeContrast();
    }, 0);
  };
  // The live colour (the renderer writes --primary-color into <html>'s style).
  new MutationObserver(run).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["style"],
  });
  // A (re-)rendered document.
  const start = () =>
    new MutationObserver((records) => {
      if (
        records.some((r) =>
          Array.from(r.addedNodes).some(
            (n) =>
              n instanceof Element &&
              (n.matches(".tb-doc") || !!n.querySelector(".tb-doc"))
          )
        )
      )
        run();
    }).observe(document.body, { childList: true, subtree: true });
  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start);
};

export const registerTtbTechnologiesImages = (): void => {
  const state = window as typeof window & { tbImagesRegistered?: boolean };
  if (state.tbImagesRegistered || typeof document === "undefined") return;
  state.tbImagesRegistered = true;
  document.addEventListener(
    "error",
    (event) => {
      const { target } = event;
      if (target instanceof HTMLImageElement && target.closest(".tb-doc")) {
        target.classList.add("is-broken");
      }
    },
    true
  );
};

/* ------------------------------------------------------------------ print: footer on the page edge */

/*
 * Footer on the last page only (pdfOptions.footerOnLastPage): on paper it ends on the bottom
 * edge of the last page, not under the last line of content (user request). CSS cannot reach
 * the last page's foot, and a page box (@page) would break Lydia's Pageless PDF, so once the
 * print layout is in place the template measures where that page ends and gives the footer
 * the space above it. The footer on every page is fixed to each page's foot by CSS instead.
 *
 * Print layout stacks the pages' content areas, so a forced page break shows where the
 * current page ends; a second one gives the page height. Sizes are read as laid out (with
 * the renderer's print zoom) and written back in the footer's own pixels.
 */
export interface FooterPlacement {
  /* Where the page holding the end of the content ends, and how tall a page is. */
  pageEnd: number;
  pageHeight: number;
  footerTop: number;
  footerHeight: number;
}

// A few px to spare, so rounding never pushes the footer onto a page of its own (2 px let the
// footer slip onto a page the print had not counted: lost, a blank last page; 2026-10-31).
const PAGE_EDGE_SLACK = 6;

/* The space to add above the footer so it ends on the page's bottom edge. */
// Per page, how much earlier the page ends read off forced breaks are taken (placeFootersOnPageEdge).
const PAGE_END_DRIFT = 4;

/* Below this a "page" is a collapsed forced break, not a printed page (Dibella path). */
const MIN_PAGE_HEIGHT = 200;

export const footerEdgeGap = ({
  pageEnd,
  pageHeight,
  footerTop,
  footerHeight,
}: FooterPlacement): number => {
  if (!(pageHeight > 0) || !(footerHeight > 0)) return 0;
  const footerEnd = footerTop + footerHeight;
  // A footer that does not fit under the content starts the next page and ends at its foot.
  const target =
    footerEnd <= pageEnd + PAGE_EDGE_SLACK ? pageEnd : pageEnd + pageHeight;
  return Math.max(0, target - footerEnd - PAGE_EDGE_SLACK);
};

const LAST_PAGE_FOOTER =
  ".tb-doc .tb-letterhead-footer:not(.tb-footer-fixed):not(.tb-footer-spacer):not(.is-empty)";

const pageTop = (element: Element): number =>
  element.getBoundingClientRect().top + window.scrollY;

/*
 * Laid-out pixels per CSS pixel at an element (the renderer zooms <html> for the print size):
 * read off a 1000 px probe, as offsetHeight rounds to whole pixels.
 */
const layoutScale = (parent: HTMLElement, before: Element): number => {
  const probe = document.createElement("div");
  probe.style.cssText = "height: 1000px; margin: 0; break-inside: avoid;";
  parent.insertBefore(probe, before);
  const scale = probe.getBoundingClientRect().height / 1000;
  probe.remove();
  return scale > 0 ? scale : 1;
};

export const resetFootersOnPageEdge = (root: ParentNode = document): void => {
  root.querySelectorAll<HTMLElement>(LAST_PAGE_FOOTER).forEach((footer) => {
    footer.style.removeProperty("margin-top");
    footer.style.removeProperty("break-before");
  });
};

export const placeFootersOnPageEdge = (root: ParentNode = document): void => {
  resetFootersOnPageEdge(root);
  root.querySelectorAll<HTMLElement>(LAST_PAGE_FOOTER).forEach((footer) => {
    // Not drawn (the PDF service prints its own footer): nothing to place.
    if (!footer.getClientRects().length) return;

    const parent = footer.parentElement as HTMLElement;
    const breaks = [0, 1].map(() => {
      const marker = document.createElement("div");
      marker.style.cssText = "break-before: page; height: 0; margin: 0;";
      parent.insertBefore(marker, footer);
      return marker;
    });
    const [rawPageEnd, rawNextPageEnd] = breaks.map(pageTop);
    breaks.forEach((marker) => marker.remove());
    // Page ends read off forced breaks run late by 2.4–2.6 px a page (measured 2026-10-31 and
    // 2026-11-01: 26 px by page 10 of an A4 invoice with a cut-off table), and a footer set on
    // them slipped onto a page the print had not counted (lost, a blank last page). They are
    // taken 4 px a page earlier.
    const drift = (end: number) =>
      rawNextPageEnd > rawPageEnd
        ? PAGE_END_DRIFT * Math.round(end / (rawNextPageEnd - rawPageEnd))
        : 0;
    const pageEnd = rawPageEnd - drift(rawPageEnd);
    const nextPageEnd = rawNextPageEnd - drift(rawNextPageEnd);
    const pageHeight = nextPageEnd - pageEnd;
    // Not paginated yet (the PDF service switches to print media before it prints, so the
    // forced breaks collapse to a few pixels): the page edge cannot be measured, and the
    // footer stays after the content rather than be forced onto a page of its own.
    if (pageHeight < MIN_PAGE_HEIGHT) return;

    const box = footer.getBoundingClientRect();
    const fits =
      box.top + window.scrollY + box.height <= pageEnd + PAGE_EDGE_SLACK;
    // Not room for it under the content: it never takes a page of its own (a Legal PDF ended
    // on a page holding only the footer, 2026-11-05); it flows on with the content, which its
    // print rule (break-before: avoid-page) brings over to the next page with it.
    if (!fits) return;
    const target = fits ? pageEnd : nextPageEnd;
    const gap = footerEdgeGap({
      pageEnd: target,
      pageHeight,
      footerTop: box.top + window.scrollY,
      footerHeight: box.height,
    });
    if (gap <= 0) return;
    // Measured as laid out (zoomed); the margin is in the footer's own pixels.
    footer.style.marginTop = `${gap / layoutScale(parent, footer)}px`;
    // Should the footer still not end where it was meant to, it flows after the content as
    // before rather than slip onto a page the print has not counted.
    const placed = footer.getBoundingClientRect();
    if (
      placed.top + window.scrollY + placed.height >
      target + PAGE_EDGE_SLACK
    ) {
      resetFootersOnPageEdge(parent);
    }
  });
};

/*
 * Chrome before 128 (Refrens' PDF service runs 122) reports the size and place of anything inside
 * a CSS-zoomed element divided by that zoom; later Chrome reports what is drawn. The renderer zooms
 * <html> for the print size, so the totals' rule and the stretch rules measure the table through
 * this (2026-10-23: the totals' rule landed off the column). Elsewhere it returns the rect
 * unchanged.
 */
const legacyZoom = (): boolean =>
  typeof Element !== "undefined" && !("currentCSSZoom" in Element.prototype);

const zoomWithin = (element: Element): number => {
  let zoom = 1;
  for (
    let node: Element | null = element;
    node && node !== document.documentElement;
    node = node.parentElement
  ) {
    zoom *= parseFloat(getComputedStyle(node).zoom) || 1;
  }
  return zoom;
};

type Box = Pick<
  DOMRect,
  "x" | "y" | "width" | "height" | "left" | "right" | "top" | "bottom"
>;

export const drawnRect = (element: Element): Box => {
  const rect = element.getBoundingClientRect();
  const zoom = legacyZoom() ? zoomWithin(element) : 1;
  if (zoom === 1) return rect;
  const scaled = (value: number) => value * zoom;
  return {
    x: scaled(rect.x),
    y: scaled(rect.y),
    width: scaled(rect.width),
    height: scaled(rect.height),
    left: scaled(rect.left),
    right: scaled(rect.right),
    top: scaled(rect.top),
    bottom: scaled(rect.bottom),
  };
};
// Between beforeprint and afterprint: the screen's filler stays off, or a re-measure on the
// restored width put it back before Chrome counted the pages (a blank page 2, 2026-10-31).
let browserPrinting = false;
// While prepareBrowserPrint lays the document out for a browser's print (before it is cut
// into pages): the only time a browser's print measures the stretch.
let preparingBrowserPrint = false;

/*
 * A browser's print, once Chrome has cut the layout into pages: the stretch prepared before
 * (prepareBrowserPrint) stays as it is. Measured in the cut layout, the filler came out a page
 * break too tall (the E-commerce template, 2026-11-01).
 */
// The browser's own side margins against the ones a browser print is laid out for, either way.
const BROWSER_WIDTH_SLACK = 24;

const keepPreparedStretch = (): boolean =>
  browserPrinting && !preparingBrowserPrint;

/*
 * A browser's own print laid out at one width (prepareBrowserPrint, data-tb-prepared-width)
 * and printing at another: its dialog turned the paper.
 */
const pageTurned = (): boolean => {
  const doc = document.querySelector<HTMLElement>(".tb-doc");
  const prepared = Number(doc?.dataset.tbPreparedWidth);
  return (
    Boolean(doc) &&
    prepared > 0 &&
    Math.abs((doc as HTMLElement).getBoundingClientRect().width - prepared) >
      BROWSER_WIDTH_SLACK
  );
};

/*
 * The totals carry on without the item headings (user, 2026-10-19): in print, the rows after
 * the items move into a table of their own right under the item table, so a page that holds
 * only them repeats no heading row. Its columns take the item columns' widths, so the TOTAL
 * row's figures stay under their columns. joinTotals puts them back in the one table.
 */
const TOTALS_SPLIT = "data-tb-totals-split";
const TOTALS_GROUPS = ":scope > tbody.tb-items-total";

/*
 * The totals close the table, so the items' last row keeps square corners in print over the
 * page-break corners (styles.css, "corners at a page break"): its cells at the table's left and
 * right edges are marked, with their own ground and rule widths for the square drawn over the
 * curve. Read off the layout, as a description or a name row's serial cell may be the one at
 * the edge.
 */
const JOINT_CLASSES = ["is-joint-left", "is-joint-right", "is-joint-row"];

const clearJointCorners = (root: ParentNode): void => {
  root
    .querySelectorAll<HTMLElement>(".is-joint-left, .is-joint-right")
    .forEach((cell) => {
      cell.classList.remove(...JOINT_CLASSES);
      [
        "--tb-joint-bg",
        "--tb-joint-below",
        "--tb-joint-bottom",
        "--tb-joint-side",
      ].forEach((name) => cell.style.removeProperty(name));
    });
};

const transparent = (color: string): boolean =>
  !color || color === "transparent" || /rgba\([^)]*,\s*0\)$/.test(color);

// The first opaque ground behind an element: its own, its row's, its row group's.
const groundOf = (element: Element | null): string | undefined =>
  [element, element?.parentElement, element?.parentElement?.parentElement]
    .map((el) => (el ? getComputedStyle(el).backgroundColor : ""))
    .find((color) => !transparent(color));

const markJointCorners = (
  table: HTMLTableElement,
  totals: HTMLTableElement
): void => {
  /*
   * The corner pieces hang from the totals' table (styles.css), at its top corners, which are
   * the item table's bottom corners: no cell's border width to read (Chrome 122 under the print
   * zoom misread them, and the left piece sat a pixel inside the table's edge, user
   * 2026-11-03). Their ground is the item table's last row's.
   */
  totals.classList.remove(...JOINT_CLASSES);
  totals.style.removeProperty("--tb-joint-bg");
  totals.style.removeProperty("--tb-joint-rule");
  const cells = Array.from(table.tBodies)
    .flatMap((body) => Array.from(body.rows))
    .flatMap((row) => Array.from(row.cells))
    .filter((cell) => cell.getClientRects().length > 0)
    .map((cell) => ({ cell, box: cell.getBoundingClientRect() }));
  if (!cells.length) return;
  const bottom = Math.max(...cells.map(({ box }) => box.bottom));
  const last = cells.filter(({ box }) => bottom - box.bottom < 1.5);
  // On a tie the later row wins: a stretched table's filler (or a Sub total under it) ends the
  // table even while the page rules have not given the filler its height yet.
  // The totals' top edge is the one line where the two meet: the item table's last row draws
  // none (laid a hair apart in print, the two rules showed as a doubled line, 2026-11-03).
  last.forEach(({ cell }) => cell.classList.add("is-joint-row"));
  const left = last.reduce((a, b) => (b.box.left <= a.box.left ? b : a));
  const ground = groundOf(left.cell);
  if (ground) totals.style.setProperty("--tb-joint-bg", ground);
  // The item table's bottom rule as it is drawn (the print zoom makes it a fraction of a pixel):
  // the totals overlap it by exactly that and draw it again, so the two meet on one line
  // whether they follow on the same page or start the next one (user, 2026-11-03).
  const rule = Math.max(
    0,
    ...last.map(
      ({ cell }) => parseFloat(getComputedStyle(cell).borderBottomWidth) || 0
    )
  );
  // The rows' separator width (styles.css --tb-separator, 0.5 px): the joint is a separator.
  const separator =
    parseFloat(getComputedStyle(table).getPropertyValue("--tb-separator")) || 1;
  // Chrome draws a rule no thinner than one device pixel: under the print zoom that is more than
  // a pixel of the document's own (the rule printed 0.75 pt where 0.625 px gave 0.24 pt).
  const zoom =
    left.box.width /
      ((left.cell as HTMLElement).offsetWidth || left.box.width || 1) || 1;
  totals.style.setProperty(
    "--tb-joint-rule",
    `${compactDecimal(Math.max(rule || separator, separator / zoom))}px`
  );
  // A table too wide for the page is cut off at its box (user, 2026-11-01): a corner past that
  // edge is not on the paper, and Chrome 122 let such a mark escape the cut, so the PDF service
  // shrank the whole page to show it (2026-11-01: 13 px text printed at 9.9 px).
  const room = (table.parentElement ?? table).getBoundingClientRect();
  const box = table.getBoundingClientRect();
  if (box.left >= room.left - 1) totals.classList.add("is-joint-left");
  if (box.right <= room.right + 1) totals.classList.add("is-joint-right");
};

/*
 * The joint marked again once the stretch shows its filler: the totals are split (and the
 * joint marked) before the stretch runs, so the marks sat on the last item and the filler,
 * the table's real last row, ended in the page-break curve above the totals (user,
 * 2026-11-02).
 */
const remarkJointCorners = (root: ParentNode): void => {
  root
    .querySelectorAll<HTMLTableElement>(`table[${TOTALS_SPLIT}]`)
    .forEach((split) => {
      const table = split.previousElementSibling;
      if (!(table instanceof HTMLTableElement)) return;
      clearJointCorners(table);
      markJointCorners(table, split);
    });
};

export const joinTotals = (root: ParentNode = document): void => {
  clearJointCorners(root);
  root
    .querySelectorAll<HTMLTableElement>(`table[${TOTALS_SPLIT}]`)
    .forEach((split) => {
      const table = split.previousElementSibling;
      const marker = Array.from(table?.childNodes || []).find(
        (node) =>
          node.nodeType === Node.COMMENT_NODE &&
          node.textContent === TOTALS_SPLIT
      );
      if (table && marker) {
        Array.from(split.querySelectorAll(TOTALS_GROUPS)).forEach((group) =>
          table.insertBefore(group, marker)
        );
        marker.remove();
      }
      if (table instanceof HTMLTableElement) {
        table.querySelector(`:scope > colgroup[${TOTALS_SPLIT}]`)?.remove();
        table.style.removeProperty("table-layout");
        table.style.removeProperty("width");
      }
      split.remove();
    });
};

/*
 * The totals' columns line up with the item columns above them (user, 2026-11-03: the Total
 * row's figures sat up to 10 pt left of their columns in a landscape PDF). Chrome 122 under the
 * print zoom does not give the fixed columns exactly the widths set, so each is measured on a
 * probe row and corrected, twice.
 */
const alignTotalsColumns = (
  row: HTMLTableRowElement,
  split: HTMLTableElement,
  cols: HTMLTableColElement
): void => {
  const columns = Array.from(cols.children) as HTMLTableColElement[];
  const target = Array.from(row.cells).map(
    (cell) => cell.getBoundingClientRect().width
  );
  if (columns.length !== target.length || !target.every((w) => w > 0)) return;
  const body = document.createElement("tbody");
  const probe = body.insertRow();
  columns.forEach((col) => {
    const cell = probe.insertCell();
    cell.colSpan = col.span || 1;
    cell.style.cssText = "padding:0;border:0;height:0;";
  });
  split.appendChild(body);
  // Each width to within a twentieth of a pixel, four passes: at half a pixel each, 13 columns
  // let the Total row's rules drift off the item columns' toward the table's right (user,
  // 2026-11-19, a USD invoice's Total row).
  for (let pass = 0; pass < 4; pass += 1) {
    const got = Array.from(probe.cells).map(
      (cell) => cell.getBoundingClientRect().width
    );
    if (got.every((w, i) => Math.abs(w - target[i]) < 0.05)) break;
    columns.forEach((col, i) => {
      const now = parseFloat(col.style.width) || 0;
      if (got[i] > 0 && now > 0) {
        // eslint-disable-next-line no-param-reassign
        col.style.width = `${(now * target[i]) / got[i]}px`;
      }
    });
  }
  body.remove();
};

/*
 * A browser's own print may turn the paper (its dialog's Layout), after the page was laid out
 * for the document's own orientation (user, 2026-11-03: landscape kept the portrait width, the
 * sides left empty): the two tables' columns are shares of their width, which is the frame's,
 * so they widen with the page and keep lined up. Never narrower than they were laid out: a
 * table wider than its frame is still cut at the page's edge there, whole on a wider page.
 */
const proportionalColumns = (
  table: HTMLTableElement,
  split: HTMLTableElement
): void => {
  const width = parseFloat(table.style.width) || 0;
  if (!(width > 0)) return;
  [table, split].forEach((each) => {
    each
      .querySelectorAll<HTMLTableColElement>(
        `:scope > colgroup[${TOTALS_SPLIT}] > col, :scope > colgroup > col`
      )
      .forEach((col) => {
        const px = parseFloat(col.style.width);
        // eslint-disable-next-line no-param-reassign
        if (px > 0) col.style.width = `${(px / width) * 100}%`;
      });
    // eslint-disable-next-line no-param-reassign
    each.style.width = `max(100%, ${width}px)`;
  });
};

/*
 * The Total row stays in the item table in print (user, 2026-11-19: its rules sat off the item
 * columns'): in a table of its own its columns were copied over and drifted up to 5 pt at the
 * 75 % print size. It keeps to the last item's page instead (styles.css), so no page holds it
 * alone under repeated headings. Kept switchable for the templates that share this code.
 */
const SPLIT_TOTALS = false;

/*
 * A table wider than the paper is cut at the page's edge in print (tables never shrink; user,
 * 2026-11-01): its own right rule is past the cut, so the items' box was left open there, a
 * sliver of the next column against nothing (user, 2026-11-20: "kisi bhi document me nahi aana
 * chahiye"). Cut, the wrapper draws the frame's right edge itself (styles.css is-cropped).
 */
export const markCroppedTable = (root: ParentNode = document): void => {
  const printing =
    typeof window.matchMedia === "function" &&
    window.matchMedia("print").matches;
  root.querySelectorAll<HTMLElement>(".tb-items-scroll").forEach((wrap) => {
    wrap.classList.remove("is-cropped");
    const table = wrap.querySelector<HTMLElement>(":scope > .tb-items");
    if (!printing || !table) return;
    if (table.scrollWidth > wrap.clientWidth + 0.5)
      wrap.classList.add("is-cropped");
  });
};

export const splitTotals = (root: ParentNode = document): void => {
  joinTotals(root);
  const printing =
    typeof window.matchMedia === "function" &&
    window.matchMedia("print").matches;
  if (!printing || !SPLIT_TOTALS) return;
  root.querySelectorAll<HTMLTableElement>(".tb-items").forEach((table) => {
    const groups = Array.from(
      table.querySelectorAll<HTMLElement>(TOTALS_GROUPS)
    );
    const row = Array.from(table.tBodies)
      .filter((body) => !groups.includes(body))
      .flatMap((body) => Array.from(body.rows))
      .reduce<HTMLTableRowElement | undefined>(
        (best, candidate) =>
          !best || candidate.cells.length > best.cells.length
            ? candidate
            : best,
        undefined
      );
    if (!groups.length || !row || !table.parentElement) return;
    // Layout pixels: the print zoom scales the measured boxes, not the widths set here.
    const scale =
      table.getBoundingClientRect().width / (table.offsetWidth || 1) || 1;
    // Never wider than the wrapper: a table a pixel over it (its content's minimum width) had
    // its right rule cut off by the wrapper's clip, a faint or missing right edge and a notch
    // at the heading's corner in the PDF (user, 2026-11-04). The columns give up the pixel in
    // proportion. Only a rounding's worth: a table truly wider than the page keeps its columns
    // and is cropped (user rule: tables never shrink to fit).
    const natural = table.getBoundingClientRect().width / scale;
    const room = table.parentElement.getBoundingClientRect().width / scale;
    const fit =
      room > 0 && natural > room && natural - room <= 2 ? room / natural : 1;
    const split = document.createElement("table");
    split.className = table.className;
    split.setAttribute(TOTALS_SPLIT, "");
    const style = table.getAttribute("style");
    if (style) split.setAttribute("style", style);
    split.style.tableLayout = "fixed";
    const exact = `${natural * fit}px`; // offsetWidth rounds: up, it overflowed again
    split.style.width = exact;
    const cols = document.createElement("colgroup");
    Array.from(row.cells).forEach((cell) => {
      const col = document.createElement("col");
      col.span = cell.colSpan || 1;
      col.style.width = `${
        (cell.getBoundingClientRect().width / scale) * fit
      }px`;
      cols.appendChild(col);
    });
    split.appendChild(cols);
    // The item table keeps the columns it had with the totals in it: without them it narrowed
    // a column to its items' figures, and the Total row's wider figure, held to that column,
    // was cut off at the page edge (user, 2026-11-03, INVPD-4323343423 landscape).
    const keep = cols.cloneNode(true) as HTMLTableColElement;
    keep.setAttribute(TOTALS_SPLIT, "");
    table.insertBefore(keep, table.firstChild);
    table.style.tableLayout = "fixed";
    table.style.width = exact;
    groups[0].before(document.createComment(TOTALS_SPLIT));
    groups.forEach((group) => split.appendChild(group));
    table.after(split);
    alignTotalsColumns(row, split, cols);
    if (table.closest(".tb-doc.is-browser-print"))
      proportionalColumns(table, split);
    else if (fit < 1 || natural <= room) {
      // A table that fits keeps to its wrapper as shares of it: in pixels, the wrapper narrowed
      // a fraction after this measured it and the table ran 0.3 px past the clip again.
      [table, split].forEach((each) => {
        const set = Array.from(
          each.querySelectorAll<HTMLTableColElement>(":scope > colgroup > col")
        );
        const sum = set.reduce(
          (t, col) => t + (parseFloat(col.style.width) || 0),
          0
        );
        if (sum <= 0) return;
        set.forEach((col) => {
          col.style.width = `${
            ((parseFloat(col.style.width) || 0) / sum) * 100
          }%`;
        });
        each.style.width = "100%";
      });
    }
    markJointCorners(table, split);
  });
};

/* ------------------------------------------------------------------ print: a zoom set live */

/*
 * The print size (zoomSize) is drawn by the renderer as `@media print { html { zoom } }` in
 * a <style id="ceres-template-zoom"> (none at 0.8), and Lydia changes it live without a new
 * render: the page's print widths, worked out for the zoom at render time, then no longer
 * fitted the paper (zoom 1 → 1.2 printed 857 px on a 718 px page, cut off at the right). Once
 * that style has been seen, the widths follow it, from the zoom-free printable widths the
 * template carries (--tb-print-base, --tb-browser-print-base).
 */
const ZOOM_STYLE_ID = "ceres-template-zoom";
// The template's own print zoom (template.hbs), where the renderer draws none (0.8, unset).
const OWN_ZOOM_STYLE_ID = "tb-own-zoom";
let zoomStyleSeen = false;

/* The zoom the page prints at: the renderer's, else the template's own, else none. */
const drawnPrintZoom = (): number => {
  const style =
    document.getElementById(ZOOM_STYLE_ID) ??
    document.getElementById(OWN_ZOOM_STYLE_ID);
  const match = /zoom:\s*([\d.]+)/.exec(style?.textContent || "");
  const value = match ? Number(match[1]) : 1;
  return Number.isFinite(value) && value > 0 ? value : 1;
};

export const syncPrintWidths = (root: ParentNode = document): void => {
  if (document.getElementById(ZOOM_STYLE_ID)) zoomStyleSeen = true;
  if (!zoomStyleSeen) return;
  const zoom = drawnPrintZoom();
  root.querySelectorAll<HTMLElement>(".tb-doc").forEach((doc) => {
    [
      ["--tb-print-base", "--tb-print-width"],
      ["--tb-browser-print-base", "--tb-browser-print-width"],
    ].forEach(([base, width]) => {
      const printable = parseFloat(doc.style.getPropertyValue(base));
      if (!(printable > 0)) return;
      // The PDF service's margins grow with a zoom above 1 (mapPrint printWidth).
      const grown =
        base === "--tb-print-base"
          ? 2 * (Number(doc.dataset.tbSideMargin) || 0) * Math.max(0, zoom - 1)
          : 0;
      const next = `${Math.floor((printable - grown) / zoom - 4)}px`;
      if (doc.style.getPropertyValue(width) !== next) {
        doc.style.setProperty(width, next);
      }
    });
    const scale = compactDecimal(printScaleFor());
    if (doc.style.getPropertyValue("--tb-print-scale") !== scale) {
      doc.style.setProperty("--tb-print-scale", scale);
    }
  });
};

/* ------------------------------------------------------------------ print: a browser's own print */

/*
 * A browser's own print (Lydia's print button, Ctrl+P) counts the pages from the print layout
 * as it stands when printing starts; the print media listener runs after that, so a table it
 * fitted left blank pages at the end (two on A4, four on A5 in Modern Manufacturing, user report 2026-10-20). Just
 * before printing (beforeprint), the stylesheets' print rules are switched on for one
 * synchronous measurement, the table is fitted as print lays it out, and the rules go back:
 * the fit styles print only, so the screen never changes, and the page count is right.
 * Refrens' PDF service switches to print media before it prints, where the listener does it.
 */
const MEDIA_WIDTH =
  /\(\s*(min-width|max-width|width)\s*(:|<=|>=|<|>)\s*(\d+(?:\.\d+)?)px\s*\)/g;

/* What a media query says in print, on a page `width` px wide; undefined leaves it alone. */
export const printMediaText = (
  query: string,
  width: number
): string | undefined => {
  if (/\bprint\b/.test(query)) {
    return /\bnot\s+print\b/.test(query)
      ? "not all"
      : query.replace(/\bprint\b/g, "all");
  }
  if (/\bscreen\b/.test(query)) return "not all";
  const conditions = [...query.matchAll(MEDIA_WIDTH)];
  if (!conditions.length || /,|\bor\b|\bnot\b/.test(query)) return undefined;
  const holds = conditions.every(([, feature, op, value]) => {
    const px = Number(value);
    if (feature === "min-width" || op === ">=") return width >= px;
    if (feature === "max-width" || op === "<=") return width <= px;
    if (op === "<") return width < px;
    return width > px;
  });
  return holds ? "all" : "not all";
};

export const withPrintRules = <T>(width: number, measure: () => T): T => {
  const changed: Array<[MediaList, string]> = [];
  const flip = (media: MediaList) => {
    const before = media.mediaText;
    const next = printMediaText(before, width);
    if (next === undefined || next === before) return;
    changed.push([media, before]);
    // eslint-disable-next-line no-param-reassign
    media.mediaText = next;
  };
  const visit = (rules: CSSRuleList) =>
    Array.from(rules).forEach((rule) => {
      // A media rule (or an @import with media): by its media list, which jsdom's rules carry
      // without being CSSMediaRule instances.
      const { media } = rule as CSSMediaRule;
      if (media && typeof media.mediaText === "string") flip(media);
      if ("cssRules" in rule) visit((rule as CSSGroupingRule).cssRules);
    });
  Array.from(document.styleSheets).forEach((sheet) => {
    try {
      if (sheet.media?.mediaText) flip(sheet.media);
      visit(sheet.cssRules);
    } catch {
      // Another origin's stylesheet (a font): it holds no print rules of ours.
    }
  });
  try {
    return measure();
  } finally {
    changed.reverse().forEach(([media, before]) => {
      // eslint-disable-next-line no-param-reassign
      media.mediaText = before;
    });
  }
};

/*
 * For the same measurement, the template's own checks of `matchMedia("print")` answer yes, so
 * the print steps that need no pages (the table fit, the totals split) run as print runs them.
 */
export const withPrintMedia = <T>(measure: () => T): T => {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) =>
    /\bprint\b/.test(query) && !/\bnot\b/.test(query)
      ? ({
          matches: true,
          media: query,
          onchange: null,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          addListener: () => undefined,
          removeListener: () => undefined,
          dispatchEvent: () => false,
        } as MediaQueryList)
      : original.call(window, query)) as typeof window.matchMedia;
  try {
    return measure();
  } finally {
    window.matchMedia = original;
  }
};

/*
 * The template's stylesheet comes from another origin than the renderer (GitHub Pages under
 * lstatic.refrens.com), so its rules cannot be read and withPrintRules switched none of them:
 * a browser's own print counted its pages from the screen layout. The bundle carries the same
 * CSS as text (index.ts): put in the page as a <style> right after the stylesheet once the
 * document is drawn, switched off, and for a measurement switched on in the stylesheet's
 * place (the sheet's own disabled flag, which requests nothing; toggling the link's attribute
 * reloads it, and a fetched copy made Refrens' PDF service answer with an error page, as the
 * Viraj template found, 2026-10-26). The copy keeps the font import: the stylesheet switched
 * off takes its imported Inter with it, and a measurement in the fallback font came out 80 px
 * short, so a stretched table ran onto a blank second page. Not in the PDF service
 * (body.isDibella), which prints in print media and needs no measurement.
 */
const TEMPLATE_STYLESHEET = /\/ttb-technologies\/[^/]+\/bundle\.css(?:[?#]|$)/;

let stylesheetText = "";
let measureStyle: HTMLStyleElement | null = null;

export const setTtbTechnologiesStylesheetText = (css: string): void => {
  stylesheetText = css;
};

const readable = (sheet: CSSStyleSheet | null): boolean => {
  try {
    return Boolean(sheet && sheet.cssRules);
  } catch {
    return false;
  }
};

const unreadableStylesheet = (): HTMLLinkElement | undefined =>
  Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')
  ).find(
    (candidate) =>
      TEMPLATE_STYLESHEET.test(candidate.href) && !readable(candidate.sheet)
  );

/* The switched-off copy, put in once the document is drawn (registerTtbTechnologiesWords). */
export const prepareReadableStylesheet = (): void => {
  if (measureStyle?.isConnected || !stylesheetText) return;
  if (document.body?.classList.contains("isDibella")) return;
  const link = unreadableStylesheet();
  if (!link) return;
  measureStyle = document.createElement("style");
  measureStyle.setAttribute("data-tb-measure", "");
  measureStyle.textContent = stylesheetText;
  link.after(measureStyle);
  if (measureStyle.sheet) measureStyle.sheet.disabled = true;
};

export const withReadableStylesheet = <T>(measure: () => T): T => {
  const link = unreadableStylesheet();
  const original = link?.sheet;
  if (!link || !original || !stylesheetText) return measure();
  prepareReadableStylesheet();
  const sheet = measureStyle?.sheet;
  if (!sheet) return measure();
  sheet.disabled = false;
  original.disabled = true;
  try {
    return measure();
  } finally {
    original.disabled = false;
    sheet.disabled = true;
  }
};

/*
 * `layout` is the print media listener's own work (the totals split and all), so the page
 * count is taken from the layout that prints: splitting the totals off after the count left a
 * blank page at the end of an A5 printout. Only the steps that need the pages themselves (the
 * footer on the last page's edge) wait for the listener.
 *
 * Refrens' PDF service is in print already when it makes the PDF, and making it fires
 * beforeprint too: the print listener has laid the document out for the document's own
 * margins, which a fit for the browser's 1 cm would undo (a 0.5 cm document printed its
 * table narrower than the page). Nothing to prepare then.
 */
export const prepareBrowserPrint = (
  layout?: () => void,
  root: ParentNode = document
): void => {
  const doc = root.querySelector<HTMLElement>(".tb-doc");
  if (!doc) return;
  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("print").matches
  ) {
    return;
  }
  const style = getComputedStyle(doc);
  // The document's printable width in a browser's own print.
  const width =
    parseFloat(style.getPropertyValue("--tb-browser-print-width")) ||
    parseFloat(style.getPropertyValue("--tb-print-width")) ||
    doc.getBoundingClientRect().width;
  // The phone and tablet layouts are screen only.
  const fitted = Array.from(
    root.querySelectorAll<HTMLElement>(".tb-items:is(.is-cards, .is-grid)")
  ).map((table) => [table, table.className] as const);
  fitted.forEach(([table]) => table.classList.remove("is-cards", "is-grid"));
  const docWidth = doc.style.width;
  // The page fills the paper's width, whichever way the print dialog turns it (styles.css).
  doc.classList.add("is-browser-print");
  // The page's vh, not the window's: a print rule sized by the page's height (the item photos'
  // cap) measured in a short window left the table unfitted, and the page count one too many
  // (a blank last page on Legal, 2026-10-28).
  const pageHeight = parseFloat(
    style.getPropertyValue("--tb-browser-print-height")
  );
  withReadableStylesheet(() =>
    withPrintRules(width, () => {
      // Laid out wider by the 75 % print base, so it still fills the page (styles.css).
      doc.style.width = `calc(${width}px / var(--tb-print-scale, 1))`;
      if (pageHeight > 0)
        doc.style.setProperty("--tb-vh", `${pageHeight / 100}px`);
      withPrintMedia(() => {
        preparingBrowserPrint = true;
        try {
          layout?.();
        } finally {
          preparingBrowserPrint = false;
        }
        doc.dataset.tbPreparedWidth = String(doc.getBoundingClientRect().width);
      });
    })
  );
  doc.style.width = docWidth;
  doc.style.removeProperty("--tb-vh");
  fitted.forEach(([table, className]) => {
    // eslint-disable-next-line no-param-reassign
    table.className = className;
  });
};

/*
 * Stretch the item table to the page (view.print.stretchTable): in print, the empty filler row
 * under the last item takes what is left of the page that item ends on, so the table's side
 * rules run down to the page's foot, on a one-page document and a longer one alike (user,
 * 2026-11-01; it was one-page only). What follows the table on that page is pushed down with
 * it, never over to the next page (the slack below is kept back for that). As the E-commerce
 * template does (90ff146, a074dd1).
 *
 * The page's height is left to CSS (100vh, matched by media queries): Refrens' PDF service
 * lays the page out in a window shorter than the paper and only then prints, so a height
 * measured here was the window's. Under the print zoom Chrome scales the page margins as
 * well, so 100vh / zoom is a few px off: kept back with the slack.
 */
const STRETCH_SLACK = 16;
// The error under a zoom above 1 grows with it, a little. 160 (2 × an 80 px margin) left the
// stretch 24 pt short of the page's foot at text scale 1.2 in Refrens' own PDFs; measured on
// real documents through Refrens' renderer (Chrome 122, 90 PDFs), 0 changed no page count and
// no closing rule, so a token 20 is kept (user, 2026-11-19: "I don't see the changes").
const STRETCH_ZOOM_SLACK = 20;

/*
 * Stretch on, a document longer than a page (user, 2026-10-19): where a whole item moves to the
 * next page, the space it leaves keeps the table's look. Chrome runs the items wrapper on to
 * the page's foot, so the wrapper draws the column rules there and a rule under each page's
 * piece of the table (styles.css); the table's row groups are opaque in print, so the rules
 * show only below the page's last row. Positions are read off the row with the most cells, as
 * fractions of the wrapper's width (the print zoom scales both alike); the rules' width comes
 * from styles.css (a 0.5 px border reads back as 1 px), their colour from the cells' borders.
 */
const columnRules = (
  wrap: HTMLElement,
  table: HTMLTableElement
): { layers: string; color: string } | undefined => {
  const row = Array.from(table.tBodies)
    .flatMap((body) => Array.from(body.rows))
    .reduce<HTMLTableRowElement | undefined>(
      (best, candidate) =>
        !best || candidate.cells.length > best.cells.length ? candidate : best,
      undefined
    );
  const box = wrap.getBoundingClientRect();
  if (!row || row.cells.length === 0 || box.width <= 0) return undefined;
  // The body's edge cells carry the side rules.
  const color = getComputedStyle(row.cells[0]).borderInlineStartColor;
  const width =
    parseFloat(
      getComputedStyle(wrap).getPropertyValue("--tb-column-rule-width")
    ) || 1;
  const scale = box.width / (wrap.offsetWidth || box.width);
  const room = box.width - width * scale;
  // No column rules in this design: only the table's two sides run down to the page foot.
  const cells = Array.from(row.cells).map((cell) => drawnRect(cell));
  const edges = [
    cells[0].left - box.left,
    cells[cells.length - 1].right - box.left,
  ];
  const layers = edges
    .map(
      (x) =>
        `linear-gradient(${color}, ${color}) ${compactDecimal(
          Math.min(100, Math.max(0, (x / room) * 100))
        )}% 0 / var(--tb-column-rule-width) 100% no-repeat`
    )
    .join(", ");
  return { layers, color };
};

/*
 * Pages, simulated. The document is cut into the units a page break cannot split (a section,
 * a line item with its rows, a totals group) and the units that break line by line (terms,
 * notes), in order, as laid out in one long column. Laid on pages of `page` px, they show
 * where the item table ends and how much of that page is left: the filler row takes it.
 *
 * Every position is c + k × page (FlowLength), so the filler's height comes out as a formula
 * of the page's height: in the PDF service the page's height is known only when it prints
 * (100vh), never while the template lays out (a shorter window).
 */
export interface FlowImage {
  top: number;
  measured: number;
  natural: number;
}

/*
 * A card that breaks between its lines in print: its top and bottom, its repeated top edge and
 * title (head) and its bottom edge (close), drawn on every page it spans, and the places it
 * may break: after a line ending at `fit`, the next page going on from `resume`.
 */
export interface FlowCard {
  top: number;
  bottom: number;
  head: number;
  close: number;
  breaks: { fit: number; resume: number }[];
}

export interface FlowUnit {
  top: number;
  bottom: number;
  // Breaks line by line (text) rather than moving whole.
  fluid?: boolean;
  line?: number;
  // A table's repeated heading (on every page it continues on) and its page-foot rule.
  head?: number;
  close?: number;
  // The first unit of its table (carries the heading itself).
  first?: boolean;
  // After the frame (a last-page footer): runs to the page's foot.
  tail?: boolean;
  // Images sized by the page's height (55vh, styles.css), as measured and uncapped.
  images?: FlowImage[];
  // Cards side by side (or one) that break between their lines (styles.css tb-split-frame).
  cards?: FlowCard[];
  // In the item table (group 0): its last row, lengthened when a page break follows it inside
  // the table (flowBreakFills). A group's Sub total row never is (summary rows never stretch).
  group?: number;
  row?: Element;
}

/*
 * Where a page ending at `end` (the unit's own coordinates) cuts a row of cards: each card
 * breaks after its last line that fits above its bottom edge, or moves on whole. `rest`: the
 * row's height on the next page (the tallest card's rest, its edge and title repeated); none
 * when every card moves on whole (the row goes to the next page as one).
 */
export const cutCards = (
  cards: FlowCard[],
  end: number
): { rest: number } | undefined => {
  let moved = 0;
  const rests = cards.map((card) => {
    if (card.bottom <= end) return 0;
    const at = card.breaks.filter((cut) => cut.fit + card.close <= end).pop();
    if (!at) {
      moved += 1;
      return card.bottom - card.top;
    }
    return card.head + card.bottom - at.resume;
  });
  return moved === cards.filter((card) => card.bottom > end).length
    ? undefined
    : { rest: Math.max(...rests) };
};

// styles.css .tb-large-image in print: 55 % of the page's height, 600 px at most.
const LARGE_IMAGE_SHARE = 0.55;
const LARGE_IMAGE_CAP = 600;

/*
 * An item's original images are capped by the page's height, so their height is the page's,
 * not the window's the layout was measured in. Each unit is resized for a page `vh` px tall
 * (100vh), images on one line taking the tallest's height, and every unit after it moved.
 */
export const flowAtHeight = (units: FlowUnit[], vh: number): FlowUnit[] => {
  let moved = 0;
  return units.map((unit) => {
    const top = unit.top + moved;
    const lines = new Map<number, { measured: number; now: number }>();
    (unit.images || []).forEach((image) => {
      const key = Math.round(image.top);
      const line = lines.get(key) || { measured: 0, now: 0 };
      line.measured = Math.max(line.measured, image.measured);
      line.now = Math.max(
        line.now,
        Math.min(image.natural, LARGE_IMAGE_SHARE * vh, LARGE_IMAGE_CAP)
      );
      lines.set(key, line);
    });
    lines.forEach((line) => {
      moved += line.now - line.measured;
    });
    return { ...unit, top, bottom: unit.bottom + moved };
  });
};

export interface FlowLength {
  c: number;
  k: number;
}

export interface FlowLayout {
  // The page's height, the page frame's repeated header and footer, the first page's start.
  page: number;
  head: number;
  foot: number;
  start: number;
}

const flowAt = (length: FlowLength, page: number): number =>
  length.c + length.k * page;

/*
 * The filler's height for the unit `anchor` (the last line item, the filler under it): the room
 * left on its page by it and every unit after it on that page. Undefined: no room, or a unit
 * up to the table's end is cut by a page break — where Chrome cuts it (an image or a line that
 * will not split moves down whole) is not known, so neither is the room left (a074dd1).
 */
// Kept back from the page's foot where the table ends a page the content after it does not
// share (flowFiller), on top of the stretch's own slack.
const NEXT_PAGE_KEEP = 24;
// Room under what follows the table on its page below which it is taken to move on (flowFiller).
const NEAR_FIT = 24;

/*
 * A unit that ends this close to its page's end, either side, may fall on either page as it
 * prints (the page's height is known to within the slack, a row to within a line): where
 * things fall after it is not known, so no page break after it is filled (flowBreakFills).
 */
const FLOW_DOUBT = 24;

export interface FlowPlaced {
  page: number;
  bottom: FlowLength;
  end: FlowLength;
  // Cut by a page break: starts on an earlier page than it ends on.
  broken?: boolean;
  // Moved whole off the page it began on (taller than a page, it is cut further on all the same).
  moved?: boolean;
}

/*
 * Every unit laid on pages: the page it ends on, its bottom and its page's end. `cut`: the
 * first unit a page break cuts (where Chrome cuts it is not known, so neither is anything after
 * it); `doubt`: the first unit that fits its page with less than FLOW_DOUBT to spare (it may
 * not fit in print). `nearMoves`: units that move whole to the next page though they overflow
 * by less than FLOW_DOUBT (they may fit in print): a fill on the unit before makes them move.
 */
const placeUnits = (
  units: FlowUnit[],
  layout: FlowLayout,
  // The last line item: up to it, one that would end within FLOW_DOUBT of its page's foot is
  // sent to the next page for certain, the item before it filled to the foot (flowBreakFills).
  // Left where it might fit, no page after it could be filled (text scale 1.2, 2026-12-23).
  sendUpTo = -1
): {
  placed: FlowPlaced[];
  cut: number;
  doubt: number;
  nearMoves: Set<number>;
} => {
  const { page, head, foot, start } = layout;
  let index = 0;
  let shift: FlowLength = { c: start, k: 0 };
  const placed: FlowPlaced[] = [];
  let cutAt = Infinity;
  let doubt = Infinity;
  const nearMoves = new Set<number>();
  const pageStart = (at: number, unit: FlowUnit): FlowLength =>
    at === 0
      ? { c: start, k: 0 }
      : { c: head + (unit.head && !unit.first ? unit.head : 0), k: at };
  const regionEnd = (at: number, unit: FlowUnit): FlowLength => ({
    c: -(unit.tail ? 0 : foot) - (unit.close || 0),
    k: at + 1,
  });
  units.forEach((unit, at) => {
    const top = (): FlowLength => ({ c: unit.top + shift.c, k: shift.k });
    const bottom = (): FlowLength => ({ c: unit.bottom + shift.c, k: shift.k });
    let broken = false;
    let moved = false;
    const before = units[at - 1];
    const send = (): boolean =>
      at <= sendUpTo &&
      Boolean(before?.row && unit.row && before.group === 0) &&
      unit.group === 0 &&
      !unit.fluid &&
      !unit.cards &&
      !broken &&
      placed[at - 1]?.page === index &&
      flowAt(top(), page) > flowAt(pageStart(index, unit), page) + 1 &&
      flowAt(bottom(), page) >
        flowAt(regionEnd(index, unit), page) - FLOW_DOUBT;
    for (
      let guard = 0;
      guard < 200 &&
      (flowAt(bottom(), page) > flowAt(regionEnd(index, unit), page) + 0.5 ||
        send());
      guard += 1
    ) {
      const begin = pageStart(index, unit);
      const firstOnPage = flowAt(top(), page) <= flowAt(begin, page) + 1;
      const near =
        flowAt(bottom(), page) - flowAt(regionEnd(index, unit), page) <
        FLOW_DOUBT;
      const cardCut = unit.cards
        ? cutCards(
            unit.cards,
            flowAt(regionEnd(index, unit), page) - flowAt(shift, page)
          )
        : undefined;
      if (unit.cards && (cardCut || firstOnPage)) {
        broken = true;
        // Cut between the cards' lines (none fits on a page of its own: cut at its foot, as
        // Chrome does): the row goes on at the next page's top with what is left of it.
        index += 1;
        const rest =
          cardCut?.rest ??
          unit.bottom -
            (flowAt(regionEnd(index - 1, unit), page) - flowAt(shift, page));
        shift = { c: head + rest - unit.bottom, k: index };
      } else if (!unit.fluid && !firstOnPage) {
        // Moves whole to the next page, its spacing above it dropped.
        if (near) nearMoves.add(at);
        if (!broken) moved = true;
        index += 1;
        const next = pageStart(index, unit);
        const was = top();
        shift = { c: shift.c + next.c - was.c, k: shift.k + next.k - was.k };
      } else {
        // Breaks where the page ends and runs on at the next page's start (a table's heading
        // repeated), a line or two later for text (the line across the break, orphans).
        const cut = regionEnd(index, unit);
        broken = true;
        cutAt = Math.min(cutAt, at);
        if (near) doubt = Math.min(doubt, at);
        index += 1;
        const next = {
          c: head + (unit.head || 0) + (unit.fluid ? 2 * (unit.line || 0) : 0),
          k: index,
        };
        shift = { c: shift.c + next.c - cut.c, k: shift.k + next.k - cut.k };
      }
    }
    if (
      !unit.tail &&
      flowAt(regionEnd(index, unit), page) - flowAt(bottom(), page) < FLOW_DOUBT
    )
      doubt = Math.min(doubt, at);
    placed.push({
      page: index,
      bottom: bottom(),
      end: regionEnd(index, unit),
      broken,
      moved,
    });
  });
  return { placed, cut: cutAt, doubt, nearMoves };
};

const roomBelow = (from: FlowPlaced): FlowLength => ({
  c: from.end.c - from.bottom.c,
  k: from.end.k - from.bottom.k,
});

export const flowFiller = (
  units: FlowUnit[],
  anchor: number,
  layout: FlowLayout,
  // Only where the whole document is one page (the preview).
  lastPageOnly = false,
  near = NEAR_FIT,
  nextPageKeep = NEXT_PAGE_KEEP
): FlowLength | undefined => {
  const { page } = layout;
  const { placed, cut } = placeUnits(units, layout, anchor);
  const at = placed[anchor];
  if (!at || cut <= anchor) return undefined;
  if (lastPageOnly && placed.some((unit) => unit.page !== 0)) return undefined;
  /*
   * What follows the table runs over to the next page (terms carrying on line by line): the
   * page is full already, and a space under the table only pushed a line over, then a tall
   * last-page footer onto a page of its own (quotation A00052-D, 2026-11-12). No space.
   */
  const firstNext = placed.findIndex(
    (unit, n) => n > anchor && unit.page > at.page
  );
  if (firstNext > 0 && placed[firstNext].broken) return undefined;
  const after = placed
    .slice(anchor + 1)
    .filter((unit) => unit.page === at.page);
  /*
   * What follows the table starts on the next page: the table still runs down this page (user,
   * 2026-11-04: half a page left empty under it), short of its foot by NEXT_PAGE_KEEP. A space
   * sized to the last pixel moved whole to the next page when the page came out a little
   * shorter, an empty table on a page of its own (real PDF of invoice 0024, 2026-11-03).
   */
  if (!after.length && placed.length > anchor + 1) {
    const kept = roomBelow(at);
    const rest = { c: kept.c - nextPageKeep, k: kept.k };
    return flowAt(rest, page) > 0 ? rest : undefined;
  }
  /*
   * The block right under the table (its own Total row passed over) fits on its page by a hair:
   * Chrome lays out a few px apart from the measure, and where it moved the block on after all
   * the table ended part way down the page with nothing under it (Professional, 2026-12-22).
   * Sent on deliberately, the table running down this page; only where the document goes on to
   * the next page anyway.
   */
  const nextAt = units.findIndex((unit, n) => n > anchor && unit.group !== 0);
  const block = units[nextAt];
  if (
    !lastPageOnly &&
    block &&
    !block.fluid &&
    !block.tail &&
    placed[nextAt].page === at.page &&
    placed[nextAt + 1]?.page > at.page &&
    !units[nextAt + 1].tail &&
    flowAt(roomBelow(placed[nextAt]), page) < near
  ) {
    const kept = roomBelow(placed[nextAt - 1]);
    const rest = { c: kept.c - nextPageKeep, k: kept.k };
    return flowAt(rest, page) > 0 ? rest : undefined;
  }
  const best = (after.length ? after : [at])
    .map(roomBelow)
    .reduce((least, next) =>
      flowAt(next, page) < flowAt(least, page) ? next : least
    );
  return flowAt(best, page) > 0 ? best : undefined;
};

/*
 * Every page the item table runs over, not only its last (user, 2026-11-12: "table stretch
 * nahi hua print and PDF me", as the E-commerce template, 5 Nov): where a line item moves
 * whole to the next page, the item before it is lengthened by the room it left, so the table
 * runs down to that page's foot. Only up to the first unit a page break cuts or that ends
 * too near its page's end to know which page it prints on.
 */
export const flowBreakFills = (
  units: FlowUnit[],
  anchor: number,
  layout: FlowLayout,
  // Room kept back at each break; and whether the other measure agrees up to a unit.
  keep = 0,
  agree: (upTo: number) => boolean = () => true
): { unit: number; room: FlowLength }[] => {
  const { placed, cut, doubt, nearMoves } = placeUnits(units, layout, anchor);
  // A fill that makes a unit move which might have fitted shifts every page after it onto the
  // layout simulated here: only safe while none of the table's own units (its Total row too)
  // is too near its page's foot (2026-11-12: page 2 came out a little fuller, the Total row
  // went to a page alone). What follows the table (terms) flows on whatever it is.
  const lastOfTable = units.reduce(
    (last, unit, at) => (unit.group === 0 ? at : last),
    anchor
  );
  const mayForce = doubt > lastOfTable && cut > lastOfTable;
  const fills: { unit: number; room: FlowLength }[] = [];
  // The unit after the break may itself only just fit its own page, or be cut there, taller than
  // a page: it leaves this one either way (2026-12-23: the page before a page-tall item was left
  // two thirds empty).
  for (
    let at = 0;
    at < anchor &&
    at < doubt &&
    (at + 1 < cut || (at + 1 === cut && Boolean(placed[at + 1].moved)));
    at += 1
  ) {
    const room = roomBelow(placed[at]);
    const filled =
      units[at].group === 0 &&
      Boolean(units[at].row) &&
      units[at + 1].group === 0 &&
      placed[at + 1].page > placed[at].page &&
      flowAt(room, layout.page) > keep &&
      agree(at + 1);
    if (filled) fills.push({ unit: at, room });
    // A unit that only just overflowed may fit in print: where nothing above it fills the
    // page, which page it lands on (and everything after) is not known.
    if (nearMoves.has(at + 1) && !(filled && mayForce)) {
      if (filled) fills.pop();
      break;
    }
  }
  return fills;
};

/* The units of an element's content, in order, positions relative to `origin` (layout px). */
const flowUnits = (
  container: Element,
  origin: number,
  scale: number,
  filler: Element
): { units: FlowUnit[]; anchor: number } => {
  const units: FlowUnit[] = [];
  let anchor = -1;
  const box = (el: Element) => {
    const rect = el.getBoundingClientRect();
    return {
      top: (rect.top - origin) / scale,
      bottom: (rect.bottom - origin) / scale,
    };
  };
  const avoids = (value: string) => value.startsWith("avoid");
  const imagesIn = (els: Element[]): FlowImage[] =>
    els.flatMap((el) =>
      Array.from(
        el.querySelectorAll<HTMLImageElement>("img.tb-large-image")
      ).map((img) => {
        const at = box(img);
        const room =
          (img.parentElement?.getBoundingClientRect().width || 0) / scale;
        // styles.css draws it the row's full width (width: 100%), a small photo scaled up too:
        // capped at its own size, a 500 px photo printed 140 px taller than reckoned, the page's
        // fill ran over and the table's foot printed on a page of its own (invoice 0024,
        // 2026-11-13).
        const natural =
          img.naturalWidth > 0
            ? img.naturalHeight * (room / img.naturalWidth)
            : at.bottom - at.top;
        return { top: at.top, measured: at.bottom - at.top, natural };
      })
    );
  const mergeInto = (into: FlowUnit, unit: FlowUnit, images: FlowImage[]) => {
    /* eslint-disable no-param-reassign */
    into.bottom = Math.max(into.bottom, unit.bottom);
    // A line item's rows are one unit: cut wherever one of them may be (a long description).
    into.fluid =
      into.group === 0 && unit.group === 0
        ? Boolean(into.fluid || unit.fluid)
        : Boolean(into.fluid && unit.fluid);
    if (images.length) into.images = [...(into.images || []), ...images];
    if (unit.row) into.row = unit.row;
    if (unit.group !== undefined) into.group = unit.group;
    /* eslint-enable no-param-reassign */
  };
  const push = (unit: FlowUnit, joinPrevious: boolean, els: Element[] = []) => {
    const images = imagesIn(els);
    const last = units[units.length - 1];
    if (joinPrevious && last) {
      mergeInto(last, unit, images);
      return;
    }
    units.push(images.length ? { ...unit, images } : unit);
  };
  const lineOf = (style: CSSStyleDeclaration) =>
    parseFloat(style.lineHeight) || (parseFloat(style.fontSize) || 14) * 1.4;
  const table = (el: HTMLTableElement, joinPrevious: boolean) => {
    const head =
      el.tHead && getComputedStyle(el.tHead).display === "table-header-group"
        ? box(el.tHead).bottom - box(el.tHead).top
        : 0;
    const closer = el.querySelector(":scope > tfoot.tb-items-corners");
    const close =
      closer && getComputedStyle(closer).display === "table-footer-group"
        ? Math.max(0, box(closer).bottom - box(closer).top)
        : 0;
    let first = true;
    let afterAvoid = joinPrevious;
    let spanLeft = 0;
    const isItems = el.classList.contains("tb-items");
    Array.from(el.tBodies).forEach((body) => {
      const bodyStyle = getComputedStyle(body);
      if (bodyStyle.display === "none") return;
      const rows = avoids(bodyStyle.breakInside)
        ? [body]
        : Array.from(body.rows).filter((row) => row !== filler);
      rows.forEach((row) => {
        const style = getComputedStyle(row);
        if (style.display === "none") return;
        const at = box(row);
        // A cell spanning rows (the bank / signature side of a bottom part, fitSideSpans) holds
        // the rows it spans together: Chrome never breaks a page inside a rowspan, so they
        // move to the next page as one (user, 2026-11-19: quotation LTG3443's terms | bank
        // went to page 3 whole and the page above was left unfilled).
        const spanned = spanLeft > 0;
        spanLeft = Math.max(
          spanLeft - 1,
          ...Array.from(
            row instanceof HTMLTableRowElement ? row.cells : [],
            (cell) => cell.rowSpan - 1
          )
        );
        if (at.bottom - at.top <= 0) return;
        const join =
          !first && (afterAvoid || spanned || avoids(style.breakBefore));
        push(
          {
            top: first && el.tHead ? box(el.tHead).top : at.top,
            bottom: at.bottom,
            line: lineOf(style),
            head,
            close,
            first,
            ...(isItems
              ? {
                  group: 0,
                  // A long item breaks across pages (styles.css): where is Chrome's choice.
                  fluid: !avoids(style.breakInside),
                  row:
                    row instanceof HTMLTableRowElement &&
                    !row.matches(".tb-group-total-row, .tb-total-row")
                      ? row
                      : undefined,
                }
              : {}),
          },
          join || (first && joinPrevious),
          [row]
        );
        first = false;
        afterAvoid = avoids(style.breakAfter);
      });
      if (body.contains(filler)) anchor = units.length - 1;
    });
  };
  // A display: contents box (the card grid's sections) lays its children out in its parent's
  // place: they are measured as the parent's own.
  // A display: contents box (the card grid's sections) lays its children out in its parent's
  // place: they are measured as the parent's own.
  const flatChildren = (parent: Element): Element[] =>
    Array.from(parent.children).flatMap((child) =>
      getComputedStyle(child).display === "contents" &&
      !(child instanceof HTMLTableElement)
        ? flatChildren(child)
        : [child]
    );
  // A card's lines (a field's label and value, side by side, are one), its edges and title.
  const splitCard = (card: Element): FlowCard => {
    const frame = card.querySelector(
      ":scope > .tb-split-frame"
    ) as HTMLTableElement;
    const at = box(card);
    const height = (el: Element | null) => {
      if (!el) return 0;
      const edge = box(el);
      return edge.bottom - edge.top;
    };
    const bands: { top: number; bottom: number }[] = [];
    Array.from(
      frame.querySelectorAll(
        ":scope > tbody :is(.tb-party-name, .tb-party-address, .tb-field-label, .tb-field-value, .tb-kv-label, .tb-kv-value)"
      )
    )
      .filter((el) => getComputedStyle(el).display !== "none")
      .map(box)
      .filter((line) => line.bottom > line.top)
      .sort((a, b) => a.top - b.top)
      .forEach((line) => {
        const last = bands[bands.length - 1];
        if (last && line.top < last.bottom - 1)
          last.bottom = Math.max(last.bottom, line.bottom);
        else bands.push({ ...line });
      });
    return {
      top: at.top,
      bottom: at.bottom,
      head: height(frame.tHead),
      close: height(frame.tFoot),
      breaks: bands.slice(0, -1).map((band, n) => ({
        fit: band.bottom,
        resume: bands[n + 1].top,
      })),
    };
  };
  const walk = (parent: Element) => {
    const children = flatChildren(parent).filter((child) => {
      if (child === filler) return false;
      const style = getComputedStyle(child);
      if (style.display === "none" || style.position === "fixed") return false;
      const at = box(child);
      return at.bottom - at.top > 0 || style.display === "contents";
    });
    let afterAvoid = false;
    let i = 0;
    while (i < children.length) {
      // Side by side (the two party cards, bank details beside the totals): one unit, a break
      // only above or below the row.
      const row = [children[i]];
      let rowBottom = box(children[i]).bottom;
      while (
        i + row.length < children.length &&
        // Side by side, not merely overlapping by a rule (the totals' table sits a couple of
        // pixels into the item table's foot, styles.css).
        box(children[i + row.length]).top < rowBottom - 4
      ) {
        rowBottom = Math.max(rowBottom, box(children[i + row.length]).bottom);
        row.push(children[i + row.length]);
      }
      const child = row[0];
      const style = getComputedStyle(child);
      const join = afterAvoid || avoids(style.breakBefore);
      // The document details break between fields (styles.css): measured field by field, the
      // logo beside them (a line or two at the top) going with the first.
      const details = child.classList.contains("tb-header")
        ? child.querySelector(":scope > .tb-header-main")
        : null;
      if (details) {
        walk(details);
        afterAvoid = false;
        i += row.length;
        // eslint-disable-next-line no-continue
        continue;
      }
      const cards = row.every(
        (el) =>
          el.matches(".tb-card") &&
          el.querySelector(":scope > .tb-split-frame") &&
          !avoids(getComputedStyle(el).breakInside) &&
          getComputedStyle(el.querySelector(".tb-split-frame") as Element)
            .display === "table"
      )
        ? row.map(splitCard)
        : undefined;
      if (cards) {
        // The party, shipping and transport cards in print break between their lines, each
        // piece with its edges and title (styles.css tb-split-frame): placed line by line.
        push({ top: box(child).top, bottom: rowBottom, cards }, join, row);
        if (row.some((el) => el.contains(filler))) anchor = units.length - 1;
      } else if (
        row.length > 1 &&
        row.some((el) => el.classList.contains("tb-bottom-main"))
      ) {
        // The bank details, terms and notes beside the totals (TtbTechnologies's bottom): only what lies
        // level with the totals goes as one; the terms below them break line by line. Taken as
        // one unit, the whole column (pages of terms) fitted no page, the stretch filled the
        // table's last page and the totals went to the next (PDF, 2026-11-12).
        const main = row.find((el) =>
          el.classList.contains("tb-bottom-main")
        ) as Element;
        // Level with what the column beside holds, not its box: the right column stretches to
        // the left one's height (TtbTechnologies's bottom part), and as a box it joined every line of
        // the terms into one block.
        const besideBottom = Math.max(
          ...row
            .filter((el) => el !== main)
            .map((el) => {
              const shown = Array.from(el.children).filter(
                (part) => getComputedStyle(part).display !== "none"
              );
              return shown.length
                ? Math.max(...shown.map((part) => box(part).bottom))
                : box(el).top;
            })
        );
        const before = units.length;
        walk(main);
        if (units.length === before) {
          push({ top: box(child).top, bottom: rowBottom }, join, row);
        } else {
          const lead = units[before];
          lead.top = Math.min(lead.top, box(child).top);
          lead.fluid = false;
          while (
            units.length > before + 1 &&
            units[before + 1].top < besideBottom
          ) {
            const next = units.splice(before + 1, 1)[0];
            mergeInto(lead, next, next.images || []);
          }
          lead.bottom = Math.max(lead.bottom, besideBottom);
          if (join && before > 0) {
            units.splice(before, 1);
            mergeInto(units[before - 1], lead, lead.images || []);
          }
        }
      } else if (row.length > 1) {
        push({ top: box(child).top, bottom: rowBottom }, join, row);
        if (row.some((el) => el.contains(filler))) anchor = units.length - 1;
      } else if (
        child instanceof HTMLTableElement &&
        // The totals print as one block: taken row by row, the stretch left room for the rows
        // it reckoned would fit, and the whole box went over (2026-12-23).
        (child.contains(filler) || !avoids(style.breakInside))
      ) {
        table(child, join);
      } else if (avoids(style.breakInside)) {
        push({ ...box(child) }, join, [child]);
        if (child.contains(filler)) anchor = units.length - 1;
      } else if (
        Array.from(child.children).some(
          (el) => !["inline", "none"].includes(getComputedStyle(el).display)
        )
      ) {
        const before = units.length;
        walk(child);
        if (join && units.length > before + 1 && before > 0) {
          // The first unit inside goes with what came before it (the unit before `before`;
          // joined to the last unit inside, a whole line item and its images went missing
          // and the stretch filled a page too many, 2026-11-02).
          const firstInside = units.splice(before, 1)[0];
          mergeInto(units[before - 1], firstInside, firstInside.images || []);
          if (anchor >= before) anchor -= 1;
        }
      } else {
        push({ ...box(child), fluid: true, line: lineOf(style) }, join, [
          child,
        ]);
      }
      afterAvoid = avoids(getComputedStyle(row[row.length - 1]).breakAfter);
      i += row.length;
    }
  };
  walk(container);
  return { units, anchor };
};

/* The filler's room from the document as laid out, for pages of any height. */
const measureFlow = (
  doc: HTMLElement,
  filler: HTMLElement,
  printing: boolean
):
  | {
      units: FlowUnit[];
      anchor: number;
      layout: Omit<FlowLayout, "page">;
      scale: number;
    }
  | undefined => {
  const body = doc.querySelector<HTMLElement>(".tb-page-body");
  if (!body?.parentElement) return undefined;
  const scale = layoutScale(body.parentElement, body);
  const origin = printing
    ? document.documentElement.getBoundingClientRect().top
    : doc.getBoundingClientRect().top;
  const bodyBox = body.getBoundingClientRect();
  const height = (el: Element | null | undefined) =>
    el && getComputedStyle(el).display !== "none"
      ? el.getBoundingClientRect().height / scale
      : 0;
  const pageFrame = doc.querySelector(".tb-page-frame");
  // The page frame's header and footer repeat on every page in a browser's print (the
  // letterhead on every page); the PDF service stamps its own, and hides these.
  const head = printing
    ? height(pageFrame?.querySelector(":scope > thead"))
    : 0;
  const foot = printing
    ? height(pageFrame?.querySelector(":scope > tfoot"))
    : 0;
  const { units, anchor } = flowUnits(body, bodyBox.top, scale, filler);
  if (anchor < 0 || !units.length) return undefined;
  // The body's own bottom goes with its last unit; what follows (a last-page footer) runs to
  // the page's foot.
  units[units.length - 1].bottom = Math.max(
    units[units.length - 1].bottom,
    bodyBox.height / scale
  );
  const docBottom = (doc.getBoundingClientRect().bottom - bodyBox.top) / scale;
  const contentEnd = units[units.length - 1].bottom + (printing ? foot : 0);
  if (docBottom > contentEnd + 0.5) {
    units.push({
      top: units[units.length - 1].bottom,
      bottom: docBottom - (printing ? foot : 0),
      tail: true,
    });
  }
  return {
    units,
    anchor,
    layout: { head, foot, start: (bodyBox.top - origin) / scale },
    scale,
  };
};

/*
 * The preview always stretches (user, 2026-10-31), whatever the business's and the document's
 * toggles say: on screen the document is laid on A4 sheets as tall as its drawn width × 297 /
 * 210, and the filler takes what is left of the sheet the table ends on — one sheet or more
 * (user, 2026-11-01). Not for a Pageless document, nor where the table reads as cards or a
 * grid (fitItemsToScreen; the filler is hidden there). Measured with the filler out of the
 * layout, so a height reported to Lydia (ceres:content-height) never feeds back.
 */
const A4_ASPECT = 297 / 210;

const stretchOnScreen = (doc: HTMLElement, filler: HTMLElement): void => {
  const table = filler.closest<HTMLElement>(".tb-items");
  // Long PDF is a PDF setting: the preview stretches as for any document (PDF settings never
  // change the preview; user, 2026-11-18: no stretch on a Long PDF document's preview).
  if (
    table?.classList.contains("is-cards") ||
    table?.classList.contains("is-grid")
  ) {
    return;
  }
  const sheet = doc.offsetWidth;
  if (sheet <= 0 || browserPrinting) return;
  const flow = measureFlow(doc, filler, false);
  if (!flow) return;
  const page = sheet * A4_ASPECT;
  // Only where the whole document is one sheet: the preview shows no sheet edges, so space
  // filling a sheet's foot with more content below read as a stray gap above the totals
  // (user, 2026-11-03, twice). Print fills each page's foot (pages show).
  const room = flowFiller(
    flowAtHeight(flow.units, page),
    flow.anchor,
    { ...flow.layout, page },
    true
  );
  const spare = room ? Math.floor(flowAt(room, page)) : 0;
  filler.style.setProperty("--tb-filler-height", `${Math.max(0, spare)}px`);
  if (spare > 0) doc.classList.add("is-filled");
};

/*
 * Print: the page's height (page area, CSS px) is matched with a media query per range of
 * heights over every size a page can be, each giving the filler its formula of 100vh.
 */
const STRETCH_STYLE_ID = "tb-stretch-pages";
const PAGE_HEIGHTS: [number, number] = [280, 1800];

/*
 * A browser's own print matches its media queries against the print dialog's paper less its
 * margins, whatever page the document sets (an A4 page printed with Letter in the dialog: 816 px),
 * so a query on the page's size may never match (2026-12-23). The page itself is known, the
 * document's own paper (applyBrowserPrintPage's @page size), so its rules are written for that
 * one height, without a query.
 */
// A browser's own print comes out up to a line taller than it is measured: kept back too, or a
// last block that just fitted went to a page of its own (the bank box, 2026-12-23).
const BROWSER_SLACK = 24;

/*
 * An item lengthened at a page break runs to the page's foot less this (as the E-commerce
 * template): its row's rule then lands on the page piece's closing rule, not above it.
 */
const BREAK_SLACK = 4;
/*
 * Room for what print adds to a page of ruled rows: under a print zoom each 1 px rule is drawn on
 * whole pixels, so a description table of 25 rows prints 8-16 px taller than it is measured (paper
 * px / zoom). Lengthened to the measure, the item no longer fitted and moved to the next page
 * whole, leaving its page half empty (2026-12-31, text scale 0.8, 0.9 and 1).
 */
const BREAK_RULES = 14;

export const stretchPrintRules = (
  units: FlowUnit[],
  anchor: number,
  layout: Omit<FlowLayout, "page">,
  zoom: number,
  slack: number,
  // A browser's own print: the height of the document's paper (CSS px).
  paper?: { height: number },
  /*
   * The same units measured with the text a touch wider than it prints (is-flow-measure):
   * Chrome prints text a little wider than it lays it out, so each row prints between the two
   * measures. A page break inside the table is filled only where both put the units on the
   * same pages up to it, by the wider measure's room (the smaller). Without it, none.
   */
  wide?: FlowUnit[]
): string => {
  const z = compactDecimal(zoom);
  const breakKeep = Math.max(BREAK_SLACK, slack) + BREAK_RULES / zoom;
  const length = (room: FlowLength, keep: number) => {
    const c = Math.floor(room.c - keep);
    return `max(0px, calc(${compactDecimal(room.k)} * 100vh / ${z} ${
      c < 0 ? "-" : "+"
    } ${Math.abs(c)}px))`;
  };
  const body = (height: number): string => {
    const page = height / zoom;
    const pageLayout = { ...layout, page };
    const sized = flowAtHeight(units, height);
    const parts: string[] = [];
    /*
     * The space under the last item by the smaller of the two measures (as the E-commerce
     * template): sized to the narrow one alone it came out a few px too tall, a line of the
     * terms went over to the next page, and a tall last-page footer then took a page of its
     * own (quotation A00052-D, landscape, 2026-11-12).
     */
    // A browser's own print keeps more back (BROWSER_SLACK): a block that fits by less than all
    // that is kept got no space above it and still moved on (landscape, letterhead, 2026-12-23).
    const near = paper ? Math.max(NEAR_FIT, slack) : NEAR_FIT;
    // Its slack covers what is kept before the next page too.
    const nextKeep = Math.max(0, NEXT_PAGE_KEEP - (paper ? BROWSER_SLACK : 0));
    const narrowRoom = flowFiller(
      sized,
      anchor,
      pageLayout,
      false,
      near,
      nextKeep
    );
    const wideRoom =
      wide && wide.length === units.length
        ? flowFiller(
            flowAtHeight(wide, height),
            anchor,
            pageLayout,
            false,
            near,
            nextKeep
          )
        : narrowRoom;
    const room =
      narrowRoom && wideRoom
        ? [narrowRoom, wideRoom].reduce((least, next) =>
            flowAt(next, page) < flowAt(least, page) ? next : least
          )
        : undefined;
    if (room && flowAt(room, page) > slack)
      parts.push(
        `.tb-doc.is-stretch .tb-items .tb-filler { --tb-filler-height: ${length(
          room,
          slack
        )}; }`
      );
    if (wide && wide.length === units.length) {
      const wideSized = flowAtHeight(wide, height);
      const narrowPages = placeUnits(sized, pageLayout, anchor).placed.map(
        (unit) => unit.page
      );
      const widePages = placeUnits(wideSized, pageLayout, anchor).placed.map(
        (unit) => unit.page
      );
      const agree = (upTo: number) =>
        widePages.slice(0, upTo + 1).every((at, n) => at === narrowPages[n]);
      flowBreakFills(wideSized, anchor, pageLayout, breakKeep, agree).forEach(
        (fill) =>
          parts.push(
            `.tb-doc.is-stretch .tb-items tr[data-tb-break="${
              fill.unit
            }"] > td::after { content: ""; display: block; height: ${length(
              fill.room,
              breakKeep
            )}; }`
          )
      );
    }
    return parts.join(" ");
  };
  if (paper) {
    const css = body(Math.floor(paper.height));
    return css ? `@media print { ${css} }` : "";
  }
  const rules: string[] = [];
  let open: { from: number; to: number; css: string } | undefined;
  const close = () => {
    if (open?.css)
      rules.push(
        `@media print and (min-height: ${open.from}px) and (max-height: ${
          open.to + 0.999
        }px) { ${open.css} }`
      );
    open = undefined;
  };
  for (let height = PAGE_HEIGHTS[0]; height <= PAGE_HEIGHTS[1]; height += 1) {
    const css = body(height);
    if (open && open.css === css) {
      open.to = height;
    } else {
      close();
      open = { from: height, to: height, css };
    }
  }
  close();
  return rules.join("\n");
};

/* The print size (zoomSize): the renderer's `@media print { html { zoom } }`, or the template's. */
const printZoom = (): number => drawnPrintZoom();

/*
 * The filler row shows (styles.css, .tb-doc.is-filled) in print when the business stretches
 * its tables, and on screen while a sheet has room to fill. Each run starts from no filler:
 * when print starts the print rules decide, and when it ends the screen's comes back.
 */
/*
 * The summary rows never stretch (user, 2026-11-02): a group's Sub total closing the item list
 * stays on the Total row, and the empty space goes above it, under the last item.
 */
const placeFiller = (filler: HTMLElement): void => {
  let before: Element | null = filler;
  while (
    before?.previousElementSibling?.classList.contains("tb-group-total-row")
  ) {
    before = before.previousElementSibling;
  }
  if (before && before !== filler) before.before(filler);
};

export const stretchItemTable = (root: ParentNode = document): void => {
  const doc = root.querySelector<HTMLElement>(".tb-doc");
  const filler = doc?.querySelector<HTMLElement>(".tb-items .tb-filler");
  const frame = doc?.querySelector<HTMLElement>(".tb-page-frame");
  if (!doc || !filler || !frame) return;
  placeFiller(filler);
  const printing =
    typeof window.matchMedia === "function" &&
    window.matchMedia("print").matches;
  if (printing && keepPreparedStretch()) return;
  filler.style.removeProperty("--tb-filler-height");
  doc.classList.remove("is-filled");
  const wrap = doc.querySelector<HTMLElement>(".tb-items-scroll");
  const table = doc.querySelector<HTMLTableElement>(".tb-items");
  wrap?.style.removeProperty("--tb-column-rules");
  wrap?.style.removeProperty("--tb-column-rule-color");
  if (!printing) {
    stretchOnScreen(doc, filler);
    return;
  }
  if (!doc.classList.contains("is-stretch")) return;
  // Measured without the filler (is-filled off) and no row lengthened at a page break (marks
  // off), then shown with the rules' heights. Measured twice: as laid out, and with the text a
  // touch wider (is-flow-measure, styles.css), as Chrome prints it.
  doc
    .querySelectorAll("[data-tb-break]")
    .forEach((row) => row.removeAttribute("data-tb-break"));
  const flow = measureFlow(doc, filler, true);
  doc.classList.add("is-flow-measure");
  const wide = measureFlow(doc, filler, true);
  doc.classList.remove("is-flow-measure");
  flow?.units.forEach((unit, at) => {
    if (unit.group === 0 && unit.row instanceof HTMLTableRowElement)
      unit.row.setAttribute("data-tb-break", String(at));
  });
  doc.classList.add("is-filled");
  remarkJointCorners(doc);
  const rules = wrap && table ? columnRules(wrap, table) : undefined;
  if (wrap && rules) {
    wrap.style.setProperty("--tb-column-rules", rules.layers);
    wrap.style.setProperty("--tb-column-rule-color", rules.color);
  }
  const htmlZoom = printZoom();
  // The filler sits inside the document's 75 % print base too: a page is 100vh over both.
  const zoom =
    htmlZoom *
    (parseFloat(getComputedStyle(doc).getPropertyValue("--tb-print-scale")) ||
      1);
  const slack =
    STRETCH_SLACK +
    (htmlZoom > 1 ? STRETCH_ZOOM_SLACK * (1 - 1 / htmlZoom) : 0) +
    (doc.classList.contains("is-browser-print") ? BROWSER_SLACK : 0);
  let style = document.getElementById(STRETCH_STYLE_ID);
  if (!style) {
    style = document.createElement("style");
    style.id = STRETCH_STYLE_ID;
    document.head.appendChild(style);
  }
  // A browser's own print was laid out for the document's own paper (prepareBrowserPrint).
  const paperHeight = Number(doc.dataset.tbPaperHeight);
  const paper =
    doc.classList.contains("is-browser-print") && paperHeight > 0
      ? { height: paperHeight }
      : undefined;
  const css = flow
    ? stretchPrintRules(
        flow.units,
        flow.anchor,
        flow.layout,
        zoom,
        slack,
        paper,
        wide?.units
      )
    : "";
  if (style.textContent !== css) style.textContent = css;
};

/*
 * The tax and HSN summaries' "Total Tax In Words" as refrens.com writes it: "ZERO RUPEE AND
 * EIGHTEEN PAISE ONLY" in rupees, and in the document's own currency otherwise ("… DOLLARS AND
 * EIGHTEEN CENTS ONLY") — the shared widgets spell every amount in rupees and their words
 * helper is fixed at build time, so each line is rewritten after the render from its table's
 * Total row (the last cell, the total tax).
 */
export const respellTaxWords = (root: ParentNode = document): void => {
  const doc = root.querySelector<HTMLElement>(".tb-doc");
  const currency = (doc?.dataset.tbCurrency || "INR").toUpperCase();
  if (!doc) return;
  doc
    .querySelectorAll<HTMLElement>(
      '[data-section="hsn"] .ceres-table-words, [data-section="tax-summary"] .ceres-table-words'
    )
    .forEach((cell) => {
      const current = cell.textContent || "";
      let words = current;
      if (currency === "INR") {
        words = current.replace(/\bZERO RUPEES\b/, "ZERO RUPEE");
      } else {
        const table = cell.closest("table");
        const total = [...(table?.querySelectorAll("tr") || [])].find(
          (row) => row.firstElementChild?.textContent?.trim() === "Total"
        );
        const last = total?.lastElementChild?.textContent || "";
        // The figure is printed to the document's decimal places in any number format
        // ("1,234.56", "1.234,56", "1 234,56"): its digits over 10^places, never a parse of
        // the separators.
        const places = Number(doc.dataset.tbDigits ?? "2");
        const digitsOnly = last.replace(/\D/g, "");
        if (!digitsOnly || !Number.isInteger(places)) return;
        const amount = Number(digitsOnly) / 10 ** places;
        const label = current.split(":")[0];
        words = `${label}: ${foreignAmountInWords(
          amount,
          currency,
          places
        ).toUpperCase()}`;
      }
      if (current !== words) cell.textContent = words;
    });
};

/*
 * The item table on a phone or tablet screen (styles.css, "phones and tablets"), as refrens.com
 * lays out its own invoice pages (user request, 2026-10-24): narrower than PHONE_WIDTH every
 * item reads as a card (is-cards); narrower than an A4 page (PAPER_WIDTH, 794 px) the headings
 * stay in a row and each item's name runs across the table above its figures (is-grid),
 * scrolling sideways only when the figures cannot fit. A screen as wide as the page, and
 * print, keep the table as it is, so the preview at A4 width matches the PDF (refrens.com
 * switches at 992 px, but here the page sits in the host's frame, often narrower on a laptop).
 */
const PHONE_WIDTH = 576;
const PAPER_WIDTH = 794;

/*
 * The summaries on a phone screen (user request, 2026-10-24): each row reads as a heading |
 * figure pair per column, one under another (styles.css, "summaries on a phone"). Each body
 * and footer cell is given its column's heading, both heading rows joined ("IGST Rate"); the
 * footer's "Total" and the words row span the table and take none.
 */
/**
 *
 * @param table
 */
function labelSummaryCells(table: HTMLTableElement): void {
  const labels: string[] = [];
  Array.from(table.tHead?.rows ?? []).forEach((row) => {
    let column = 0;
    Array.from(row.cells).forEach((cell) => {
      const caption = cell.textContent?.trim() ?? "";
      for (let i = 0; i < cell.colSpan; i += 1) {
        labels[column + i] = [labels[column + i], caption]
          .filter(Boolean)
          .join(" ");
      }
      column += cell.colSpan;
    });
  });
  const rows = [
    ...Array.from(table.tBodies).flatMap((body) => Array.from(body.rows)),
    ...Array.from(table.tFoot?.rows ?? []),
  ];
  rows.forEach((row) => {
    let column = 0;
    Array.from(row.cells).forEach((cell, index) => {
      const footerTotal =
        row.parentElement === table.tFoot &&
        index === 0 &&
        row.cells.length > 1;
      const label = cell.colSpan === 1 && !footerTotal ? labels[column] : "";
      if (label) cell.dataset.label = label;
      else delete cell.dataset.label;
      column += cell.colSpan;
    });
  });
}

/* A table that grows after it was fitted (a font, a style set late) is fitted again. */
let fitTimer = 0;
let tableWatch: ResizeObserver | undefined;
const refitSoon = (): void => {
  window.clearTimeout(fitTimer);
  // eslint-disable-next-line no-use-before-define, @typescript-eslint/no-use-before-define
  fitTimer = window.setTimeout(() => fitItemsToScreen(), 0);
};

/*
 * The details strip (user, 2026-11-12: a long document number ran into the Date beside it). A
 * value that cannot wrap (a document number, a code, a date) takes as many of the strip's
 * columns as it needs, so the next detail moves along or down instead of being written over;
 * one wider than the whole strip gets a row of its own and breaks inside it. Measured afresh
 * at every width: the preview, a phone, the PDF service and a browser's print.
 */
let detailsWatch: ResizeObserver | undefined;
export const fitDetails = (root: ParentNode = document): void => {
  root.querySelectorAll<HTMLElement>(".tb-details").forEach((grid) => {
    if (typeof ResizeObserver === "function") {
      detailsWatch ??= new ResizeObserver(refitSoon);
      detailsWatch.observe(grid);
    }
    const cells = Array.from(grid.querySelectorAll<HTMLElement>(".tb-detail"));
    cells.forEach((cell) => {
      cell.style.removeProperty("grid-column");
      cell.classList.remove("is-squeezed");
    });
    const style = getComputedStyle(grid);
    const columns = style.gridTemplateColumns
      .split(" ")
      .map((size) => parseFloat(size))
      .filter((size) => size > 0);
    if (columns.length < 2) return;
    const column = columns[0];
    const gap = parseFloat(style.columnGap) || 0;
    cells.forEach((cell) => {
      const value = cell.querySelector<HTMLElement>(".tb-detail-value");
      if (!value || cell.offsetParent === null || value.clientWidth <= 0)
        return;
      if (value.scrollWidth <= value.clientWidth + 1) return;
      // In the column's own units: the ratio holds under any zoom.
      const needed = (value.scrollWidth / value.clientWidth) * column;
      const span = Math.ceil((needed + gap) / (column + gap) - 0.001);
      if (span >= columns.length) {
        cell.style.setProperty("grid-column", "1 / -1");
        if (needed > columns.length * column + (columns.length - 1) * gap)
          cell.classList.add("is-squeezed");
      } else {
        cell.style.setProperty("grid-column", `span ${span}`);
      }
    });
  });
};

/* The most of a description table's width its first column may take on one line; the rest is the
   values' (user, 2027-01-02: a long label stays on one line; it was 58 %). */
const HUG_SHARE = 0.75;

/*
 * A description's two-column table: the first column is as wide as its longest text, the second
 * takes the rest (user, 2026-12-31). Measured on the page, as the Markdown viewer draws the table
 * after the render; a text too long for one line keeps the 58 % column of styles.css and wraps.
 * Shares, not pixels, so the answer is the same under any print zoom.
 */
export const hugDescriptionLabels = (root: ParentNode = document): void => {
  root
    .querySelectorAll<HTMLTableElement>(
      ".tb-item-desc .toastui-editor-contents table"
    )
    .forEach((table) => {
      table.classList.remove("is-hugged");
      const rows = Array.from(table.rows);
      const label = rows.find((row) => row.cells[0]?.tagName === "TD");
      if (!label || rows.some((row) => row.cells.length !== 2)) return;
      const before = table.getBoundingClientRect().width;
      if (!before) return;
      table.classList.add("is-hugged");
      const { width } = table.getBoundingClientRect();
      const share = label.cells[0].getBoundingClientRect().width / width;
      if (share > HUG_SHARE || width > before * 1.002) {
        table.classList.remove("is-hugged");
      }
    });
};

export const fitItemsToScreen = (root: ParentNode = document): void => {
  removeHiddenSymbol(root);
  fitDetails(root);
  hugDescriptionLabels(root);
  const printing =
    typeof window.matchMedia === "function" &&
    window.matchMedia("print").matches;
  root.querySelectorAll<HTMLElement>(".tb-items").forEach((table) => {
    if (typeof ResizeObserver === "function") {
      tableWatch ??= new ResizeObserver(refitSoon);
      tableWatch.observe(table);
    }
    const width = document.documentElement.clientWidth;
    let layout = "";
    if (!printing && table.parentElement && width < PAPER_WIDTH) {
      layout = width < PHONE_WIDTH ? "is-cards" : "is-grid";
    }
    // Only a change of layout touches the classes, so the table's own resize does not loop.
    const show = (name: string) =>
      ["is-cards", "is-grid"].forEach((entry) =>
        table.classList.toggle(entry, entry === name)
      );
    show(layout);
    // Many figure columns run past a tablet's width even so (nine on a CGST + SGST invoice cut
    // the Total): each item is a card there too.
    const frame = table.parentElement;
    if (
      layout === "is-grid" &&
      frame &&
      frame.scrollWidth > frame.clientWidth + 1
    ) {
      show("is-cards");
    }
  });
  // The preview's A4 sheet, on the layout just chosen (print sets its own stretch). Measured
  // without the filler and set to the same height again, so the table's resize does not loop.
  if (!printing) stretchItemTable(root);
  root.querySelectorAll<HTMLElement>(".tb-widget-table").forEach((section) => {
    const table = section.querySelector<HTMLTableElement>(".ceres-table");
    if (!table) return;
    labelSummaryCells(table);
    // Stacked on a phone, and wherever the table, laid out whole, is wider than its part: at
    // 580-680 px a batch or payment summary ran past the frame and was cut at its edge (user,
    // 2026-11-19: "these little little cuts"). Print keeps the table (cropped, never shrunk).
    let stacked = false;
    if (!printing) {
      section.classList.remove("is-stacked");
      const room = section.clientWidth;
      stacked =
        document.documentElement.clientWidth < PHONE_WIDTH ||
        (room > 0 && table.scrollWidth > room + 0.5);
    }
    section.classList.toggle("is-stacked", stacked);
  });
};

/* Runs the after-render fixes each time the renderer draws the document or the window resizes. */
/*
 * HSN and Tax Summary columns share the width equally (user request, 2026-10-23). The shared
 * widget gives the "Total Tax In Words" row colspan 99, which a fixed-layout table reads as 99
 * columns; it is set to the table's real column count, then the table is marked even
 * (styles.css lays it out fixed only then).
 */
const SUMMARY_EVEN =
  '.tb-widget-table:is([data-section="hsn"], [data-section="tax-summary"]) .ceres-table';

export const evenSummaryColumns = (root: ParentNode = document): void => {
  root.querySelectorAll<HTMLTableElement>(SUMMARY_EVEN).forEach((table) => {
    const columns = Math.max(
      0,
      ...Array.from(table.rows)
        .filter(
          (row) => !Array.from(row.cells).some((cell) => cell.colSpan > 20)
        )
        .map((row) =>
          Array.from(row.cells).reduce((sum, cell) => sum + cell.colSpan, 0)
        )
    );
    if (!columns) return;
    table.querySelectorAll<HTMLTableCellElement>("td, th").forEach((cell) => {
      if (cell.colSpan > columns) cell.colSpan = columns;
    });
    table.classList.add("is-even");
  });
};

/*
 * A script face (mapScript: --tb-script-font) is only a fallback, and Chrome fetches a fallback
 * face once it lays out text that needs it: the PDF service printed before that fetch ended, so
 * a Khmer party name printed as empty boxes (E-commerce, real PDF, 1 Nov 2026). Each face is
 * asked for as soon as its stylesheet is in, for the characters the document uses.
 */
/*
 * Refrens' PDF service can be in print media before the template renders (2026-11-01, real
 * PDFs): the print media change never fires there, so the print steps (totals split, stretch)
 * set up in registerTtbTechnologiesPrint also run on every render and refit made in print media,
 * outside a browser's own print.
 */
let printLayoutHook: (() => void) | undefined;
const runPrintLayoutIfPrinting = (): void => {
  if (
    !printLayoutHook ||
    browserPrinting ||
    typeof window.matchMedia !== "function" ||
    !window.matchMedia("print").matches
  ) {
    return;
  }
  printLayoutHook();
};

/*
 * The PDF service stamps an every-page letterhead and footer image across the paper's whole
 * width, but keeps a page margin for it only as tall as the image at the A4 portrait width less
 * both side margins (smaller still under a text-scale zoom below 1). So the stamp came out taller
 * than its margin and covered the top of every page: the title row's rule and, at text scale
 * 0.8, the title (2026-12-22, a 2000 × 400 letterhead), and much more on a wider page (real PDF
 * 2026-11-02, A4 landscape: 169 pt stamped in a 135 pt margin). The difference, and 4 px, is
 * kept free at the top and foot of every page (a row in the page frame's header and footer,
 * styles.css .tb-stamp-room).
 */
const A4_PORTRAIT_WIDTH = (210 / 25.4) * 96;
const STAMP_SLACK = 4;

export const placeStampRoom = (root: ParentNode = document): void => {
  const doc = root.querySelector<HTMLElement>(".tb-doc");
  if (!doc) return;
  const paper = parseFloat(doc.dataset.tbPaperWidth || "");
  const zoom =
    printZoom() *
    (parseFloat(getComputedStyle(doc).getPropertyValue("--tb-print-scale")) ||
      1);
  // A zoom below 1 may shrink the service's margin with the page; one above 1 does not grow it.
  const marginZoom = Math.min(1, printZoom());
  const side = parseFloat(doc.dataset.tbSideMargin || "") || 0;
  const room = (img: HTMLImageElement | null): number => {
    if (!img || !(paper > 0)) return 0;
    if (!img.complete || !img.naturalWidth) {
      img.addEventListener(
        "load",
        () => {
          placeStampRoom(root);
          runPrintLayoutIfPrinting();
        },
        { once: true }
      );
      return 0;
    }
    const aspect = img.naturalHeight / img.naturalWidth;
    const stamp = paper * aspect;
    const margin =
      Math.max(0, A4_PORTRAIT_WIDTH - 2 * side) * aspect * marginZoom;
    return stamp > margin ? (stamp - margin + STAMP_SLACK) / zoom : 0;
  };
  const top = room(
    doc.querySelector<HTMLImageElement>(
      ".tb-page-frame-header .tb-letterhead.no-dibella:not(.is-empty) img"
    )
  );
  const bottom = room(
    doc.querySelector<HTMLImageElement>(
      ".tb-page-frame-footer .tb-footer-spacer.no-dibella:not(.is-empty) img"
    )
  );
  doc.style.setProperty("--tb-stamp-top", `${compactDecimal(top)}px`);
  doc.style.setProperty("--tb-stamp-bottom", `${compactDecimal(bottom)}px`);
  // The same room outside the document (the print watermark on the body), under the html zoom
  // only (styles.css: the watermark keeps between the letterhead and the footer).
  const docScale =
    parseFloat(getComputedStyle(doc).getPropertyValue("--tb-print-scale")) || 1;
  document.documentElement.toggleAttribute(
    "data-tb-stamp-room",
    top > 0 || bottom > 0
  );
  const page = document.documentElement.style;
  page.setProperty(
    "--tb-stamp-page-top",
    `${compactDecimal(top * docScale)}px`
  );
  page.setProperty(
    "--tb-stamp-page-bottom",
    `${compactDecimal(bottom * docScale)}px`
  );
};

/*
 * A business's chosen "Inter" (template.bodyFont / titleFont): the renderer loads it from Google
 * Fonts as the variable font, which Chrome's PDF writes as Type 3 glyphs, heavier and blurred
 * (user, 2026-12-22, Professional). The document takes the template's static faces instead
 * ("Ceres Inter", styles.css); any other font stays as chosen.
 */
const STATIC_INTER = "'Ceres Inter', sans-serif";

export const staticInter = (): void => {
  if (typeof document === "undefined") return;
  const doc = document.querySelector<HTMLElement>(".tb-doc");
  if (!doc) return;
  const host = getComputedStyle(doc.parentElement || document.documentElement);
  ["--subtitle-font", "--title-font"].forEach((name) => {
    const first = (host.getPropertyValue(name) || "")
      .split(",")[0]
      .trim()
      .replace(/^['"]|['"]$/g, "");
    if (first.toLowerCase() === "inter") {
      doc.style.setProperty(name, STATIC_INTER);
    } else if (doc.style.getPropertyValue(name) === STATIC_INTER) {
      doc.style.removeProperty(name);
    }
  });
};

const requestedScriptFonts = new Set<string>();
export const loadScriptFonts = (): void => {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  const doc = document.querySelector<HTMLElement>(".tb-doc");
  const list = doc?.style.getPropertyValue("--tb-script-font") || "";
  if (!doc || !list.trim()) return;
  const sample = doc.textContent || "";
  list
    .split(",")
    .map((name) => name.trim().replace(/^['"]|['"]$/g, ""))
    .filter(Boolean)
    .forEach((name) => {
      [400, 500, 600, 700].forEach((weight) => {
        const key = `${weight} ${name}`;
        if (requestedScriptFonts.has(key)) return;
        document.fonts
          .load(`${weight} 16px "${name}"`, sample)
          // No face yet (its stylesheet still on the way): asked again on the next run.
          .then((faces) => {
            if (faces.length) requestedScriptFonts.add(key);
          })
          .catch(() => {});
      });
    });
};

/*
 * A browser's own print (Ctrl+P, Lydia's print button) takes the document's side margins
 * (pdfOptions.xMargins), as Refrens' PDF service does, instead of the browser's 1 cm: an @page
 * margin. Top and bottom are 0 so Chrome prints no date / title / URL / page-number stamps
 * (user, 2026-11-02); the page frame's margin rows put 1 cm back. The print size's html zoom scales a browser's @page
 * margins with it (1 cm printed 12 mm at 1.2, 2026-11-02), so they are written divided by it.
 * Never in the PDF service (body.isDibella), which sets its own page margins.
 */
const BROWSER_PAGE_STYLE_ID = "tb-browser-page";
export const applyBrowserPrintPage = (): void => {
  if (typeof document === "undefined") return;
  const doc = document.querySelector<HTMLElement>(".tb-doc");
  const existing = document.getElementById(BROWSER_PAGE_STYLE_ID);
  const side = Number(doc?.dataset.tbSideMargin);
  if (
    !doc ||
    document.body?.classList.contains("isDibella") ||
    !Number.isFinite(side) ||
    side < 0
  ) {
    existing?.remove();
    return;
  }
  const zoom = printZoom();
  const cm = (value: number) => `${compactDecimal(value / zoom)}cm`;
  const px = (value: number) => `${compactDecimal(value / zoom)}px`;
  // Top and bottom 0: Chrome prints no stamps there; the page frame's margin rows (styles.css)
  // give each page its 1 cm back, sized in the document's own pixels. A Long PDF keeps 1 cm.
  const pageZoom =
    zoom *
    (parseFloat(getComputedStyle(doc).getPropertyValue("--tb-print-scale")) ||
      1);
  doc.style.setProperty("--tb-page-zoom", compactDecimal(pageZoom));
  const vertical = doc.classList.contains("is-pageless") ? cm(1) : "0";
  const size = doc.dataset.tbPageSize;
  const css = `@page { ${
    size && !doc.classList.contains("is-pageless") ? `size: ${size}; ` : ""
  }margin: ${vertical} ${px(side)}; }`;
  if (existing?.textContent === css) return;
  const style = existing ?? document.createElement("style");
  style.id = BROWSER_PAGE_STYLE_ID;
  style.textContent = css;
  if (!existing) document.head.appendChild(style);
};

/*
 * The bottom parts (template.hbs tb-lines): the bank (Terms | Bank and UPI) or the signature
 * (Additional Information | signature) sits in a cell spanning rows of the left half. Spanning
 * every row, it kept the whole part on one page in print: a long list of terms went whole to the
 * next page and left most of a page empty, and a last-page footer that did not fit went to a
 * page of its own, taking the part's bottom rule with it. The cell spans only the rows level
 * with it, so the other rows break across pages one by one and each page's piece closes: the
 * bank from the part's first row down, the signature from the part's last row up (it stays at
 * the part's foot). Measured with the cell back on the first row spanning every row (the rows
 * at their own heights).
 */
export const fitSideSpans = (root: ParentNode = document): void => {
  root
    // Terms | bank only: Additional Information | signature is one row (template.hbs).
    .querySelectorAll<HTMLTableSectionElement>(
      ".tb-bottom:not(.tb-closing) .tb-lines > tbody"
    )
    .forEach((body) => {
      const side = body.querySelector<HTMLTableCellElement>(
        ":scope > tr > td.tb-bottom-side"
      );
      const rows = Array.from(body.rows);
      if (!side || rows.length < 2) return;
      const topRule = rows[0].querySelector(":scope > td.tb-bottom-side-top");
      if (side.parentElement !== rows[0]) rows[0].appendChild(side);
      topRule?.remove();
      side.rowSpan = rows.length;
      const lastCell = rows[rows.length - 1].querySelector<HTMLElement>(
        ":scope > td.tb-line-cell"
      );
      lastCell?.style.removeProperty("height");
      lastCell?.classList.remove("is-grown");
      // Stacked (a narrow page: the cells are blocks): the cell stays where the markup reads.
      if (getComputedStyle(side).display !== "table-cell") return;
      const parts = Array.from(side.children).filter(
        (part) => getComputedStyle(part).display !== "none"
      );
      const tall = (part: Element) => part.getBoundingClientRect().height;
      const need = parts.reduce((sum, part) => sum + tall(part), 0);
      // The rows at their own heights, the side cell out of the way: spanning them, a taller
      // side cell had its extra height shared out over every row, the terms spread down the
      // column (real Refrens PDF, user 2026-11-19).
      side.style.display = "none";
      const boxes = rows.map((row) => row.getBoundingClientRect());
      const ownHeight = lastCell ? lastCell.getBoundingClientRect().height : 0;
      side.style.removeProperty("display");
      const atFoot = Boolean(body.closest(".tb-closing"));
      // Taller than every row: the part's closing row takes the difference, the lines keep
      // their own heights at the top (Terms beside the bank; Additional Information beside the
      // signature, as Refrens' own TtbTechnologies: user 2026-11-19 "isko thoda dense karo").
      const allRows = boxes[boxes.length - 1].bottom - boxes[0].top;
      if (lastCell && need > allRows + 0.5) {
        // Measured on the page, set in the document's own pixels (the print zoom between).
        const table = body.parentElement as HTMLElement;
        const zoom =
          table.getBoundingClientRect().width / (table.offsetWidth || 1) || 1;
        lastCell.style.height = `${(ownHeight + need - allRows) / zoom}px`;
        lastCell.classList.add("is-grown");
      }
      let span = 1;
      if (atFoot) {
        const { bottom } = boxes[boxes.length - 1];
        while (
          span < rows.length &&
          bottom - boxes[rows.length - span].top < need - 0.5
        ) {
          span += 1;
        }
        if (span < rows.length) {
          rows[rows.length - span].appendChild(side);
          // The part's top rule over the right half, which the cell drew from the first row.
          const rule = document.createElement("td");
          rule.className = "tb-bottom-side-top";
          rule.setAttribute("aria-hidden", "true");
          rows[0].appendChild(rule);
        }
      } else {
        const { top } = boxes[0];
        while (
          span < rows.length &&
          boxes[span - 1].bottom - top < need - 0.5
        ) {
          span += 1;
        }
      }
      side.rowSpan = span;
    });
};

export const registerTtbTechnologiesWords = (): void => {
  const state = window as typeof window & { tbWordsRegistered?: boolean };
  if (state.tbWordsRegistered || typeof document === "undefined") return;
  state.tbWordsRegistered = true;
  let timer = 0;
  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      removeHiddenSymbol();
      prepareReadableStylesheet();
      applyBrowserPrintPage();
      loadScriptFonts();
      staticInter();
      syncPrintWidths();
      respellTaxWords();
      evenSummaryColumns();
      fitSideSpans();
      fitItemsToScreen();
      runPrintLayoutIfPrinting();
    }, 0);
  };
  const start = () => {
    const output = document.getElementById("documentOutput");
    if (!output) return;
    new MutationObserver(schedule).observe(output, { childList: true });

    // A window resized, an image or a font arriving later changes the table's width.
    window.addEventListener("resize", schedule);
    document.addEventListener("load", schedule, true);
    document.fonts?.ready.then(schedule);
    // Lydia's live updates change the colours, fonts, text scale and letterhead in place,
    // without drawing the document again: laid out again once the renderer has applied them.
    window.addEventListener("message", (event) => {
      const { type } = asRecord(event.data);
      if (type === "lydia:template-update" || type === "lydia:invoice-update") {
        schedule();
      }
    });
    schedule();
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else start();
  // A description drawn after the render (the Markdown viewer) changes the table's width: the
  // table is fitted again. The whole page is watched, as the renderer may add #documentOutput
  // later; only classes change in a fit, which this observer does not watch.
  if (typeof MutationObserver === "function") {
    new MutationObserver(refitSoon).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  }
};

/*
 * Placed when the print layout applies (the print media query turning on: Chrome lays the
 * pages out first, so the measurement is the printed one) and cleared when it ends. Inside
 * Lydia too (isLydiaMode is the editor's preview, not the Pageless PDF); only a Pageless
 * document (.is-pageless: one page as tall as the content) needs no placing.
 */
export const registerTtbTechnologiesPrint = (): void => {
  const state = window as typeof window & { tbPrintRegistered?: boolean };
  if (state.tbPrintRegistered || typeof window.matchMedia !== "function") {
    return;
  }
  state.tbPrintRegistered = true;
  // Lydia's print size, changed live (syncPrintWidths).
  if (typeof MutationObserver === "function") {
    new MutationObserver(() => {
      syncPrintWidths();
      applyBrowserPrintPage();
    }).observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  const pageless = () => Boolean(document.querySelector(".tb-doc.is-pageless"));
  // A Pageless PDF (one page as tall as the content) places nothing on pages.
  // A Long PDF: no page layout, but a table wider than the paper is cut there all the same.
  const pagelessLayout = () => {
    markCroppedTable();
  };
  // The totals are lined up last, on the fitted and split item columns. The preview's filler
  // goes first (stretchOnScreen), so the print steps measure the document as it prints.
  const printLayout = () => {
    hugDescriptionLabels();
    fitSideSpans();
    placeStampRoom();
    if (!keepPreparedStretch()) {
      document.querySelector(".tb-doc")?.classList.remove("is-filled");
    }
    // A browser's own print counted its pages from the prepared layout (prepareBrowserPrint):
    // on a page its dialog turned, the totals laid out again at that width came out shorter
    // than counted, and the printout ended in blank pages (user, 2026-11-03, landscape).
    if (!(keepPreparedStretch() && pageTurned())) {
      joinTotals();
      splitTotals();
    }
    markCroppedTable();
    stretchItemTable();
  };
  printLayoutHook = () => {
    fitItemsToScreen();
    // A Long PDF skips the page layout, but its table is cut at the paper's edge all the same.
    markCroppedTable();
    if (!pageless()) printLayout();
  };
  window.matchMedia("print").addEventListener("change", (event) => {
    fitItemsToScreen();
    if (pageless()) {
      pagelessLayout();
      return;
    }
    if (event.matches) {
      printLayout();
      placeFootersOnPageEdge();
    } else {
      fitSideSpans();
      joinTotals();
      stretchItemTable();
      resetFootersOnPageEdge();
    }
  });
  // A browser's own print counts its pages before the listener above runs: the same layout is
  // prepared first (prepareBrowserPrint), so the count is the printed one.
  window.addEventListener("beforeprint", () => {
    browserPrinting = true;
    // The page rule once more, as the print starts: top and bottom 0, so Chrome has no room
    // for its date / title / URL / page-number stamps (user, 2026-11-12, Refrens app print).
    applyBrowserPrintPage();
    prepareBrowserPrint(pageless() ? pagelessLayout : printLayout);
  });
  window.addEventListener("afterprint", () => {
    browserPrinting = false;
    document
      .querySelectorAll(".tb-doc.is-browser-print")
      .forEach((doc) => doc.classList.remove("is-browser-print"));
    resetFootersOnPageEdge();
    fitSideSpans();
    stretchItemTable();
  });
};

/*
 * Descriptions and notes drawn before the shared Markdown viewer's editor has loaded: the
 * widget prints the raw text first ("| MODEL NUMBER | ..."), which drops the script holding its
 * payload, so it can never draw the table afterwards. The dropped script is kept here and put
 * back once the editor is there; the widget then draws itself as usual.
 */
export const registerTtbTechnologiesMarkdown = (): void => {
  if (typeof window === "undefined" || typeof MutationObserver === "undefined")
    return;
  const waiting = new Map<HTMLElement, Element>();
  const redraw = () => {
    if (!(window as any).toastui?.Editor) return;
    waiting.forEach((script, widget) => {
      waiting.delete(widget);
      if (!widget.isConnected || widget.dataset.mvInitialized !== "fallback")
        return;
      widget.style.removeProperty("white-space");
      widget.replaceChildren(script);
    });
  };
  new MutationObserver((records) => {
    records.forEach(({ target, removedNodes }) => {
      const script = Array.from(removedNodes).find(
        (node) => node instanceof Element && node.matches("[data-md-viewer]")
      );
      if (
        script &&
        target instanceof HTMLElement &&
        target.dataset.mvInitialized === "fallback"
      )
        waiting.set(target, script as Element);
    });
    if (waiting.size) redraw();
  }).observe(document.documentElement, { childList: true, subtree: true });
  // The editor's own script has just run ("load" does not bubble, so it is caught on the way).
  document.addEventListener(
    "load",
    (event) => {
      if (event.target instanceof HTMLScriptElement) redraw();
    },
    true
  );
};
