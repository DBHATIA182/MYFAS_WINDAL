/** In-app and PDF user help for reports and modules. */

export const APP_HELP_NAMES = {
  windal: 'Windal Accounting',
  gfasorcl: 'GFASORCL Accounting',
};

function section(title, bullets) {
  return { title, bullets: bullets.filter(Boolean) };
}

/** Getting started + drill-down flows for client PDF / full guide. */
export const CLIENT_GUIDE_INTRO_SECTIONS = [
  section('What is Windal Accounting?', [
    'Web-based accounting for pulses, grain, and trading businesses.',
    'Final accounts, ledgers, stock, sales, purchase, vouchers, and production on one system.',
    'Works on office PC and mobile browser (same URL via Cloudflare tunnel on client installs).',
  ]),
  section('Step 1 — Log in', [
    'Open your company URL (example: https://your-company.fasaccountingsoftware.in).',
    'Enter User name and Password (from DAL.USERS).',
    'Select Company and Financial Year, then continue to the main menu.',
  ]),
  section('Step 2 — Open the reports menu', [
    'After login you see numbered modules (1–9). Click a module title to expand it.',
    'Click a report or entry name to open it immediately.',
    'Use ↑ / ↓ keys to move, Enter to open (desktop).',
    'Use ← Back to go to the previous screen; 🏠 Home returns to the menu.',
    'Tap ? (Help) on any screen for a short guide; download the full PDF from the menu Help button.',
  ]),
  section('Step 3 — Trial Balance → Ledger → Voucher (most important drill-down)', [
    'Open Final Accounts → Trial Balance Report.',
    'Set As-of (ending) date and Run Report.',
    'You see one row per account with opening, debit, credit, and closing balances.',
    'Click any account row → Ledger opens for that account (full financial year).',
    'On the Ledger, each line is one posting; click a line → Voucher shows all ledger lines for that voucher (type, date, number).',
    'Use ← Back: Voucher returns to Ledger; Ledger returns to Trial Balance.',
    'On some ledger lines (sale-related), you may also open Sale Bill print when mapped.',
  ]),
  section('Trial Balance Summary (annexure flow)', [
    'Open Trial Balance Summary → set as-of date → Run Report.',
    'Summary shows one row per annexure / schedule.',
    'Click a summary row → account detail for that schedule.',
    'Click an account in detail → Ledger → click a line → Voucher (same as above).',
  ]),
  section('Trial Balance Date Wise', [
    'Set starting and ending dates → Run Report.',
    'Shows opening, period transactions, and closing per account.',
    'Click an account row → Ledger for the same date range.',
  ]),
  section('Toolbar on report screens', [
    'Pdf — save report as PDF file.',
    'Excel — download spreadsheet.',
    'Print — browser print dialog.',
    'WhatsApp — share PDF (mobile-friendly).',
    '← Back and 🏠 Home — navigation.',
  ]),
  section('Data entry modules (summary)', [
    'Sales Order → Dispatch Challan → Retail Invoice / Tax Invoice → Sale Return (sales workflow).',
    'Purchase Order → GRN → Purchase Bill (purchase workflow).',
    'Cash / Bank / Journal Entry — CV, BV, JV vouchers.',
    'Production Entry — milling and production lines (posts stock TYPE PR).',
    'A/c Master and Item Master — maintain parties and items.',
    'Your user rights (F2, F5, F12, etc. in DAL.USERS) control add, edit, delete on each module.',
  ]),
];

