import template from "./template.hbs";
import { normalizeInvoiceTemplateState } from "../../main/invoiceTemplateNormalization";
import {
  registerDevKripaHelpers,
  registerDevKripaImages,
  registerDevKripaThemeContrast,
  registerDevKripaPrint,
  registerDevKripaWords,
  setDevKripaStylesheetText,
  withGstColumnLabels,
  withMoneyDefaults,
  withRefrensDefaults,
  withTemplateSettings,
} from "./helpers";
// eslint-disable-next-line import/no-duplicates
import "./styles.css";
// Register only the widgets template.hbs uses.
import "../../widgets/date-time";
import "../../widgets/markdown-viewer";
import "../../widgets/currency-format";
import "../../widgets/image";
import "../../widgets/subtotal";
import "../../widgets/tax-summary";
import "../../widgets/hsn-summary";
import "../../widgets/payment-table";
import "../../widgets/invoice-status";
import "../../widgets/phone-number";
import "../../widgets/refrens-branding";
import "../../widgets/watermark";
// The same CSS as text, for print measurements (helpers withReadableStylesheet).
// css-loader inline, as this repo has no ?raw rule.
const devkripaCss: string =
  // css-loader's string export is the default one.
  // eslint-disable-next-line import/no-webpack-loader-syntax, @typescript-eslint/no-var-requires, import/no-unresolved
  require('!!css-loader?{"exportType":"string","import":false,"url":false}!./styles.css').default;

setDevKripaStylesheetText(devkripaCss);
registerDevKripaHelpers(window.Handlebars);
registerDevKripaPrint();
registerDevKripaImages();
registerDevKripaThemeContrast();
registerDevKripaWords();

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
