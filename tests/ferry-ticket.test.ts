import HandlebarsRuntime from "handlebars/runtime";
import fixture from "./fixtures/ferry-ticket.json";
import { normalizeInvoicePayload } from "../src/main/invoicePayloadContract";
import template from "../src/templates/ferry-ticket/template.hbs";
import {
  buildFerryTickets,
  registerFerryTicketHelpers,
  ticketDate,
} from "../src/templates/ferry-ticket/helpers";

type Json = Record<string, any>;

const data = (edit?: (invoice: Json) => void): Json => {
  const copy: Json = JSON.parse(JSON.stringify(fixture));
  if (edit) edit(copy.invoice);
  return normalizeInvoicePayload(copy as never) as unknown as Json;
};
const tickets = (edit?: (invoice: Json) => void) =>
  buildFerryTickets(data(edit));
const values = (edit?: (invoice: Json) => void, index = 0): Json =>
  Object.fromEntries(
    tickets(edit)[index].rows.flatMap((row) =>
      row.fields.map((field) => [field.key, field.value])
    )
  );

beforeAll(() => registerFerryTicketHelpers(HandlebarsRuntime));

describe("ferry ticket", () => {
  it("maps every field, main ticket and stub alike", () => {
    expect(values()).toEqual({
      passenger: "Mr. Sample",
      count: "2",
      date: "21 Dec 2026",
      route: "Malé / Fenfushi",
      departure: "In front of the Running Track, Malé",
      boat: "Ocean Speed",
    });
    expect(tickets()[0].title).toBe("FERRY TICKET");
    expect(tickets()[0].stub.map((row) => row.value)).toEqual([
      "Malé / Fenfushi",
      "21 Dec 2026",
      "2",
      "Ocean Speed",
    ]);
  });

  it.each(["QUOTATION", "SALESORDER", "DELIVERYCHALLAN", "CREDITNOTE"])(
    "reads the passenger from Billed To on a %s",
    (billType) =>
      expect(values((i) => Object.assign(i, { billType })).passenger).toBe(
        "Mr. Sample"
      )
  );

  it.each([{ billType: "PURCHASEORDER" }, { isExpenditure: true }])(
    "reads the other party from Billed By on the purchase side %j",
    (change) =>
      expect(values((i) => Object.assign(i, change)).passenger).toBe(
        "Example Ferries"
      )
  );

  it("prints one ticket per line, hidden quick-expenditure lines included", () => {
    const edit = (i: Json) => {
      i.items.push(
        { ...i.items[0], name: "Fenfushi / Malé", quantity: 3, hidden: true },
        { name: "Port fee", quantity: 1, isAdditionalCharge: true },
        { name: "Group", group: true }
      );
    };
    expect(tickets(edit)).toHaveLength(2);
    expect(values(edit, 1)).toMatchObject({
      route: "Fenfushi / Malé",
      count: "3",
    });
  });

  it("drops the label of an empty field and ignores hidden columns", () => {
    const edit = (i: Json) => {
      i.columns[3].isHidden = true;
      i.items[0].custom.k3x9 = " ";
    };
    expect(values(edit)).not.toHaveProperty("boat");
    expect(values(edit)).not.toHaveProperty("departure");
    expect(tickets(edit)[0].rows.map((row) => row.key)).toEqual([
      "people",
      "trip",
    ]);
  });

  it("matches column labels whatever their case or spacing", () => {
    expect(
      values((i) => {
        i.columns[2].label = "departure  location ";
        i.columns[3].label = "BOAT";
      })
    ).toMatchObject({ boat: "Ocean Speed" });
  });

  it("formats the date on the business's day", () => {
    const invoiceDate = "2026-09-04T19:00:00.000Z";
    const zone = { timeZone: "Indian/Maldives" };
    expect(ticketDate({ invoiceDate, ownerOffset: "+05:00" })).toBe(
      "5 Sep 2026"
    );
    expect(ticketDate({ invoiceDate, ownerOffset: "-05:00" })).toBe(
      "4 Sep 2026"
    );
    expect(ticketDate({ invoiceDate, owner: zone })).toBe("5 Sep 2026");
    expect(ticketDate({ invoiceDate, business: zone })).toBe("5 Sep 2026");
    expect(ticketDate({ invoiceDate, owner: { timeZone: "Nowhere" } })).toBe(
      "4 Sep 2026"
    );
    expect(ticketDate({})).toBe("");
    expect(ticketDate({ invoiceDate: "not a date" })).toBe("");
  });

  it("prints nothing that is not on the sample", () => {
    const html = template(data());
    expect(html).toContain("Mr. Sample");
    ["FTN-211226-002", "700", "Not on the ticket", "UNPAID", "barcode"].forEach(
      (extra) => expect(html).not.toContain(extra)
    );
  });
});
