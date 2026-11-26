# Invoice Inbox: invoice processing automation with n8n

An automation that reads incoming invoices, checks them for mistakes, and puts them in front of a person for one-click approval. Nobody types invoice data by hand.

It handles German and EU e-invoices (XRechnung, ZUGFeRD) as well as ordinary PDF invoices, and it runs for free on your own computer.

![Invoice Inbox dashboard with the live workflow](docs/dashboard.png)

**Live demo:** add your Vercel address here after deploying. The demo runs the same reading and checking logic in the browser, so visitors can try it without installing anything. Ordinary PDFs need the full n8n version.

## The problem it solves

Every business receives invoices, and most still process them by hand: open the email, read the PDF, type the numbers into a spreadsheet or accounting tool, check them, and ask someone to approve the payment. That is slow, and mistakes cost real money.

| Problem in the business | What this automation does |
|---|---|
| Staff spend hours typing invoice data | Reads every field automatically in under a second |
| The same invoice gets paid twice | Compares each invoice with earlier ones and flags duplicates |
| Totals on the invoice are wrong | Checks that net + tax equals the total |
| Invoices are missing a tax ID | Flags a missing vendor tax ID before approval |
| Payment deadlines are missed | Flags invoices whose due date has already passed |
| Nobody knows which invoices are waiting | Shows every invoice and its status on one dashboard |
| German and EU e-invoices arrive as XML that people can't read | Reads XRechnung and ZUGFeRD files directly |

### Why e-invoices matter now

Since 1 January 2025, businesses in Germany must be able to receive structured e-invoices for domestic B2B sales, and the duty to send them is being phased in from 2027. Belgium, France and Poland are introducing similar rules. A plain PDF is no longer enough in these cases, so businesses need a way to read the new formats. Check the official guidance for your country before relying on these dates.

## Who it is for

- **Small and mid-sized businesses** that receive more invoices than they want to type.
- **Accounting firms and bookkeepers** who process invoices for many clients.
- **Finance teams** that want a second pair of eyes on every invoice before payment.

## How it works

1. **An invoice arrives** through the dashboard upload. A mailbox trigger is included as an option.
2. **The format is detected**: XRechnung XML, a ZUGFeRD PDF with XML inside, or an ordinary PDF.
3. **The fields are read.** E-invoices are read straight from their XML, so nothing is guessed. Ordinary PDFs are read by AI (Google Gemini).
4. **Five checks run**: required fields, totals, tax ID, duplicates and due date.
5. **The invoice is saved** and shown on the dashboard as "Waiting".
6. **A person approves or rejects it.** The automation prepares the decision; a human makes it.

The dashboard shows the workflow live: each n8n node lights up as the invoice passes through it, with the real result under every node.

## What is in this repository

| Path | What it is |
|---|---|
| `workflow/invoice-inbox.json` | The n8n workflow. Import it into any n8n |
| `dashboard/index.html` | The dashboard: one HTML file, no build step, English and German |
| `dashboard/demo-engine.js` | Demo mode for the public website: the same logic, running in the browser |
| `vercel.json` | Settings for deploying the dashboard to Vercel as a static site |
| `samples/` | 14 made-up test invoices in every supported format |
| `start-n8n.cmd` | Starts n8n on Windows |

## Built with

- **n8n** (self-hosted, free) for the workflow and the built-in data table that stores the invoices
- **JavaScript** in n8n Code nodes for format detection, XML reading and the checks
- **Google Gemini** free tier for ordinary PDFs
- **Plain HTML, CSS and JavaScript** for the dashboard

No paid service is needed.

## Run it yourself

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone <this repository's address>
cd <the folder it created>
npm install
npx n8n import:workflow --input=workflow/invoice-inbox.json
npx n8n publish:workflow --id=InvoiceInbox00001
npx n8n start
```

`npm install` downloads n8n, which is large and can take several minutes.

When n8n says `Editor is now accessible via: http://localhost:5678`, open `dashboard/index.html` in your browser. The top right should say **Connected to n8n**. Drag a file from `samples/` onto the upload box.

The first time you open `http://localhost:5678`, n8n asks you to create an owner account. It is stored only on your computer.

### Switch on the AI step

Ordinary PDFs need a free Google Gemini API key.

1. Create a key at https://aistudio.google.com/apikey.
2. In n8n, open the workflow **Invoice Inbox** and the node **AI reads the PDF**.
3. Under **Credential**, create a new credential, paste the key and save.
4. Click **Publish**.

If Google renames its models, change `gemini-flash-latest` in that node's URL.

## Sample invoices

| File | What it shows |
|---|---|
| `01`, `02`, `07` | Clean e-invoices in both XML layouts (UBL and CII) |
| `03` | Net + tax does not equal the total |
| `04` | Vendor tax ID is missing |
| `08` | Payment date has already passed |
| `10` | Two problems at once |
| `05`, `09`, `11`, `12`, `13` | PDFs with the invoice XML attached inside (ZUGFeRD style) |
| `06`, `14` | Ordinary PDFs that need the AI step |

Upload any file twice to see the duplicate warning. All companies and amounts are made up.

## Limits

This is a demonstration project, not a finished product.

- The three web addresses the dashboard uses have no password. That is fine on your own computer. Add authentication to the webhook nodes before putting n8n on a server.
- The mailbox trigger is included but switched off and has not been tested with a real mailbox.
- The AI path depends on a Gemini key and has been tested less than the e-invoice path.
- The sample ZUGFeRD files are simplified test files, not certified PDF/A-3 invoices.
- It reads and checks invoices. It does not create e-invoices and is not a replacement for accounting software.
