import template from "./template.hbs";
import { normalizeInvoiceTemplateState } from "../../main/invoiceTemplateNormalization";
import {
  registerVirajHelpers,
  registerVirajLogo,
  registerVirajTableFit,
  withGstColumnLabels,
  withRefrensDefaults,
  registerVirajPrint,
  setVirajStylesheetText,
  withMoneyDefaults,
  withTemplateSettings,
} from "./helpers";
import "./styles.css";
// Register only the widgets template.hbs uses.
import "../../widgets/date-time";
import "../../widgets/markdown-viewer";
import "../../widgets/currency-format";
import "../../widgets/image";
import "../../widgets/subtotal";
import "../../widgets/tax-summary";
import "../../widgets/hsn-summary";
import "../../widgets/invoice-status";
import "../../widgets/phone-number";
import "../../widgets/refrens-branding";
import "../../widgets/watermark";

// The same CSS as text, for print measurements (helpers withReadableStylesheet); css-loader
// inline, as this repo has no ?raw rule. An ES module from css-loader comes back with the
// text as its default export.
/* eslint-disable @typescript-eslint/no-var-requires, import/no-webpack-loader-syntax, import/no-unresolved */
const virajCssModule:
  | string
  | {
      default: string;
    } = require('!!css-loader?{"exportType":"string","import":false,"url":false}!./styles.css');
/* eslint-enable @typescript-eslint/no-var-requires, import/no-webpack-loader-syntax, import/no-unresolved */
const virajCss =
  typeof virajCssModule === "string" ? virajCssModule : virajCssModule.default;

setVirajStylesheetText(virajCss);
registerVirajHelpers(window.Handlebars);
registerVirajPrint();
registerVirajLogo();
registerVirajTableFit();

// Export template to global for main renderer to consume
// Host template settings onto the document, the shared normalizer, then the document's
// decimal places made explicit (helpers.ts).
window.CeresTemplateDataMapper = ((
  payload: Parameters<typeof normalizeInvoiceTemplateState>[0]
) =>
  withMoneyDefaults(
    normalizeInvoiceTemplateState(
      withGstColumnLabels(withRefrensDefaults(withTemplateSettings(payload)))
    )
  )) as any;
window.CeresTemplate = template;
