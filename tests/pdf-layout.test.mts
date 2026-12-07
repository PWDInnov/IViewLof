import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { jsPDF } from 'jspdf'
import { formatCurrencyNAD } from '../lib/financial-engine.ts'
import { getBillToLinesForPdf } from '../lib/receipt-customer.ts'
import {
  renderBusinessDocumentPdf,
  type PdfCompanyInfo,
  type PdfRenderInput,
} from '../lib/pdf-layout.ts'

const COMPANY: PdfCompanyInfo = {
  businessName: 'Independence View Loft Tours and Shuttle',
  phone: '+264 81 676 5239',
  email: 'info@independenceviewloft.com',
  address: '77 on Independence, Windhoek, Namibia',
  registration: 'CC/2024/01982',
  vatRegistered: true,
  vatNumber: 'VAT-448201-01-5',
  accountName: 'Independence View Loft Tours and Shuttle',
  bank: 'Bank Windhoek',
  accountNumber: '8019442018',
  branch: 'Independence Avenue',
  branchCode: '481-972',
  swift: 'BWLINANX',
  paymentTerms: 'Payment due within 7 days of invoice date. Please use invoice number as payment reference.',
}

function decodePdf(pdf: jsPDF): string {
  const uri = pdf.output('datauristring')
  const base64 = uri.split(',')[1] ?? ''
  return Buffer.from(base64, 'base64').toString('latin1')
}

function makeBaseInput(overrides: Partial<PdfRenderInput> = {}): PdfRenderInput {
  return {
    kind: overrides.kind ?? 'Invoice',
    number: overrides.number ?? 'INV-2026-0001',
    dateLabel: overrides.dateLabel ?? '07 Dec 2026',
    dueOrValidDateLabel: overrides.dueOrValidDateLabel ?? '14 Dec 2026',
    relatedInvoiceLabel: overrides.relatedInvoiceLabel ?? '—',
    billToLines: overrides.billToLines ?? [
      'Kalahari Executive Travel',
      'David Kangombe',
      '88 Independence Avenue, Windhoek',
      'david@kalahariexec.na',
    ],
    items: overrides.items ?? [
      {
        description: 'Airport Shuttle Transfer (HKIA to Windhoek CBD)',
        quantity: 2,
        unitPrice: 750,
        displayAmount: 1500,
      },
    ],
    totals: overrides.totals ?? {
      subtotal: 1500,
      vatTotal: 225,
      grandTotal: 1725,
    },
    vatRegistered: overrides.vatRegistered ?? true,
    vatRate: overrides.vatRate ?? 15,
    amountPaid: overrides.amountPaid ?? 0,
    balanceDue: overrides.balanceDue ?? 1725,
    notes: overrides.notes ?? COMPANY.paymentTerms,
    company: overrides.company ?? COMPANY,
    signatureName: overrides.signatureName ?? 'Chief Executive Officer',
    includeHeaderBuilding: overrides.includeHeaderBuilding ?? true,
    formatMoney: formatCurrencyNAD,
    logo: overrides.logo ?? null,
    signatureImage: overrides.signatureImage ?? null,
    stampImage: overrides.stampImage ?? null,
  }
}

function assertValidPdfAndSeparatedSignature(pdf: jsPDF, raw: string) {
  assert.equal(raw.startsWith('%PDF-'), true, 'PDF must start with valid %PDF- header')
  assert.equal(raw.includes('%%EOF'), true, 'PDF must end with %%EOF trailer')
  assert.equal(raw.includes('SIGNATURE & COMPANY STAMP'), true)
  assert.equal(raw.includes('BANK DETAILS'), true)
  assert.equal(raw.includes('NOTES & TERMS'), true)
  const pageSize = pdf.internal.pageSize
  assert.ok(Math.abs(pageSize.getWidth() - 210) < 0.5, 'Must preserve A4 portrait width (210mm)')
  assert.ok(Math.abs(pageSize.getHeight() - 297) < 0.5, 'Must preserve A4 portrait height (297mm)')
}

test('Scenario 1: Simple invoice with one service item fits cleanly on ONE A4 page', () => {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const plan = renderBusinessDocumentPdf(pdf, makeBaseInput())
  const raw = decodePdf(pdf)

  assert.equal(pdf.getNumberOfPages(), 1)
  assert.equal(plan.requiresMultiplePages, false)
  assert.ok(plan.measured.totalSinglePageHeight <= plan.metrics.contentBottomY)
  assertValidPdfAndSeparatedSignature(pdf, raw)
  assert.equal(raw.includes('Airport Shuttle Transfer'), true)
  assert.equal(raw.includes('Payment due within 7 days'), true)
  assert.equal(raw.includes('Chief Executive Officer'), true)
})

