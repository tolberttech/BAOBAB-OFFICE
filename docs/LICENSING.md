# Licensing report

This is an engineer's reading, not legal advice.

## What ships

175 open-source packages, all under licences that allow use in a product that is sold: MIT (154), ISC (8), BlueOak-1.0.0 (6), BSD-3-Clause (4), Apache-2.0 (3). Their texts are in `THIRD_PARTY_NOTICES.txt`. `npm run notices` rebuilds it, and fails if a package arrives under a licence that has not been approved. CI runs it.

Also in the Docker image, as separate programs: LibreOffice (MPL-2.0), Node.js (MIT) and the Liberation, Carlito, Caladea and Noto fonts (OFL or Apache-2.0). They are unchanged and not linked into our code.

Used only for testing: axe-core (MPL-2.0), Playwright (Apache-2.0).

Baobab Office itself is marked `UNLICENSED`, meaning all rights are reserved, until its owner chooses.

## What was considered and not used

| Software | Licence | Finding |
| --- | --- | --- |
| HyperFormula 4 | Proprietary | Cannot be used in Sheets without buying it. We write our own formula engine. |
| ONLYOFFICE Docs Community | AGPL v3 | Limited to 20 simultaneous editing connections. Changing it obliges us to publish the changes. More users, or our own brand, need the paid Developer Edition. Its branding terms were not confirmed. |
| Collabora Online | MPL-2.0 and others | The free edition (CODE) is meant for a limited number of people; the supported edition is paid per user per year. Joins through WOPI. |

Sources, read in December 2026: [ONLYOFFICE Community](https://helpcenter.onlyoffice.com/docs/faq/docs-community.aspx), [ONLYOFFICE editions](https://www.onlyoffice.com/compare-editions), [ONLYOFFICE Developer licensing](https://www.componentsource.com/product/onlyoffice-docs-developer/licensing), [Collabora questions](https://www.collaboraonline.com/faqs/), [CODE release notes](https://www.collaboraonline.com/code-26-04-release-notes/).

If customers need exact Word layout, either can be added through WOPI as an optional online editor beside Writer. That is a purchase and a commitment, so it is the owner's decision. Ask for a written quote first; no prices are repeated here because they change.

Sheets calculates with our own engine. HyperFormula, the usual choice, needs a paid licence or the GPL. Number formats use `ssf` (Apache-2.0).

The font STIX Two Math (OFL-1.1), for equations, is part of the app and unchanged.

Microsoft, Word, Excel, Calibri and Cambria are trademarks of Microsoft. Font names are kept in documents, but the fonts are not included: Carlito and Caladea have the same letter widths and take their place.
