# Public Records Leads: Door Locks Direct

A lead dashboard for Door Locks Direct. It pulls real records from government
open-data services, turns each one into a scored lead with whatever contact
details the record carries, and matches it to products from the store's own
catalog. The demo area is the Houston metro, with Austin added as a second
market because its permit feed publishes contractor phone numbers.

## What is on the page

- **Leads.** Every lead has a trigger date, source, lead type, quality score
  (High, Medium, Low), and contact details: phone, email, named contact,
  street address and mailing address, where the source publishes them. Filter
  by date, source, type, quality, contact method and status; export to CSV.
- **Lead detail.** Contact block, why the lead is timely, the score breakdown,
  every field from the record, a link to the source record, suggested products
  with live prices, and an outreach draft (email, call notes or postcard).
- **Sources.** Per-source counts and what each one provides, and a list of
  sources that were checked and not used.
- **Catalog.** Every product in the store's sitemap, by type and brand.
- **Method.** The scoring model, what is and is not collected, known gaps.

## Sources

| Source | Publisher | Contact fields |
| --- | --- | --- |
| Sales tax permits | Texas Comptroller | Business name, address |
| New business entities | Texas Comptroller | Business name, mailing address |
| Assisted apartment communities | HUD | Manager name, title, phone, email, addresses |
| Fort Bend deed transfers | Fort Bend Central Appraisal District | Property and mailing address |
| Brazoria deed transfers | Brazoria County Appraisal District | Property and mailing address |
| Pearland building permits | City of Pearland | Job site address |
| Austin building permits | City of Austin | Contractor company, contact, phone |

None needs a key or a login.

## Privacy

- Companies and the business contacts an agency publishes are shown as-is.
- Private homeowners are never named. The owner's name is dropped before the
  record is written to `data/leads.js`; mail is addressed to "The New
  Homeowner".
- Homeowner phone numbers and emails are not in any public record and are not
  collected. A licensed append service is the route if they are wanted.

## Data window

The dashboard shows a fixed snapshot: records whose trigger date falls in the
30 days before the snapshot date shown in the page header. The page does not
contact any source. It has no refresh button and nothing runs on a schedule, so
the data stays as it is until someone deliberately rebuilds the snapshot and
publishes it.

Lead ages and the Timing part of the score are counted to the snapshot date,
not to today.

The scripts that built the snapshot are kept in `scripts/` for reference
(`fetch-leads.mjs`, `fetch-catalog.mjs`; Node 18 or later, no packages). They
do nothing unless run by hand.

## Password

The page asks for a password before it shows anything. This is a soft gate for
a static site: the source is public, so treat it as a courtesy screen and not
as access control.

## Run locally

Serve the folder with any static server and open it. There is no build step.

## Files

```
index.html                 page shell and password gate
css/styles.css             styles, using the store's own colors and typefaces
js/app.js                  dashboard
js/pipeline/               source fetchers and scoring, used by the scripts only
scripts/fetch-leads.mjs    built data/leads.js
scripts/fetch-catalog.mjs  built data/catalog.json and data/catalog.js
data/                      the fixed snapshots the page loads
```

## Known gaps

- Harris County (Houston proper) deed records are not included. The county's
  servers did not answer from the network this was built on.
- Deed dates lag by three to six weeks, and Texas does not disclose sale prices.
- Product type is inferred from the product name.