export const REPORT_HELP = {
  'reports-menu': {
    title: 'Reports & Modules',
    summary: 'Main menu after you select company and financial year.',
    sections: [
      section('How to open a report', [
        'All modules start collapsed.',
        'Click a module header (1–9) to expand it — only one module stays open at a time.',
        'Click a report name to open it immediately (Next is optional).',
        'Use ↑ / ↓ to highlight a report, then Enter to open it.',
      ]),
      section('Modules', [
        '1 Final Accounts — Trial Balance, Trading A/C, P&L, Balance Sheet',
        '2 Ledger — Account ledger, interest ledger, customer/supplier/broker, ageing',
        '3 Stock — Stock summary',
        '4 GST — GSTR-1, HSN sales/purchase, state wise sales',
        '5 Sales — Orders, dispatch, sale bill entry, printing, sale list, sale chart',
        '6 Purchase — PO, GRN, purchase bill, purchase list',
        '7 Voucher — Cash / bank / journal entry and list',
        '8 Production — Production entry',
        '9 Master — Account master, item master, user master, user password, godown master, marka master, sale bill B type, sale bill condition',
      ]),
    ],
  },

  'trial-balance-summary': {
    title: 'Trial Balance Summary',
    summary: 'Annexure (schedule) totals first; open detail and ledger from a row.',
    sections: [
      section('Parameters', ['Set as-of (ending) date.', 'Run Report.']),
      section('Summary screen', [
        'Shows one row per annexure / schedule with closing and period totals.',
        'Tap a row → account detail for that schedule.',
        'Pdf, Excel, Print, and WhatsApp on the toolbar.',
      ]),
      section('Detail & ledger', [
        'On detail, tap an account → ledger for the financial year.',
        'On ledger, tap a line → voucher; sale bill print where mapped.',
      ]),
    ],
  },

  'trial-date-wise': {
    title: 'Trial Balance Date Wise',
    summary: 'Opening, transactions, and closing balances for a date range.',
    sections: [
      section('Parameters', ['Starting date and ending date.', 'Run Report.']),
      section('Columns', [
        'Code, Name, City, Pan',
        'Opening Balance (Debit / Credit)',
        'Transactions (Debit / Credit)',
        'Closing Balance (Debit / Credit)',
      ]),
      section('Drill-down', [
        'Tap an account row → ledger for the same date range as the report.',
        'Export: Pdf, Excel, Print, WhatsApp.',
      ]),
    ],
  },

  'trial-balance': {
    title: 'Trial Balance',
    summary: 'Account balances as of a date, with optional schedule filter.',
    sections: [
      section('Parameters', [
        'Set As-of (ending) date — required.',
        'Schedule: 0 = all schedules; or enter a schedule number to filter.',
        'Run Report to load balances.',
      ]),
      section('On the report', [
        'Each row is an account with opening, debit, credit, and closing balances.',
        'Export: Pdf, Excel, or WhatsApp from the toolbar.',
      ]),
      section('Drill-down (important)', [
        'Click any account row → opens Ledger for that account (full financial year from company dates).',
        'On Ledger: click a transaction row → opens full Voucher (all ledger lines for that voucher).',
        'On some ledger lines: Sale Bill print may open when the voucher is mapped to a sale bill.',
        'Use ← Back to return: Voucher → Ledger → Trial Balance.',
      ]),
    ],
    views: {
      ledger: {
        title: 'Ledger (from Trial Balance)',
        bullets: [
          'Opened from a trial row; period is company FY start to end.',
          'Click a line to see voucher detail; sale bill icon/click where available.',
          '← Back to Trial Balance returns to the trial list.',
        ],
      },
      voucher: {
        title: 'Voucher detail',
        bullets: [
          'Shows all ledger lines for one voucher (type, date, number).',
          '← Back returns to the ledger you came from.',
        ],
      },
    },
  },

  'complete-ledger': {
    title: 'Complete Ledger',
    summary: 'Ledger for every account in a code range, with optional schedule filter.',
    sections: [
      section('Parameters', [
        'Starting and ending dates, optional specific schedule no. (help list from SCHEDULE), starting and ending account codes.',
        'Voucher wise total works like the single-account ledger report.',
      ]),
      section('On screen', [
        'One ledger section per account in the selected range.',
        'Click a row → Voucher detail; sale bill print on supported lines.',
        'Pdf / Excel / WhatsApp export the full multi-account report.',
      ]),
    ],
    views: {
      voucher: {
        title: 'Voucher (from Complete Ledger)',
        bullets: ['Full voucher lines. ← Back returns to complete ledger.'],
      },
    },
  },

  ledger: {
    title: 'Ledger Report',
    summary: 'Detailed transactions for one account over a date range.',
    sections: [
      section('Parameters', [
        'Pick account (code/name search), start and end dates, then Run.',
      ]),
      section('On screen', [
        'Running balance after each line; Dr/Cr amounts and voucher references.',
        'Click a row → Voucher detail for that voucher.',
        'Sale bill print on supported lines.',
        'Pdf / Excel / Print / WhatsApp from toolbar. On mobile, open the ⋮ menu.',
      ]),
    ],
    views: {
      voucher: {
        title: 'Voucher (from Ledger)',
        bullets: ['Full voucher lines. ← Back returns to ledger.'],
      },
    },
  },

  'ledger-interest': {
    title: 'Ledger With Interest',
    summary: 'Same as ledger plus interest columns (rate, grace days, interest date).',
    sections: [
      section('Use', [
        'Set interest rate, grace days, and interest calculation date on the form.',
        'Dr/Cr interest columns appear on the ledger grid.',
        'Click rows for voucher detail like standard ledger.',
        'Pdf, Excel, Print, and WhatsApp are on the ⋮ menu. Mobile view has Print, PDF, and WhatsApp.',
      ]),
    ],
  },

  'customer-ledger': {
    title: 'Customer Ledger',
    summary: 'Customer bills with balance per bill (DR − CR).',
    sections: [
      section('Use', [
        'Filter by customer, dates, and options on the form.',
        'Click a bill row where enabled → bill ledger / voucher / sale bill flows.',
        'Export from toolbar when the report is shown.',
      ]),
    ],
  },

  'overdue-customers': {
    title: 'Overdue Customers',
    summary: 'Customers with sale bills still pending more than 30 days (bill-wise DR − CR).',
    sections: [
      section('Use', [
        'Lists customers (schedule 8.x) where at least one bill is overdue beyond the minimum days.',
        'Change as-of date, minimum days, or minimum overdue amount (e.g. 2000 hides customers below that total), then Refresh.',
        'Tap a customer row to open Customer Ledger for that account (outstanding bills).',
      ]),
    ],
  },

  'month-wise-sales-collection': {
    title: 'Month Wise Sales Collection',
    summary: 'Month-wise sales, payments received against those months, balance, and collection-day status from BILLS.',
    sections: [
      section('Figures', [
        'Sales Amount is S/Y debit minus W sales-return credit for bills whose bill date falls in that month.',
        'Bills are grouped by party, bill date, bill number, and bill type.',
        'Total Pmt Recvd is CV/BV/JV (credit − debit) against those same sale bills, using payment voucher date.',
        'Balance is Sales Amount minus Total Pmt Recvd.',
        'Pmt Recvd Status splits each receipt by days from bill date to payment date: 0-15, 16-30, 31-60, 61-90, and 91 and above.',
      ]),
      section('Use', [
        'From and To dates choose the sale months. Payment as-of includes receipts up to that date, including later months.',
        'Party code is optional. Leave it blank for all parties, then Refresh.',
        'Tap a month to see every party of that month with party-wise sales, collection, balance, and day buckets.',
        'Tap a party to open that party bill-wise ledger for the month. Back returns to the party list, then to the month list.',
        'Pdf, Excel, and WhatsApp are on the report after it loads.',
      ]),
    ],
  },

  'supplier-ledger': {
    title: 'Supplier Ledger',
    summary: 'Supplier bills with balance per bill (CR − DR).',
    sections: [
      section('Use', [
        'Similar to customer ledger for suppliers.',
        'Drill to detail rows where the screen allows clicks.',
      ]),
    ],
  },

  'broker-os': {
    title: 'Broker OS (Outstanding)',
    summary: 'Broker-wise outstanding from linked sale/purchase bills.',
    sections: [
      section('Use', [
        'Set broker range and as-on date.',
        'Review outstanding per broker; export Pdf/Excel/WhatsApp.',
      ]),
    ],
  },

  ageing: {
    title: 'Ageing Report',
    summary: 'Outstanding in ageing buckets by schedule and day ranges.',
    sections: [
      section('Use', [
        'Choose Ledger or Bills basis, schedules, and bucket days.',
        'Expand rows for party/detail where the grid allows.',
      ]),
    ],
  },

  'stock-sum': {
    title: 'Stock Sum',
    summary: 'Item-wise stock movement and totals.',
    sections: [
      section('Drill-down', [
        'Run with date, item, plant, and filters.',
        'Opening balance comes from STOCK TYPE=OP (date = financial year start − 1).',
        'Click an item row → Stock Register (ledger) for that item.',
      ]),
    ],
  },

  'stock-register': {
    title: 'Stock Register',
    summary: 'Item-wise stock ledger including opening (TYPE OP).',
    sections: [
      section('Use', [
        'Same filters as Stock Sum; Run opens the voucher-wise register.',
        'Includes TYPE=OP opening (typically the day before FY start).',
        'Format matches the drill-down from a Stock Sum row.',
      ]),
    ],
  },

  'stock-lot': {
    title: 'Stock Lot Wise',
    summary: 'LOTSTOCK lot-wise position with filters.',
    sections: [
      section('Use', [
        'Filter godown, item, supplier, lot, cost, Complete/Outstanding.',
        'Click rows for lot detail when available.',
      ]),
    ],
  },

  'hsn-sales': {
    title: 'HSN Sales',
    summary: 'HSN-wise GST sales in tabs (date wise, monthly, etc.).',
    sections: [
      section('Use', [
        'Set date range and run.',
        'Switch tabs for different HSN layouts; export from toolbar.',
      ]),
    ],
  },

  'hsn-purchase': {
    title: 'HSN Purchase',
    summary: 'HSN-wise purchase — same tab idea as HSN sales.',
    sections: [
      section('Use', ['Set dates, run report, use tabs and exports.']),
    ],
  },

  'state-wise-sales': {
    title: 'State Wise Sales',
    summary: 'Sales totals grouped by party state (MASTER) and combined GST%.',
    sections: [
      section('Parameters', [
        'Starting date and ending date (defaults from financial year).',
        'Specific state — optional; leave as All states for every state.',
      ]),
      section('Summary', [
        'Grouped by State Code, State, Gst% (CGST% + SGST% + IGST%).',
        'Totals: Qty, Weight, Taxable, CGST, SGST, IGST with GRAND TOTAL row.',
        'Click any state row to open all sale bills for that state and rate.',
      ]),
      section('Detail', [
        'Bill date, bill no, type, party code/name, city, state, qty, weight, taxable, GST amounts.',
        'Click any bill row to open the printable sale bill.',
      ]),
    ],
  },

  'state-wise-purchase': {
    title: 'State Wise Purchase',
    summary: 'Purchase totals grouped by supplier state (MASTER) and combined GST%.',
    sections: [
      section('Parameters', [
        'Starting date and ending date (defaults from financial year).',
        'Specific state — optional; leave as All states for every state.',
      ]),
      section('Summary', [
        'Grouped by State Code, State, Gst% (CGST% + SGST% + IGST%).',
        'Totals: Qty, Weight, Taxable, CGST, SGST, IGST with GRAND TOTAL row.',
        'Click any state row to open all purchase bills for that state and rate.',
      ]),
      section('Detail', [
        'R date, R no, bill date, bill no, type, party code/name, city, state, qty, weight, taxable, GST amounts.',
        'Click any row to open the printable purchase bill.',
      ]),
    ],
  },

  'sale-bill-printing': {
    title: 'Sale Bill Printing',
    summary: 'Find sale bills and open print layout.',
    sections: [
      section('Use', [
        'Search by bill no, party, type, or filters on the form.',
        'Click a row in the list → printable sale bill opens.',
        'The bill opens in English. Hindi on the print toolbar translates the bill captions.',
      ]),
    ],
  },

  'pending-sales-order': {
    title: 'Pending Sales Order',
    summary: 'Open sales order quantity minus billed (sale bill) or challan (issue), per Fox sopnd.',
    sections: [
      section('Parameters', [
        'Starting and ending date on SO date.',
        'Complete / Pending — P shows Bqty>0 only; C includes fully fulfilled lines.',
        'Link S = deduct SALE bills; C = deduct ISSUE challans.',
        'Optional party (code, name, city, GST, PAN search) and item filters.',
        'Press Enter to run; arrow keys + Enter in party/item search.',
      ]),
      section('Detail', [
        'Click any summary row for IN (order lines) and OUT (billed/challan) detail.',
      ]),
    ],
  },

  'pending-purchase-order': {
    title: 'Pending Purchase Order',
    summary: 'Open purchase order quantity minus PURCHASE/GRN billed qty.',
    sections: [
      section('Parameters', [
        'Starting and ending date on PO date.',
        'Complete / Pending — P shows Bqty>0 only; C includes fully fulfilled lines.',
        'Optional supplier (GST/PAN search) and item filters.',
        'Press Enter to run report.',
      ]),
      section('Detail', [
        'Click any row for IN (PO lines) and OUT (purchase/GRN) detail.',
      ]),
    ],
  },

  'pending-dispatch-challan': {
    title: 'Pending Dispatch Challan',
    summary: 'Dispatch challan quantity (ISSUE) minus quantity already sale-billed (SALE CH_NO link).',
    sections: [
      section('Parameters', [
        'Starting and ending date on challan date (ISSUE R_DATE).',
        'Complete / Pending — P shows balance qty > 0 only; C includes fully billed challans.',
        'Optional broker and item filters.',
        'Press Enter to run; cursor starts on starting date.',
      ]),
      section('Sale bill', [
        'In Sale Bill entry, Ch no Pick (F1) uses the same logic with Pending / Complete toggle.',
      ]),
    ],
  },

  'sale-list': {
    title: 'Sale Bill List',
    summary: 'Filtered list of sale bills (VFP-style filters).',
    sections: [
      section('Use', [
        'Set TYPE, dates, party, broker, item, plant, etc.',
        'Run list; export Pdf/Excel/WhatsApp.',
        'Click rows only where drill-down is enabled on that screen.',
      ]),
    ],
  },

  gstr1: {
    title: 'GSTR-1',
    summary: 'GST return sheets B2B, B2CL, B2CS, CDNR, exports, HSN, DOCS.',
    sections: [
      section('Use', [
        'Enter period and generate.',
        'Use sheet tabs; export PDF and Excel from toolbar.',
      ]),
    ],
  },

  'sales-order-entry': {
    title: 'Sales Order Entry',
    summary: 'Add, edit, delete sales orders (SORDER type SO).',
    sections: [
      section('Use', [
        'F12 permissions: open/add/edit/delete from your user rights.',
        'Enter party, lines, manual SO number on add; Prev/Next/List/Print on toolbar.',
        'List screen: Pdf, Excel, WhatsApp.',
      ]),
    ],
  },

  'purchase-order-entry': {
    title: 'Purchase Order Entry',
    summary: 'Add, edit, delete purchase orders (SORDER type PO).',
    sections: [
      section('Use', [
        'F13 permissions: open/add/edit/delete from DAL.USERS (SUBSTR F13,1–4).',
        'Party: supplier or broker (search by code, name, or city); PO no/date, lines, Ref no in footer; Prev/Next/List/Print.',
        'G_AMT_CAL and G_COMP_YEAR from COMPDET.',
      ]),
    ],
  },

  'purchase-bill-entry': {
    title: 'Purchase Bill Entry',
    summary: 'Add, edit, delete purchase bills (PURCHASE type PU).',
    sections: [
      section('Use', [
        'F2 permissions: Access Denied / You Can Not Add / Edit / Delete from DAL.USERS F2 positions 1–4.',
        'R date & R no (voucher), bill no (supplier invoice), party (search by code, name, or city), broker 11.20, plant.',
        'Lines: qty, B/K/H status, gross/dane/net weight, GST, market fee, labour, freight, TDS.',
        'Toolbar: New, Edit, Delete, Save, Close, List, Print, Posting, Checklist.',
        'Save posts PURCHASE, STOCK (receipt), LEDGER, and BILLS. Posting shows those rows after save.',
      ]),
    ],
  },

  'purchase-other-entry': {
    title: 'Purchase Bill Others Items',
    summary: 'Misc. purchase bill (PURCHASE type EV), from the expenses voucher.',
    sections: [
      section('Use', [
        'Vr date and Vr no, then party, plant, bill date, and bill no.',
        'Lines: item, purchase (expense) code, qty, rate, freight, and GST. Amount is qty × rate. Tax is on amount + freight.',
        'A local party uses CGST and SGST. A central party uses IGST.',
        'Save posts PURCHASE and LEDGER: expense and GST debit, party credit for the bill, TDS debit on the party and credit on the TDS code. TCS debits the TCS code. List is the checklist.',
      ]),
    ],
  },

  'debit-note-entry': {
    title: 'Debit Note',
    summary: 'Debit note entry (PURCHASE type DN), same form as purchase bill.',
    sections: [
      section('Use', [
        'Toolbar: New, Edit, Delete, Save, Close, List, Print, Posting, Checklist.',
        'Select the supplier before the bill date. The party purchase bills then open.',
        'Choose a bill. Bill date, bill no, broker, plant, and every line are copied from that purchase bill.',
        'Save posts debit note no, party debit, purchase credit, stock as negative receipt, and bills debit against the original purchase R date and R no.',
        'Print opens the debit note. Posting shows LEDGER, STOCK, and BILLS rows.',
      ]),
    ],
  },

  'production-entry': {
    title: 'Production Entry',
    summary: 'Production records (PROD + STOCK type PR).',
    sections: [
      section('Use', [
        'Header: date, Sr.No., milling item, weight, qty, B/K/H, plant.',
        'Lines: item, prod %, qty, B/K/H, weight, shortage.',
        'Save posts PROD and STOCK (TYPE PR). List, print, Prev/Next from toolbar.',
        'Rights: DAL.USERS F5 — open, add, edit, delete (positions 1–4).',
      ]),
    ],
  },

  'dispatch-challan-entry': {
    title: 'Dispatch Challan Entry',
    summary: 'Dispatch challans (ISSUE type S).',
    sections: [
      section('Use', [
        'Party schedule 11.20; pick pending SO on lines where shown.',
        'Manual challan number on add; save posts issue stock.',
        'List and print screens from action bar.',
      ]),
    ],
  },

  'grn-entry': {
    title: 'Goods Receipt Note',
    summary: 'Goods receipt notes (ISSUE type I).',
    sections: [
      section('Use', [
        'Select supplier; pick pending PO on lines (F1).',
        'Manual GRN number on add; save posts receipt to ISSUE.',
        'List and print screens from action bar.',
      ]),
    ],
  },

  'sale-bill-entry': {
    title: 'Retail Invoice',
    summary: 'Retail sale bills (TYPE 1, VR S) posting SALE, LEDGER, STOCK, BILLS.',
    sections: [
      section('Use', [
        'Toolbar: New, Edit, Delete, Save, Close, List, Print, Posting, Checklist.',
        'New starts a blank retail bill. List opens a saved bill. Edit and Delete work on the open bill.',
        'Posting shows LEDGER, STOCK, and BILLS rows for the saved bill.',
      ]),
    ],
  },

  'retail-invoice-entry': {
    title: 'Retail Invoice',
    summary: 'Retail sale bills (TYPE 1, VR S) posting SALE, LEDGER, STOCK, BILLS.',
    sections: [
      section('Use', [
        'Open Retail Invoice from the Sales menu.',
        'Toolbar: New, Edit, Delete, Save, Close, List, Print, Posting, Checklist.',
        'New starts a blank retail bill. List opens a saved bill. Edit and Delete work on the open bill.',
        'Posting shows LEDGER, STOCK, and BILLS rows for the saved bill.',
      ]),
    ],
  },

  'tax-invoice-entry': {
    title: 'Tax Invoice',
    summary: 'Tax sale bills (TYPE 3, VR Y) posting SALE, LEDGER, STOCK, BILLS.',
    sections: [
      section('Use', [
        'Open Tax Invoice from the Sales menu.',
        'Toolbar: New, Edit, Delete, Save, Close, List, Print, Posting, Checklist.',
        'New starts a blank tax bill. List opens a saved tax bill. Edit and Delete work on the open bill.',
        'Posting shows LEDGER, STOCK, and BILLS rows for the saved bill.',
      ]),
    ],
  },

  'sale-return-entry': {
    title: 'Sale Return',
    summary: 'Goods return note (SALE.TYPE 4, voucher W). Same entry as sale bill, with the original bill.',
    sections: [
      section('Use', [
        'Toolbar: New, Edit, Delete, Save, Close, List, Print, Posting, Checklist.',
        'Select the party. The screen then asks for original bill date, bill no, and B type.',
        'Pick a retail or tax sale bill for that party, or type the three fields and Use bill.',
        'Save posts credit note no, party credit, sales debit, stock as negative issue, and bills credit against the original bill.',
        'Print opens the goods return note.',
        'Posting shows LEDGER, STOCK, and BILLS rows for the saved goods return.',
      ]),
    ],
  },

  'sale-return-checklist': {
    title: 'Sale Return Checklist',
    summary: 'Goods return list filtered to SALE.TYPE 4.',
    sections: [
      section('Use', [
        'Set dates and filters, then run the list.',
        'Export Pdf, Excel, or WhatsApp. Click a row to print the goods return note.',
      ]),
    ],
  },

  'sale-return-printing': {
    title: 'Sale Return Printing',
    summary: 'Print goods return notes / credit notes (SALE.TYPE 4).',
    sections: [
      section('Use', [
        'The type filter starts on goods return.',
        'Click a row to preview, then Print, PDF, or WhatsApp.',
      ]),
    ],
  },

  'user-master': {
    title: 'User Master',
    summary: 'Maintain DAL.USERS names and module rights. Administrator password is required.',
    sections: [
      section('Open', [
        'Enter the administrator password, then the user list opens.',
        'Add assigns the next user number. User name is required and up to 10 characters.',
      ]),
      section('Rights', [
        'Each module has Access, Add, Edit, and Delete.',
        'Also set Supervisor, Approve SO, Access reports, freeze date, freeze days, and company.',
        'On Edit, Re-set user password = Y clears the stored password. Set the new password on User Password.',
      ]),
    ],
  },

  'user-password': {
    title: 'User Password',
    summary: 'Set a user password after the old password is accepted.',
    sections: [
      section('Use', [
        'Select the user name.',
        'Enter the old password. A blank old password is accepted only when the stored password is blank.',
        'Enter the new password and confirm it, then Save. New password cannot be blank.',
      ]),
    ],
  },

  'godown-master': {
    title: 'Godown Master',
    summary: 'Maintain PLANT godown codes, names, and group category.',
    sections: [
      section('Entry', [
        'Add, Edit, Delete, Save, and Cancel are on the toolbar.',
        'Plant code is up to 6 characters and cannot be changed on Edit.',
        'Name is up to 40 characters. Group Cat is 1 character.',
      ]),
      section('ChkList', [
        'ChkList opens Godown Master List ordered by godown code.',
        'Pdf, Excel, and WhatsApp export the checklist.',
      ]),
    ],
  },

  'marka-master': {
    title: 'Marka Master',
    summary: 'Maintain MARKA names used on sale and related entries.',
    sections: [
      section('Entry', [
        'Add, Edit, Delete, Save, and Cancel are on the toolbar.',
        'Marka is up to 40 characters and cannot be changed on Edit.',
        'Min Rate and Max Rate appear when the MARKA table has those columns.',
        'Delete is refused when the marka is already used in entries.',
      ]),
      section('ChkList', [
        'ChkList opens Marka Master List ordered by marka.',
        'Pdf, Excel, and WhatsApp export the checklist.',
      ]),
    ],
  },

  'sale-btype-master': {
    title: 'Sale Bill B.Type Master',
    summary: 'Maintain SALE_B_TYPE rows used for sale bill starting number and dispatch print.',
    sections: [
      section('Entry', [
        'Add, Edit, Delete, Save, and Cancel are on the toolbar.',
        'B.Type is 1 character and cannot be changed on Edit.',
        'Also enter address, GST no., state, telephone, FSSAI no., sale bill starting init, and e-invoice / e-way company code.',
        'Delete is refused when the B.Type is already used in entries.',
      ]),
      section('ChkList', [
        'ChkList opens Sale Bill B.Type List ordered by B.Type.',
        'Pdf, Excel, and WhatsApp export the checklist.',
      ]),
    ],
  },

  'sale-cond-master': {
    title: 'Sale Bill Condition Master',
    summary: 'Maintain the seven sale bill condition lines for the company.',
    sections: [
      section('Entry', [
        'Edit unlocks the condition lines, then Save stores them.',
        'Condition 1 and 6 are up to 100 characters. The other lines are up to 150.',
        'Dark prints condition 6 and 7 in dark on the VFP bill.',
      ]),
    ],
  },

  'company-setting': {
    title: 'Company Setting',
    summary: 'One screen for company details from Company Setting and Company Setting 2.',
    sections: [
      section('Open', [
        'Utilities → Company Setting asks for the administrator password every time.',
        'After the password, the screen opens the current year. Choose Year lists the other years.',
      ]),
      section('Entry', [
        'Edit unlocks the fields. Save stores Company Setting and Company Setting 2 together.',
        'Enter moves to the next field. Section tabs jump down the long form.',
        'On Codes, F1 opens the account list. On mobile, tap Help.',
        'Y/N fields accept Y or N. Dates use the date box.',
      ]),
    ],
  },

  'purchase-list': {
    title: 'Purchase List',
    summary: 'PU/DN purchase lines with filters.',
    sections: [
      section('Use', [
        'DN values show negative.',
        'Filter supplier, item, codes; export from report toolbar.',
        'Click purchase bill print where row action exists.',
      ]),
    ],
  },

  'voucher-list': {
    title: 'Voucher List',
    summary: 'Cash, bank, and journal vouchers in a date range.',
    sections: [
      section('Use', [
        'Set dates, party, cash/bank code, Dr/Cr filter.',
        'Click a row → voucher detail lines.',
        '← Back returns to list.',
      ]),
    ],
    views: {
      voucher: {
        title: 'Voucher detail (from list)',
        bullets: ['All lines for selected voucher. ← Back to list.'],
      },
    },
  },

  'trading-ac': {
    title: 'Trading A/C',
    summary: 'Trading account with sales, purchases, shortages, closing stock.',
    sections: [
      section('Drill-down', [
        'Run with schedule, account, ending date, shortage/closing options.',
        'Click amounts or account rows where highlighted → ledger or detail.',
        'Use ← Back on each nested screen.',
      ]),
    ],
  },

  'pl-profit-loss': {
    title: 'Profit & Loss',
    summary: 'P&L from trading gross plus schedule ≥ 16 balances.',
    sections: [
      section('Use', [
        'Set as-on date and run.',
        'Click ledger-linked rows where enabled → account ledger.',
      ]),
    ],
  },

  'balance-sheet': {
    title: 'Balance Sheet',
    summary: 'Assets vs liabilities with P&L and stock adjustments.',
    sections: [
      section('Drill-down', [
        'Tree of schedules and accounts as on date.',
        'Click account rows → ledger for that account.',
        'From ledger → voucher on line click (same as trial flow).',
      ]),
    ],
  },
};

