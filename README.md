# Operations software · Mohamed Elsayed

Working tools for retail, clinics and warehouse operations. Live showcase: https://mohamed20741.github.io/ops-projects/ (also served at https://mohamed-elsayed-operations.vercel.app)

## The apps

| App | What it does | Live |
| --- | --- | --- |
| Sandouq · صندوق | Point of sale and branch stock for small retail chains: counter sales, stock per branch, transfers confirmed by both sides. | https://cashier-erp.vercel.app |
| Raseed · رصيد | Multi-location inventory with channel orders: warehouse, showrooms and vans on one stock picture, append-only movement ledger. | https://raseed-inventory.vercel.app |
| Daftar · دفتر | Shop accounting in Arabic: sales, purchases, expenses, cash box, customer and supplier balances, VAT closing, financial statements. | https://daftar-sage-eight.vercel.app |
| Shifa · شفاء | Clinic management: appointments and queue, patient file, prescriptions and labs, tax invoices with the insurance share, packages, daily cash close. | https://shifa-clinic-two.vercel.app |
| Wasefa · وصفة | Pharmacy management: barcode sales, batch and expiry control with FEFO, shifts, ZATCA Phase 1 invoice QR, receivables. | https://wasefa-pharmacy.vercel.app |

Demo accounts are kept in the password vault. Sandouq shows its demo account on the app's own sign-in screen; Raseed opens in demo mode where you pick a role.

Screens and numbers in the demos are test data, not measured business results.

## Integration status, stated exactly

- **Raseed:** the Shopify integration is tested end to end against a development store. Zid and Salla are not connected yet, and their order rows in the demo are example data.
- **Shifa:** the invoice prints a ZATCA Phase 1 QR. There is no Phase 2 and no certification.
- **Wasefa:** the invoice carries a ZATCA Phase 1 QR. There is no Phase 2 and no certification.

## Page

One page with six sections, navigable without JavaScript: Overview, Apps, Sandouq, Raseed, Dashboards & tools, Contact & CV. Each section has its own URL (`#apps`, `#contact`, ...) and the overview is the default when the URL names none. Screenshots live in `assets/` and are captured from the running apps.