test('Scenario 2: Invoice with several service items (6 items + VAT) fits cleanly on ONE A4 page', () => {
  const items = [
    { description: 'VIP Airport Transfer - Hosea Kutako International Airport', quantity: 2, unitPrice: 850, displayAmount: 1700 },
    { description: 'Luxury Loft Accommodation (3 Nights, Independence View)', quantity: 3, unitPrice: 2400, displayAmount: 7200 },
    { description: 'Windhoek City & Historical Landmarks Guided Tour', quantity: 2, unitPrice: 950, displayAmount: 1900 },
    { description: 'Full-Day Chauffeur Driven SUV Hire with Fuel', quantity: 1, unitPrice: 3200, displayAmount: 3200 },
    { description: 'Daan Viljoen Sunset Game Drive Excursion', quantity: 2, unitPrice: 1100, displayAmount: 2200 },
    { description: 'Executive Business Lounge Departure Shuttle', quantity: 1, unitPrice: 650, displayAmount: 650 },
  ]
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const plan = renderBusinessDocumentPdf(
    pdf,
    makeBaseInput({
      number: 'INV-2026-0002',
      items,
      totals: { subtotal: 16850, vatTotal: 2527.5, grandTotal: 19377.5 },
      balanceDue: 19377.5,
    }),
  )
  const raw = decodePdf(pdf)

  assert.equal(pdf.getNumberOfPages(), 1)
  assert.equal(plan.requiresMultiplePages, false)
  assert.ok(plan.measured.totalSinglePageHeight <= plan.metrics.contentBottomY)
  assertValidPdfAndSeparatedSignature(pdf, raw)
  for (const item of items) {
    assert.equal(raw.includes(item.description.slice(0, 24)), true)
  }
})

test('Scenario 3: Invoice with longer Notes & Terms fits on ONE A4 page with no orphan sentence', () => {
  const longNotes =
    'Payment is due in full within 7 calendar days of the invoice date via EFT to the Bank Windhoek account listed above. ' +
    'Please quote the invoice number as your payment reference and email proof of payment to info@independenceviewloft.com. ' +
    'Bookings cancelled within 48 hours of scheduled departure incur a 50% cancellation fee; no-shows are billed in full. ' +
    'All transfers include comprehensive passenger liability coverage, bottled water, and complimentary flight delay monitoring. ' +
    'Late payments may attract interest at 2% per month on overdue balances. Thank you for choosing Independence View Loft Tours and Shuttle.'

  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const plan = renderBusinessDocumentPdf(
    pdf,
    makeBaseInput({
      number: 'INV-2026-0003',
      items: [
        { description: 'Executive Shuttle Return Transfer', quantity: 2, unitPrice: 900, displayAmount: 1800 },
        { description: 'Loft Accommodation Suite (2 Nights)', quantity: 2, unitPrice: 2200, displayAmount: 4400 },
      ],
      totals: { subtotal: 6200, vatTotal: 930, grandTotal: 7130 },
      balanceDue: 7130,
      notes: longNotes,
    }),
  )
  const raw = decodePdf(pdf)

  assert.equal(pdf.getNumberOfPages(), 1)
  assert.equal(plan.requiresMultiplePages, false)
  assertValidPdfAndSeparatedSignature(pdf, raw)
  assert.equal(raw.includes('Thank you for choosing Independence View Loft'), true)
})

test('Scenario 4: Quotation with Customer Acceptance section fits on ONE A4 page', () => {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const plan = renderBusinessDocumentPdf(
    pdf,
    makeBaseInput({
      kind: 'Quotation',
      number: 'QTN-2026-0004',
      items: [
        { description: '3-Day Sossusvlei & Namib Desert Private Guided Safari', quantity: 2, unitPrice: 5500, displayAmount: 11000 },
        { description: 'Airport Meet-and-Greet & Return Private Transfer', quantity: 1, unitPrice: 1200, displayAmount: 1200 },
        { description: 'Accommodation Package at Independence View Loft (2 Nights)', quantity: 2, unitPrice: 2100, displayAmount: 4200 },
      ],
      totals: { subtotal: 16400, vatTotal: 2460, grandTotal: 18860 },
      notes: 'This quotation is valid for 14 days from issue date. A 50% deposit confirms your reservation.',
    }),
  )
  const raw = decodePdf(pdf)

  assert.equal(pdf.getNumberOfPages(), 1)
  assert.equal(plan.requiresMultiplePages, false)
  assertValidPdfAndSeparatedSignature(pdf, raw)
  assert.equal(raw.includes('QUOTATION DETAILS'), true)
  assert.equal(raw.includes('CUSTOMER ACCEPTANCE'), true)
  assert.equal(raw.includes('I accept this quotation and the terms above.'), true)
})

