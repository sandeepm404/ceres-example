/*
 * Ferry ticket: one ticket per line item, on every document type.
 *
 *   Title              document title
 *   Passenger          Billed To name (Billed By on the purchase side)
 *   No. of Passengers  the line's quantity, exactly as entered
 *   Date               document date
 *   Route              the line's item name
 *   Departure Location custom item column labelled "Departure Location"
 *   Boat               custom item column labelled "Boat"
 *
 * The logo is part of the artwork. A field without a value prints neither label nor icon.
 */
type UnknownRecord = Record<string, unknown>;

type TicketField = { key: string; icon: string; label: string; value: string };

export type FerryTicket = {
  title: string;
  /* Set smaller, so it stays clear of the gold wave. */
  longTitle: boolean;
  rows: { key: string; fields: TicketField[] }[];
  stub: { label: string; value: string }[];
};

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

const asRecord = (value: unknown): UnknownRecord =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};

const asArray = (value: unknown): UnknownRecord[] =>
  Array.isArray(value) ? value.map(asRecord) : [];

const text = (value: unknown): string =>
  typeof value === "string" || typeof value === "number"
    ? String(value).trim()
    : "";

const labelKey = (value: unknown): string =>
  text(value)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/* Minutes east of UTC in Refrens' "+05:30" form. */
const offsetMinutes = (value: unknown): number => {
  const match = text(value).match(/^([+-]?)(\d{1,2}):?(\d{2})?$/);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3] || 0);
  return match[1] === "-" ? -minutes : minutes;
};

const dayText = (day: Date): string => {
  const month = MONTHS[day.getUTCMonth()];
  return `${day.getUTCDate()} ${month} ${day.getUTCFullYear()}`;
};

/* The instant moved so that its UTC day is the calendar day in this time zone. */
const inTimeZone = (time: number, timeZone: string): Date | null => {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).formatToParts(new Date(time));
    const part = (type: string) =>
      Number(parts.find((entry) => entry.type === type)?.value);
    return new Date(Date.UTC(part("year"), part("month") - 1, part("day")));
  } catch {
    return null; // not a known time zone
  }
};

/*
 * The document date as "21 Dec 2026", on the business's own calendar day whatever the viewer's
 * time zone. Refrens stores midnight in the business's zone (19:00 UTC the day before in Malé)
 * and does not always send ownerOffset, so the owner's time zone comes next.
 */
export const ticketDate = (invoice: UnknownRecord): string => {
  const value = text(invoice.invoiceDate);
  const time = value ? new Date(value).getTime() : NaN;
  if (Number.isNaN(time)) return "";
  if (text(invoice.ownerOffset)) {
    return dayText(new Date(time + offsetMinutes(invoice.ownerOffset) * 60000));
  }
  const zone =
    text(asRecord(invoice.owner).timeZone) ||
    text(asRecord(invoice.business).timeZone);
  return dayText((zone && inTimeZone(time, zone)) || new Date(time));
};

/* A purchase order and an expenditure hold the other party in Billed By. */
export const isPurchaseSide = (invoice: UnknownRecord): boolean =>
  text(invoice.billType).toUpperCase() === "PURCHASEORDER" ||
  invoice.isExpenditure === true ||
  invoice.isQuickExpenditure === true;

/* The line's value in the visible column with this label (Refrens keys columns at random). */
const columnValue = (
  invoice: UnknownRecord,
  item: UnknownRecord,
  label: string
): string => {
  const wanted = labelKey(label);
  return (
    asArray(invoice.columns)
      .filter(
        (column) =>
          column.isHidden !== true && labelKey(column.label) === wanted
      )
      .map((column) => {
        const key = text(column.key);
        return text(asRecord(item.custom)[key]) || text(item[key]);
      })
      .find(Boolean) || ""
  );
};

/* Trips only: no group headings, group totals or additional charges. */
const isTrip = (item: UnknownRecord): boolean =>
  item.group !== true &&
  item.isGroupItemTotalRow !== true &&
  item.isAdditionalCharge !== true;

export const buildFerryTickets = (source: unknown): FerryTicket[] => {
  const root = asRecord(source);
  const invoice = root.invoice ? asRecord(root.invoice) : root;
  const party = isPurchaseSide(invoice) ? invoice.billedBy : invoice.billedTo;
  const passenger = text(asRecord(party).name);
  const title = text(invoice.invoiceTitle);
  const date = ticketDate(invoice);
  const filled = <T extends { value: string }>(fields: T[]): T[] =>
    fields.filter((field) => field.value);

  return asArray(invoice.items)
    .filter(isTrip)
    .map((item) => {
      const count = text(item.quantity);
      const route = text(item.name);
      const boat = columnValue(invoice, item, "Boat");
      const departure = columnValue(invoice, item, "Departure Location");
      const row = (key: string, fields: TicketField[]) => ({
        key,
        fields: filled(fields),
      });
      return {
        title,
        longTitle: title.length > 14,
        rows: [
          row("people", [
            {
              key: "passenger",
              icon: "person",
              label: "Passenger",
              value: passenger,
            },
            {
              key: "count",
              icon: "people",
              label: "No. of Passengers",
              value: count,
            },
          ]),
          row("trip", [
            { key: "date", icon: "cal", label: "Date", value: date },
            { key: "route", icon: "route", label: "Route", value: route },
            {
              key: "departure",
              icon: "pin",
              label: "Departure Location",
              value: departure,
            },
          ]),
          row("vessel", [
            { key: "boat", icon: "boat", label: "Boat", value: boat },
          ]),
        ].filter((entry) => entry.fields.length > 0),
        stub: filled([
          { label: "Route", value: route },
          { label: "Date", value: date },
          { label: "Passengers", value: count },
          { label: "Boat", value: boat },
        ]),
      };
    });
};

export const registerFerryTicketHelpers = (handlebars: {
  registerHelper: (name: string, helper: (value: unknown) => unknown) => void;
}): void => {
  handlebars.registerHelper("ferryTickets", (value: unknown) =>
    buildFerryTickets(value)
  );
};

/*
 * A browser print keeps Chrome's own date / address stamps off the sheet: no page margin, and
 * each ticket carries its own. The PDF service sets its margins itself, so it is left alone.
 */
export const installFerryTicketPrint = (): void => {
  if (/[?&]isDibellaMode=/.test(window.location.search)) return;
  const style = document.createElement("style");
  style.textContent =
    "@media print{@page{margin:0}.ft-slot,.ft-slot:last-child{padding:10mm 10mm 0}}";
  document.head.appendChild(style);
};