const PDF_ORDER = [
  'reports-menu',
  'trial-balance',
  'trial-balance-summary',
  'trial-date-wise',
  'ledger',
  'ledger-interest',
  'customer-ledger',
  'month-wise-sales-collection',
  'supplier-ledger',
  'broker-os',
  'ageing',
  'stock-sum',
  'stock-register',
  'stock-lot',
  'hsn-sales',
  'hsn-purchase',
  'state-wise-sales',
  'state-wise-purchase',
  'sale-bill-printing',
  'sale-list',
  'pending-sales-order',
  'pending-purchase-order',
  'pending-dispatch-challan',
  'gstr1',
  'sales-order-entry',
  'purchase-order-entry',
  'purchase-bill-entry',
  'purchase-other-entry',
  'debit-note-entry',
  'dispatch-challan-entry',
  'production-entry',
  'retail-invoice-entry',
  'tax-invoice-entry',
  'sale-return-entry',
  'sale-return-checklist',
  'sale-return-printing',
  'purchase-list',
  'voucher-list',
  'trading-ac',
  'pl-profit-loss',
  'balance-sheet',
];

export function getReportHelp(reportId, viewKey) {
  const base = REPORT_HELP[reportId] || {
    title: 'Report',
    summary: 'Use the form to set filters, then run the report.',
    sections: [section('Tips', ['Use toolbar ← Back to return.', 'Use 🏠 Home to return to the menu.'])],
  };
  const extra = viewKey && base.views?.[viewKey];
  if (!extra) return base;
  return {
    ...base,
    sections: [...base.sections, section(extra.title, extra.bullets)],
  };
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderSectionsHtml(sections) {
  return (sections || [])
    .map(
      (sec) => `
      <div class="ug-section">
        <h3>${escapeHtml(sec.title)}</h3>
        <ul>${(sec.bullets || []).map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>
      </div>`
    )
    .join('');
}

function renderFlowDiagramHtml() {
  return `
  <div class="ug-flow-diagram">
    <h3>Drill-down flow (example)</h3>
    <div class="ug-flow-steps">
      <div class="ug-flow-box ug-flow-box--start">Trial Balance<br/><small>Click an account row</small></div>
      <div class="ug-flow-arrow" aria-hidden="true">→</div>
      <div class="ug-flow-box">Ledger Account<br/><small>All transactions for that account</small></div>
      <div class="ug-flow-arrow" aria-hidden="true">→</div>
      <div class="ug-flow-box">Click a transaction line</div>
      <div class="ug-flow-arrow" aria-hidden="true">→</div>
      <div class="ug-flow-box ug-flow-box--end">Voucher detail<br/><small>All ledger lines on that voucher</small></div>
    </div>
    <p class="ug-flow-note">← Back on each screen returns one step. Balance Sheet and Trading A/C use similar click-through on account rows.</p>
  </div>`;
}

export function buildUserGuideHtml({ companyName = '', appName = 'Windal Accounting', includeReportIds } = {}) {
  const ids = includeReportIds || PDF_ORDER;
  const introHtml = renderSectionsHtml(CLIENT_GUIDE_INTRO_SECTIONS);
  const blocks = ids
    .filter((id) => REPORT_HELP[id])
    .map((id) => {
      const h = REPORT_HELP[id];
      return `
        <div class="ug-report">
          <h2>${escapeHtml(h.title)}</h2>
          <p class="ug-summary">${escapeHtml(h.summary)}</p>
          ${renderSectionsHtml(h.sections)}
        </div>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <title>${escapeHtml(appName)} — User Guide</title>
  <style>
    @page { margin: 14mm 12mm; }
    body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 11pt; color: #1e293b; margin: 0; padding: 16px 20px; }
    h1 { font-size: 20pt; color: #1e3a8a; margin: 0 0 6px; }
    h2 { font-size: 14pt; color: #1e40af; margin: 22px 0 8px; page-break-after: avoid; }
    .ug-cover { text-align: center; padding: 40px 20px 30px; border-bottom: 3px solid #1e3a8a; margin-bottom: 24px; }
    .ug-cover h1 { font-size: 24pt; }
    .ug-cover .ug-sub { font-size: 13pt; color: #475569; margin-top: 8px; }
    .ug-meta { font-size: 9.5pt; color: #64748b; margin-bottom: 20px; }
    .ug-intro-block { background: #f8fafc; border: 1px solid #cbd5e1; padding: 14px 16px; border-radius: 8px; margin-bottom: 22px; page-break-inside: avoid; }
    .ug-flow-diagram { background: #eff6ff; border: 2px solid #93c5fd; border-radius: 10px; padding: 14px 16px; margin: 16px 0 22px; page-break-inside: avoid; }
    .ug-flow-diagram h3 { margin: 0 0 12px; font-size: 11pt; color: #1e3a8a; }
    .ug-flow-steps { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; justify-content: center; }
    .ug-flow-box { background: #fff; border: 1px solid #64748b; border-radius: 6px; padding: 8px 10px; font-size: 9pt; text-align: center; min-width: 100px; font-weight: 600; }
    .ug-flow-box small { display: block; font-weight: 400; color: #64748b; margin-top: 4px; font-size: 8pt; }
    .ug-flow-box--start { border-color: #2563eb; background: #dbeafe; }
    .ug-flow-box--end { border-color: #059669; background: #d1fae5; }
    .ug-flow-arrow { font-size: 16pt; color: #2563eb; font-weight: 700; }
    .ug-flow-note { margin: 12px 0 0; font-size: 9.5pt; color: #475569; }
    .ug-report { page-break-inside: avoid; margin-bottom: 18px; padding-bottom: 12px; border-bottom: 1px solid #e2e8f0; }
    .ug-report h2 { font-size: 13pt; color: #3349d1; margin: 0 0 6px; }
    .ug-summary { margin: 0 0 8px; font-size: 10pt; color: #475569; }
    .ug-section h3 { font-size: 10.5pt; margin: 10px 0 4px; color: #0f172a; }
    .ug-section ul { margin: 0 0 8px; padding-left: 18px; }
    .ug-section li { margin-bottom: 4px; line-height: 1.35; }
    @media print {
      body { padding: 0; }
      .ug-flow-steps { flex-wrap: nowrap; }
    }
  </style>
</head>
<body>
  <div class="ug-cover">
    <h1>${escapeHtml(appName)}</h1>
    <p class="ug-sub">Client User Guide — Features &amp; How to Use</p>
    ${companyName ? `<p class="ug-meta">${escapeHtml(companyName)}</p>` : ''}
    <p class="ug-meta">${escapeHtml(new Date().toLocaleDateString('en-IN', { dateStyle: 'long' }))}</p>
  </div>

  <h2>Getting started</h2>
  <div class="ug-intro-block">${introHtml}</div>
  ${renderFlowDiagramHtml()}

  <h2>Module reference</h2>
  <p class="ug-meta">Detailed help for each report and entry screen.</p>
  ${blocks}
</body>
</html>`;
}

/** Alias for client-facing PDF filename / scripts. */
export function buildClientUserGuideHtml(opts) {
  return buildUserGuideHtml(opts);
}

export function getPdfReportIdsForApp({ includeSalesEntry = true, includeStockLot = false } = {}) {
  return PDF_ORDER.filter((id) => {
    if (
      !includeSalesEntry &&
      (id === 'sales-order-entry' ||
        id === 'dispatch-challan-entry' ||
        id === 'sale-bill-entry' ||
        id === 'retail-invoice-entry' ||
        id === 'tax-invoice-entry')
    ) {
      return false;
    }
    if (!includeStockLot && id === 'stock-lot') return false;
    return Boolean(REPORT_HELP[id]);
  });
}
