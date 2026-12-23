import template from "./template.hbs";
import "./styles.css";
import { installFerryTicketPrint, registerFerryTicketHelpers } from "./helpers";

registerFerryTicketHelpers(window.Handlebars);
installFerryTicketPrint();

// The main renderer hands a template without a data mapper the flattened document.
window.CeresTemplate = template;