test('Scenario 5: Receipt with full 7-field inherited customer snapshot fits cleanly on ONE A4 page', () => {
  const receiptBillTo = getBillToLinesForPdf(
    {
      id: 'cust-b',
      name: 'David Kangombe',
      company: 'Kalahari Executive Travel',
      phone: '+264 81 355 9090',
      email: 'david@kalahariexec.na',
      title: 'Managing Partner',
      attention: 'Accounts Payable',
      address: '88 Independence Avenue, Windhoek',
    },
    'Receipt',
  )

  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const plan = renderBusinessDocumentPdf(
    pdf,
    makeBaseInput({
      kind: 'Receipt',
      number: 'RCP-2026-0005',
      relatedInvoiceLabel: 'INV-2026-0002',
      billToLines: receiptBillTo,
      items: [
        { description: 'Payment for INV-2026-0002', quantity: 1, unitPrice: 5000, displayAmount: 5000 },
      ],
      totals: { subtotal: 5000, vatTotal: 0, grandTotal: 5000 },
      vatRegistered: false,
      vatRate: 0,
      amountPaid: 5000,
      balanceDue: 0,
      includeHeaderBuilding: false,
      notes: 'Thank you for your payment received via Bank Transfer.',
    }),
  )
  const raw = decodePdf(pdf)

  assert.equal(pdf.getNumberOfPages(), 1)
  assert.equal(plan.requiresMultiplePages, false)
  assertValidPdfAndSeparatedSignature(pdf, raw)
  assert.equal(raw.includes('RECEIPT DETAILS'), true)
  assert.equal(raw.includes('INV-2026-0002'), true)
  assert.equal(plan.measured.billToLines.join(' ').includes('Attn: Accounts Payable'), true)
  assert.equal(raw.includes('Attn: Accounts'), true)
  assert.equal(raw.includes('Payable'), true)
  assert.equal(raw.includes('+264 81 355 9090'), true)
})

test('Scenario 6: Document with genuinely large content (22 items + extensive notes) flows cleanly across 2+ A4 pages', () => {
  const manyItems = Array.from({ length: 22 }, (_, i) => ({
    description: `Corporate Fleet Shuttle Service Leg #${i + 1} - Windhoek Executive Route`,
    quantity: 1,
    unitPrice: 450 + i * 10,
    displayAmount: 450 + i * 10,
  }))
  const subtotal = manyItems.reduce((sum, item) => sum + item.displayAmount, 0)
  const vatTotal = Number((subtotal * 0.15).toFixed(2))
  const grandTotal = Number((subtotal + vatTotal).toFixed(2))

  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const plan = renderBusinessDocumentPdf(
    pdf,
    makeBaseInput({
      number: 'INV-2026-0006',
      items: manyItems,
      totals: { subtotal, vatTotal, grandTotal },
      balanceDue: grandTotal,
      notes:
        'Consolidated monthly corporate fleet transport invoice. ' +
        'All trip logs are archived and available upon request from our operations desk. ' +
        'Settlement is due within 14 days via EFT.',
    }),
  )
  const raw = decodePdf(pdf)

  assert.equal(plan.tier, 'multi-page')
  assert.equal(plan.requiresMultiplePages, true)
  assert.ok(pdf.getNumberOfPages() >= 2, 'Genuinely long document should paginate across 2+ pages')
  assertValidPdfAndSeparatedSignature(pdf, raw)
  assert.equal(raw.includes('Leg #1'), true)
  assert.equal(raw.includes('Leg #22'), true)
  assert.equal(raw.includes('Page 1 of'), true)
  assert.equal(raw.includes('Page 2 of'), true)

  // Verify real company stamp PNG maintains non-overlapping separation in every layout tier
  const stampBuf = fs.readFileSync('public/company-stamp.png')
  const stampW = stampBuf.readUInt32BE(16)
  const stampH = stampBuf.readUInt32BE(20)
  const stampScale = Math.min(plan.metrics.stampSlotMaxWidth / stampW, plan.metrics.stampSlotMaxHeight / stampH)
  const stampDrawW = stampW * stampScale
  const stampX = plan.metrics.stampSlotX + (plan.metrics.stampSlotMaxWidth - stampDrawW)
  const sigRightMax = 113 + plan.metrics.signatureSlotMaxWidth
  assert.ok(stampX - sigRightMax >= 5 - 1e-6, 'Signature and stamp must maintain >= 5mm separation')
})
