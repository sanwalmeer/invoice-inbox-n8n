// Demo mode for the public website.
// A visitor has no n8n running, so this file does the same reading and checking in the browser.
// It is a copy of the logic in the n8n Code nodes ("Detect format", "Read e-invoice XML", "Check the invoice").
// Invoices are kept in this browser only (localStorage). Nothing is uploaded anywhere.
// The AI step for ordinary PDFs is not part of the demo, because it needs n8n and an API key.
window.DemoEngine = (() => {
  const KEY = 'invoiceInboxDemo';
  const INVOICE_ROOT = /<(?:[\w.-]+:)?(CrossIndustryInvoice|Invoice|CreditNote)[\s>]/;
  const fail = (status, message) => Object.assign(new Error(message), { status });
  const latin1 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return s; };
  const utf8 = (bytes) => new TextDecoder('utf-8').decode(bytes);

  // Unpacks zlib-compressed data. PDFs compress their attachments this way.
  function inflate(src, looksWrong) {
    let pos = 2, bitBuf = 0, bitCnt = 0, n = 0;
    if ((src[0] & 0x0f) !== 8 || ((src[0] << 8) | src[1]) % 31 !== 0) throw new Error('not zlib');
    let out = new Uint8Array(Math.max(1024, src.length * 4));
    const put = (b) => {
      if (n === out.length) { const bigger = new Uint8Array(out.length * 2); bigger.set(out); out = bigger; }
      out[n++] = b;
      if (n === 64 && looksWrong(out.subarray(0, 64))) throw new Error('not xml');
      if (n > 20 * 1024 * 1024) throw new Error('too large');
    };
    const bits = (count) => {
      while (bitCnt < count) {
        if (pos >= src.length) throw new Error('unexpected end');
        bitBuf |= src[pos++] << bitCnt; bitCnt += 8;
      }
      const v = bitBuf & ((1 << count) - 1);
      bitBuf >>>= count; bitCnt -= count;
      return v;
    };
    const table = (lens) => {
      const count = new Uint16Array(16), offs = new Uint16Array(16), symbol = new Uint16Array(lens.length);
      for (const l of lens) count[l]++;
      for (let l = 1; l < 15; l++) offs[l + 1] = offs[l] + count[l];
      lens.forEach((l, sym) => { if (l) symbol[offs[l]++] = sym; });
      return { count, symbol };
    };
    const decode = (h) => {
      let code = 0, first = 0, index = 0;
      for (let len = 1; len <= 15; len++) {
        code |= bits(1);
        const c = h.count[len];
        if (code - c < first) return h.symbol[index + (code - first)];
        index += c; first += c; first <<= 1; code <<= 1;
      }
      throw new Error('bad code');
    };
    const LBASE = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
    const LEXT = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
    const DBASE = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
    const DEXT = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
    const ORDER = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
    let last = 0;
    while (!last) {
      last = bits(1);
      const type = bits(2);
      if (type === 0) {
        bitBuf = 0; bitCnt = 0;
        const len = src[pos] | (src[pos + 1] << 8);
        pos += 4;
        for (let i = 0; i < len; i++) put(src[pos++]);
        continue;
      }
      if (type === 3) throw new Error('bad block');
      let lit, dist;
      if (type === 1) {
        const l = new Array(288);
        for (let i = 0; i < 288; i++) l[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
        lit = table(l); dist = table(new Array(30).fill(5));
      } else {
        const hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4;
        const cl = new Array(19).fill(0);
        for (let i = 0; i < hclen; i++) cl[ORDER[i]] = bits(3);
        const clTable = table(cl);
        const lens = [];
        while (lens.length < hlit + hdist) {
          const sym = decode(clTable);
          if (sym < 16) lens.push(sym);
          else if (sym === 16) { const prev = lens[lens.length - 1], r = 3 + bits(2); for (let i = 0; i < r; i++) lens.push(prev); }
          else { const r = sym === 17 ? 3 + bits(3) : 11 + bits(7); for (let i = 0; i < r; i++) lens.push(0); }
        }
        lit = table(lens.slice(0, hlit)); dist = table(lens.slice(hlit, hlit + hdist));
      }
      for (;;) {
        const sym = decode(lit);
        if (sym < 256) { put(sym); continue; }
        if (sym === 256) break;
        const len = LBASE[sym - 257] + bits(LEXT[sym - 257]);
        const ds = decode(dist);
        const d = DBASE[ds] + bits(DEXT[ds]);
        if (d > n) throw new Error('bad distance');
        for (let i = 0; i < len; i++) put(out[n - d]);
      }
    }
    return out.subarray(0, n);
  }

  // Looks inside a PDF for an attached e-invoice XML (ZUGFeRD / Factur-X).
  function findEmbeddedXml(pdf) {
    const s = latin1(pdf);
    const plainEnd = s.lastIndexOf('CrossIndustryInvoice>');
    if (plainEnd > 0) {
      const first = s.indexOf('CrossIndustryInvoice');
      const start = Math.max(s.lastIndexOf('<?xml', first), s.lastIndexOf('<', first));
      const text = utf8(pdf.subarray(start, plainEnd + 21));
      if (INVOICE_ROOT.test(text)) return text;
    }
    const attached = [], other = [];
    const re = /stream\r?\n/g;
    let m;
    while ((m = re.exec(s))) {
      if (s.slice(m.index - 3, m.index) === 'end') continue;
      const dict = s.slice(Math.max(0, s.lastIndexOf('obj', m.index)), m.index);
      if (!dict.includes('FlateDecode')) continue;
      const from = m.index + m[0].length;
      const to = s.indexOf('endstream', from);
      if (to < 0 || to - from > 5 * 1024 * 1024) continue;
      (dict.includes('EmbeddedFile') ? attached : other).push([from, to]);
    }
    const notXml = (firstBytes) => !latin1(firstBytes).replace(/^\xEF\xBB\xBF/, '').trimStart().startsWith('<');
    for (const [from, to] of attached.concat(other.slice(0, 500))) {
      try {
        const text = utf8(inflate(pdf.subarray(from, to), notXml));
        if (INVOICE_ROOT.test(text)) return text;
      } catch (e) { /* not the attachment we are looking for */ }
    }
    return '';
  }

  // Reads the invoice fields from the XML. Handles UBL (<Invoice>) and CII (<CrossIndustryInvoice>).
  function readXml(xml) {
    const tag = (src, name) => {
      const m = String(src).match(new RegExp('<(?:[\\w.-]+:)?' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?' + name + '>'));
      return m ? m[1] : '';
    };
    const text = (s) => String(s).replace(/<[^>]+>/g, '').trim()
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, '&');
    const get = (src, ...path) => text(path.reduce((acc, name) => tag(acc, name), src));
    const isoDate = (s) => (/^\d{8}$/.test(s) ? s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8) : s.slice(0, 10));
    if (/<(?:[\w.-]+:)?CrossIndustryInvoice[\s>]/.test(xml)) {
      const seller = tag(xml, 'SellerTradeParty');
      const settle = tag(xml, 'ApplicableHeaderTradeSettlement');
      const sums = tag(settle, 'SpecifiedTradeSettlementHeaderMonetarySummation');
      const vat = seller.match(/<(?:[\w.-]+:)?ID[^>]*schemeID="VA"[^>]*>([^<]+)</) || seller.match(/<(?:[\w.-]+:)?ID[^>]*schemeID="FC"[^>]*>([^<]+)</);
      return {
        invoiceNumber: get(xml, 'ExchangedDocument', 'ID'),
        invoiceDate: isoDate(get(xml, 'ExchangedDocument', 'IssueDateTime', 'DateTimeString')),
        dueDate: isoDate(get(settle, 'SpecifiedTradePaymentTerms', 'DueDateDateTime', 'DateTimeString')),
        vendor: get(seller, 'Name'),
        vendorVatId: vat ? text(vat[1]) : '',
        buyer: get(xml, 'BuyerTradeParty', 'Name'),
        currency: get(settle, 'InvoiceCurrencyCode'),
        net: get(sums, 'TaxBasisTotalAmount'), tax: get(sums, 'TaxTotalAmount'), gross: get(sums, 'GrandTotalAmount'),
      };
    }
    const seller = tag(xml, 'AccountingSupplierParty');
    const buyer = tag(xml, 'AccountingCustomerParty');
    const sums = tag(xml, 'LegalMonetaryTotal');
    return {
      invoiceNumber: get(xml, 'ID'),
      invoiceDate: isoDate(get(xml, 'IssueDate')),
      dueDate: isoDate(get(xml, 'DueDate') || get(xml, 'PaymentDueDate')),
      vendor: get(seller, 'RegistrationName') || get(seller, 'PartyName', 'Name'),
      vendorVatId: get(seller, 'PartyTaxScheme', 'CompanyID'),
      buyer: get(buyer, 'RegistrationName') || get(buyer, 'PartyName', 'Name'),
      currency: get(xml, 'DocumentCurrencyCode'),
      net: get(sums, 'TaxExclusiveAmount'), tax: get(xml, 'TaxTotal', 'TaxAmount'),
      gross: get(sums, 'TaxInclusiveAmount') || get(sums, 'PayableAmount'),
    };
  }

  // Runs the checks and builds the row that gets saved.
  function check(f, earlier) {
    const amount = (v) => {
      let s = String(v ?? '').replace(/[^\d.,-]/g, '');
      if (!s) return null;
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
      const n = Number(s);
      return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
    };
    const clean = (v) => String(v ?? '').trim().slice(0, 300);
    const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(clean(v)) ? clean(v) : '');
    const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();
    const row = {
      ref: 'inv_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      vendor: clean(f.vendor), vendorVatId: clean(f.vendorVatId), buyer: clean(f.buyer), invoiceNumber: clean(f.invoiceNumber),
      invoiceDate: date(f.invoiceDate), dueDate: date(f.dueDate), currency: (clean(f.currency) || 'EUR').toUpperCase().slice(0, 3),
      net: amount(f.net), tax: amount(f.tax), gross: amount(f.gross),
      source: f.source, status: 'pending', fileName: clean(f.fileName), receivedAt: new Date().toISOString(),
    };
    const flags = [];
    if (!row.invoiceNumber) flags.push('missing_invoice_number');
    if (!row.vendor) flags.push('missing_vendor');
    if (!row.invoiceDate) flags.push('missing_date');
    if (row.gross === null) flags.push('missing_total');
    if (!row.vendorVatId && (row.tax ?? 0) > 0) flags.push('missing_vat_id');
    if (row.net !== null && row.tax !== null && row.gross !== null && Math.abs(row.net + row.tax - row.gross) > 0.02) flags.push('total_mismatch');
    if (row.invoiceNumber && earlier.some((r) => same(r.invoiceNumber, row.invoiceNumber) && same(r.vendor, row.vendor))) flags.push('duplicate');
    if (row.dueDate && row.dueDate < new Date().toISOString().slice(0, 10)) flags.push('overdue');
    row.flags = flags.join(',');
    row.id = row.ref;
    return row;
  }

  const list = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  const store = (rows) => localStorage.setItem(KEY, JSON.stringify(rows.slice(-200)));

  async function process(file) {
    if (file.size > 15 * 1024 * 1024) throw fail(400, 'File is larger than 15 MB');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let source, xml;
    if (latin1(bytes.subarray(0, 1024)).includes('%PDF')) {
      xml = findEmbeddedXml(bytes);
      if (!xml) throw fail(503, 'This is an ordinary PDF. Reading it needs the AI step, which only runs in the full n8n version.');
      source = 'zugferd';
    } else {
      xml = utf8(bytes);
      if (!INVOICE_ROOT.test(xml)) throw fail(400, 'This file is not a PDF or an e-invoice XML');
      source = 'xrechnung';
    }
    const rows = list();
    const row = check({ ...readXml(xml), source, fileName: file.name }, rows);
    store(rows.concat(row));
    return { ok: true, invoice: row };
  }
  function decide(id, decision) {
    if (!['approved', 'rejected'].includes(decision)) throw fail(400, 'Decision must be approved or rejected');
    store(list().map((r) => (r.id === id ? { ...r, status: decision } : r)));
  }
  return { process, list, decide, reset: () => localStorage.removeItem(KEY) };
})();
