import type { jsPDF } from 'jspdf'

export type PdfTotals = {
  subtotal: number
  vatTotal: number
  grandTotal: number
}

export type PdfDocKind = 'Invoice' | 'Quotation' | 'Receipt'

export type PdfFitTier =
  | 'standard'
  | 'compact-spacing'
  | 'compact-typography'
  | 'scaled-fit'
  | 'multi-page'

export type PdfImageAsset = {
  dataUrl: string
  width: number
  height: number
  format?: 'PNG' | 'JPEG'
}

export type PdfLineItemInput = {
  description: string
  quantity: number
  unitPrice: number
  displayAmount: number
}

export type PdfCompanyInfo = {
  businessName: string
  phone: string
  email: string
  address: string
  registration: string
  vatRegistered: boolean
  vatNumber: string
  accountName: string
  bank: string
  accountNumber: string
  branch: string
  branchCode: string
  swift: string
  paymentTerms: string
}

export type PdfReceiptDetails = {
  badgeState: 'paid' | 'partial' | 'pending'
  badgeLabel: string
  statusSubtext: string
  paymentStatusLabel: string
  paymentDescription: string
  paymentMethod: string
  paymentReference: string
  relatedInvoiceNumber: string
  hasRelatedInvoice: boolean
  amountReceived: number
  originalInvoiceAmount: number | null
  previousPaymentsAmount: number
  totalPaidToDate: number | null
  outstandingBalance: number | null
  isFullySettled: boolean
  isPartialPayment: boolean
  itemsFromRelatedInvoice: boolean
}

export type PdfRenderInput = {
  kind: PdfDocKind
  number: string
  dateLabel: string
  dueOrValidDateLabel: string
  relatedInvoiceLabel: string
  billToLines: string[]
  items: PdfLineItemInput[]
  totals: PdfTotals
  vatRegistered: boolean
  vatRate: number
  amountPaid: number
  balanceDue: number
  notes: string
  company: PdfCompanyInfo
  signatureName: string
  includeHeaderBuilding: boolean
  formatMoney: (value: number) => string
  logo?: PdfImageAsset | null
  headerCompositeBuilder?: (
    widthMm: number,
    heightMm: number,
    logoHeightMm: number,
  ) => string | null
  signatureImage?: PdfImageAsset | null
  stampImage?: PdfImageAsset | null
  receiptDetails?: PdfReceiptDetails | null
}

export type PdfLayoutMetrics = {
  tier: PdfFitTier
  headerScale: number
  pageWidth: number
  pageHeight: number
  marginX: number
  contentWidth: number
  footerLineY: number
  footerTextY: number
  contentBottomY: number
  headerTopY: number
  logoHeight: number
  contactFontSize: number
  contactLineHeight: number
  contactTopGap: number
  contactBottomGap: number
  headerToPartiesGap: number
  partyFontSize: number
  partyHeadingFontSize: number
  partyLineHeight: number
  minPartyBoxHeight: number
  partyBottomPad: number
  partiesToTableGap: number
  tableHeaderHeight: number
  tableFontSize: number
  tableLineHeight: number
  tableRowVerticalPad: number
  minItemRowHeight: number
  tableToTotalsGap: number
  totalsFontSize: number
  totalsLineHeight: number
  grandTotalBoxHeight: number
  grandTotalFontSize: number
  grandTotalAfterGap: number
  invoicePaidFontSize: number
  invoicePaidLineHeight: number
  totalsToDetailsGap: number
  minDetailsBoxHeight: number
  detailsHeadingFontSize: number
  bankFontSize: number
  bankLineHeight: number
  signatureFontSize: number
  signatureSlotMaxWidth: number
  signatureSlotMaxHeight: number
  stampSlotX: number
  stampSlotMaxWidth: number
  stampSlotMaxHeight: number
  detailsToNotesGap: number
  notesHeadingFontSize: number
  notesHeadingGap: number
  notesFontSize: number
  notesLineHeight: number
  notesToAcceptanceGap: number
  acceptanceFontSize: number
  acceptanceLineHeight: number
  acceptanceHeight: number
}

export type PdfMeasuredContent = {
  contactLines: string[]
  billToLines: string[]
  itemWrappedDescriptions: string[][]
  bankLines: string[]
  noteLines: string[]
  headerHeight: number
  headerBottomY: number
  partyBoxHeight: number
  itemRowHeights: number[]
  itemsTotalHeight: number
  totalsHeight: number
  detailsBoxHeight: number
  notesBlockHeight: number
  acceptanceBlockHeight: number
  totalSinglePageHeight: number
}

export type PdfLayoutPlan = {
  tier: PdfFitTier
  requiresMultiplePages: boolean
  metrics: PdfLayoutMetrics
  measured: PdfMeasuredContent
}

export const A4_WIDTH_MM = 210
export const A4_HEIGHT_MM = 297
export const PDF_MARGIN_X = 15
export const PDF_CONTENT_WIDTH = 180
export const PDF_FOOTER_LINE_Y = 282
export const PDF_FOOTER_TEXT_Y = 288
export const PDF_SAFE_CONTENT_BOTTOM_Y = 277

const BASE_STANDARD_METRICS: PdfLayoutMetrics = {
  tier: 'standard',
  headerScale: 1,
  pageWidth: A4_WIDTH_MM,
  pageHeight: A4_HEIGHT_MM,
  marginX: PDF_MARGIN_X,
  contentWidth: PDF_CONTENT_WIDTH,
  footerLineY: PDF_FOOTER_LINE_Y,
  footerTextY: PDF_FOOTER_TEXT_Y,
  contentBottomY: PDF_SAFE_CONTENT_BOTTOM_Y,
  headerTopY: 10,
  logoHeight: 77,
  contactFontSize: 8,
  contactLineHeight: 3.6,
  contactTopGap: 5,
  contactBottomGap: 4,
  headerToPartiesGap: 7,
  partyFontSize: 8,
  partyHeadingFontSize: 8,
  partyLineHeight: 4.1,
  minPartyBoxHeight: 30,
  partyBottomPad: 4,
  partiesToTableGap: 8,
  tableHeaderHeight: 10,
  tableFontSize: 8,
  tableLineHeight: 3.8,
  tableRowVerticalPad: 4.2,
  minItemRowHeight: 12,
  tableToTotalsGap: 8,
  totalsFontSize: 9,
  totalsLineHeight: 7,
  grandTotalBoxHeight: 12,
  grandTotalFontSize: 11,
  grandTotalAfterGap: 6,
  invoicePaidFontSize: 8,
  invoicePaidLineHeight: 5.5,
  totalsToDetailsGap: 4,
  minDetailsBoxHeight: 48,
  detailsHeadingFontSize: 8,
  bankFontSize: 7,
  bankLineHeight: 3.7,
  signatureFontSize: 7,
  signatureSlotMaxWidth: 34,
  signatureSlotMaxHeight: 18,
  stampSlotX: 152,
  stampSlotMaxWidth: 39,
  stampSlotMaxHeight: 20,
  detailsToNotesGap: 6,
  notesHeadingFontSize: 8,
  notesHeadingGap: 5,
  notesFontSize: 7,
  notesLineHeight: 4,
  notesToAcceptanceGap: 6,
  acceptanceFontSize: 8,
  acceptanceLineHeight: 7,
  acceptanceHeight: 20,
}

const COMPACT_SPACING_METRICS: PdfLayoutMetrics = {
  ...BASE_STANDARD_METRICS,
  tier: 'compact-spacing',
  headerTopY: 9,
  logoHeight: 77,
  contactTopGap: 3.5,
  contactBottomGap: 2.5,
  headerToPartiesGap: 4.5,
  partyLineHeight: 3.8,
  minPartyBoxHeight: 25,
  partyBottomPad: 3,
  partiesToTableGap: 5,
  tableHeaderHeight: 8.5,
  tableLineHeight: 3.5,
  tableRowVerticalPad: 2.8,
  minItemRowHeight: 8.5,
  tableToTotalsGap: 5,
  totalsLineHeight: 5.5,
  grandTotalBoxHeight: 10,
  grandTotalAfterGap: 4,
  invoicePaidLineHeight: 4.5,
  totalsToDetailsGap: 3,
  minDetailsBoxHeight: 42,
  bankLineHeight: 3.4,
  signatureSlotMaxHeight: 15.5,
  stampSlotMaxHeight: 17.5,
  detailsToNotesGap: 4.5,
  notesHeadingGap: 4,
  notesLineHeight: 3.4,
  notesToAcceptanceGap: 4,
  acceptanceLineHeight: 5.5,
  acceptanceHeight: 16,
}

const COMPACT_TYPOGRAPHY_METRICS: PdfLayoutMetrics = {
  ...COMPACT_SPACING_METRICS,
  tier: 'compact-typography',
  contactFontSize: 7.4,
  contactLineHeight: 3.2,
  partyFontSize: 7.4,
  partyHeadingFontSize: 7.5,
  partyLineHeight: 3.4,
  minPartyBoxHeight: 22.5,
  tableFontSize: 7.4,
  tableLineHeight: 3.2,
  tableRowVerticalPad: 2.2,
  minItemRowHeight: 7.4,
  tableHeaderHeight: 7.8,
  totalsFontSize: 8.4,
  totalsLineHeight: 4.8,
  grandTotalBoxHeight: 9.2,
  grandTotalFontSize: 10,
  grandTotalAfterGap: 3.5,
  invoicePaidFontSize: 7.4,
  invoicePaidLineHeight: 4,
  minDetailsBoxHeight: 39,
  detailsHeadingFontSize: 7.5,
  bankFontSize: 6.6,
  bankLineHeight: 3.1,
  signatureFontSize: 6.6,
  signatureSlotMaxHeight: 14.5,
  stampSlotMaxHeight: 16,
  detailsToNotesGap: 3.8,
  notesHeadingFontSize: 7.5,
  notesHeadingGap: 3.5,
  notesFontSize: 6.6,
  notesLineHeight: 3.1,
  notesToAcceptanceGap: 3.5,
  acceptanceFontSize: 7.4,
  acceptanceLineHeight: 5,
  acceptanceHeight: 14.5,
}

function buildScaledMetrics(headerScale: number): PdfLayoutMetrics {
  const tightened = headerScale <= 0.8
  return {
    ...COMPACT_TYPOGRAPHY_METRICS,
    tier: 'scaled-fit',
    headerScale,
    headerTopY: 8.5,
    logoHeight: Number((77 * headerScale).toFixed(2)),
    contactTopGap: 2.8,
    contactBottomGap: 2.2,
    headerToPartiesGap: tightened ? 3.5 : 4,
    partyFontSize: tightened ? 7.1 : 7.3,
    partyLineHeight: tightened ? 3.2 : 3.35,
    minPartyBoxHeight: tightened ? 21 : 22,
    partyBottomPad: 2.4,
    partiesToTableGap: tightened ? 3.8 : 4.4,
    tableHeaderHeight: tightened ? 7.2 : 7.6,
    tableFontSize: tightened ? 7.1 : 7.3,
    tableLineHeight: tightened ? 3.0 : 3.15,
    tableRowVerticalPad: tightened ? 1.8 : 2.1,
    minItemRowHeight: tightened ? 6.6 : 7.1,
    tableToTotalsGap: tightened ? 3.8 : 4.5,
    totalsFontSize: tightened ? 8 : 8.2,
    totalsLineHeight: tightened ? 4.4 : 4.7,
    grandTotalBoxHeight: tightened ? 8.6 : 9,
    grandTotalFontSize: tightened ? 9.5 : 9.8,
    grandTotalAfterGap: 3,
    invoicePaidFontSize: tightened ? 7.1 : 7.3,
    invoicePaidLineHeight: tightened ? 3.7 : 3.9,
    totalsToDetailsGap: 2.8,
    minDetailsBoxHeight: tightened ? 36.5 : 38,
    bankFontSize: 6.5,
    bankLineHeight: 2.95,
    signatureFontSize: 6.5,
    signatureSlotMaxHeight: tightened ? 13.5 : 14,
    stampSlotMaxHeight: tightened ? 14.5 : 15.5,
    detailsToNotesGap: 3.2,
    notesHeadingFontSize: 7.3,
    notesHeadingGap: 3.2,
    notesFontSize: 6.5,
    notesLineHeight: 2.95,
    notesToAcceptanceGap: 3,
    acceptanceFontSize: 7.1,
    acceptanceLineHeight: 4.6,
    acceptanceHeight: 13.5,
    footerLineY: 283,
    footerTextY: 289,
    contentBottomY: 279,
  }
}

const SCALED_STEPS = [0.92, 0.86, 0.8, 0.74, 0.68] as const

export function buildCompanyContactString(company: PdfCompanyInfo): string {
  return [
    company.phone,
    company.email,
    company.address,
    company.registration ? `Registration: ${company.registration}` : '',
    company.vatRegistered && company.vatNumber ? `VAT No: ${company.vatNumber}` : '',
  ]
    .filter(Boolean)
    .join('  |  ')
}

export function buildBankDetailLines(company: PdfCompanyInfo): string[] {
  const lines = [
    company.accountName ? `Account Name: ${company.accountName}` : '',
    company.bank ? `Bank: ${company.bank}` : '',
    company.accountNumber ? `Account No: ${company.accountNumber}` : '',
    company.branch ? `Branch Name: ${company.branch}` : '',
    company.branchCode ? `Branch Code: ${company.branchCode}` : '',
    company.swift ? `SWIFT: ${company.swift}` : '',
  ].filter(Boolean)
  return lines.length ? lines : ['Bank details not set']
}

function splitLines(
  pdf: jsPDF,
  lines: string | string[],
  maxWidth: number,
  fontSize: number,
  fontStyle: 'normal' | 'bold' = 'normal',
): string[] {
  pdf.setFont('helvetica', fontStyle)
  pdf.setFontSize(fontSize)
  const list = Array.isArray(lines) ? lines : [lines]
  const out: string[] = []
  for (const entry of list) {
    const wrapped = pdf.splitTextToSize(entry || '', maxWidth) as string[]
    if (wrapped.length === 0) {
      out.push('')
    } else {
      out.push(...wrapped)
    }
  }
  return out
}

export function measureDocumentWithMetrics(
  pdf: jsPDF,
  input: PdfRenderInput,
  metrics: PdfLayoutMetrics,
): PdfMeasuredContent {
  const contactText = buildCompanyContactString(input.company)
  const contactLines = contactText
    ? splitLines(pdf, contactText, metrics.contentWidth, metrics.contactFontSize)
    : []
  const contactBlockHeight = contactLines.length * metrics.contactLineHeight
  const headerHeight =
    metrics.logoHeight +
    metrics.contactTopGap +
    contactBlockHeight +
    metrics.contactBottomGap
  const headerBottomY = metrics.headerTopY + headerHeight

  const rawBillTo = input.billToLines.length ? input.billToLines : ['Customer / Company']
  const billToLines = splitLines(pdf, rawBillTo, 76, metrics.partyFontSize)
  const billToNeeded = 10 + billToLines.length * metrics.partyLineHeight + metrics.partyBottomPad
  const detailsNeeded = 10 + 3 * (metrics.partyLineHeight + 2.2) + metrics.partyBottomPad
  const partyBoxHeight = Math.max(metrics.minPartyBoxHeight, billToNeeded, detailsNeeded)

  const activeItems = input.items.filter(item => item.description.trim())
  const itemWrappedDescriptions = activeItems.map(item =>
    splitLines(pdf, item.description.trim(), 84, metrics.tableFontSize),
  )
  const itemRowHeights = itemWrappedDescriptions.map(lines =>
    Math.max(
      metrics.minItemRowHeight,
      lines.length * metrics.tableLineHeight + metrics.tableRowVerticalPad,
    ),
  )
  const itemsTotalHeight =
    metrics.tableHeaderHeight + itemRowHeights.reduce((sum, h) => sum + h, 0)

  let totalsHeight = metrics.tableToTotalsGap + metrics.totalsLineHeight
  if (input.vatRegistered) totalsHeight += metrics.totalsLineHeight
  totalsHeight += metrics.grandTotalBoxHeight + metrics.grandTotalAfterGap
  if (input.kind === 'Invoice') {
    totalsHeight += metrics.invoicePaidLineHeight * 2 + 2
  }

  const rawBankLines = buildBankDetailLines(input.company)
  const bankLines = splitLines(pdf, rawBankLines, 78, metrics.bankFontSize)
  const bankNeeded = 12 + bankLines.length * metrics.bankLineHeight + 4
  const signatureNeeded = 10 + metrics.signatureSlotMaxHeight + 17
  const detailsBoxHeight = Math.max(metrics.minDetailsBoxHeight, bankNeeded, signatureNeeded)

  const notesSource = (input.notes || input.company.paymentTerms || '').trim()
  const noteLines = notesSource
    ? splitLines(pdf, notesSource, metrics.contentWidth, metrics.notesFontSize)
    : []
  const notesBlockHeight =
    metrics.detailsToNotesGap +
    metrics.notesHeadingGap +
    Math.max(1, noteLines.length) * metrics.notesLineHeight

  const acceptanceBlockHeight =
    input.kind === 'Quotation'
      ? metrics.notesToAcceptanceGap + metrics.acceptanceHeight
      : 0

  const totalSinglePageHeight =
    headerBottomY +
    metrics.headerToPartiesGap +
    partyBoxHeight +
    metrics.partiesToTableGap +
    itemsTotalHeight +
    totalsHeight +
    metrics.totalsToDetailsGap +
    detailsBoxHeight +
    notesBlockHeight +
    acceptanceBlockHeight

  return {
    contactLines,
    billToLines,
    itemWrappedDescriptions,
    bankLines,
    noteLines,
    headerHeight,
    headerBottomY,
    partyBoxHeight,
    itemRowHeights,
    itemsTotalHeight,
    totalsHeight,
    detailsBoxHeight,
    notesBlockHeight,
    acceptanceBlockHeight,
    totalSinglePageHeight,
  }
}

/**
 * Evaluates progressive layout tiers to fit a document onto ONE A4 portrait page
 * while preserving readability, branding, aspect ratios, and signature/stamp separation.
 * Only allows multiple pages when content genuinely exceeds readable single-page capacity.
 */
export function planA4PdfLayout(pdf: jsPDF, input: PdfRenderInput): PdfLayoutPlan {
  if (input.kind === 'Receipt') {
    return planReceiptA4PdfLayout(pdf, input)
  }

  const candidates: PdfLayoutMetrics[] = [
    BASE_STANDARD_METRICS,
    COMPACT_SPACING_METRICS,
    COMPACT_TYPOGRAPHY_METRICS,
    ...SCALED_STEPS.map(buildScaledMetrics),
  ]

  for (const metrics of candidates) {
    const measured = measureDocumentWithMetrics(pdf, input, metrics)
    if (measured.totalSinglePageHeight <= metrics.contentBottomY) {
      return {
        tier: metrics.tier,
        requiresMultiplePages: false,
        metrics,
        measured,
      }
    }
  }

  // Genuine multi-page document: use comfortable compact spacing instead of over-shrinking
  const multiMetrics: PdfLayoutMetrics = {
    ...COMPACT_SPACING_METRICS,
    tier: 'multi-page',
  }
  const measured = measureDocumentWithMetrics(pdf, input, multiMetrics)
  return {
    tier: 'multi-page',
    requiresMultiplePages: true,
    metrics: multiMetrics,
    measured,
  }
}

function drawFooterOnAllPages(pdf: jsPDF, businessName: string, metrics: PdfLayoutMetrics) {
  const totalPages = pdf.getNumberOfPages()
  for (let page = 1; page <= totalPages; page++) {
    pdf.setPage(page)
    pdf.setDrawColor('#D49A19')
    pdf.setLineWidth(0.4)
    pdf.line(metrics.marginX, metrics.footerLineY, 195, metrics.footerLineY)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(8)
    pdf.setTextColor(90)
    const footerLabel =
      totalPages > 1 ? `${businessName}  ·  Page ${page} of ${totalPages}` : businessName
    pdf.text(footerLabel, 105, metrics.footerTextY, { align: 'center' })
  }
}

function drawTableHeader(pdf: jsPDF, y: number, metrics: PdfLayoutMetrics) {
  pdf.setFillColor('#102A4C')
  pdf.rect(metrics.marginX, y, metrics.contentWidth, metrics.tableHeaderHeight, 'F')
  pdf.setTextColor(255)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(metrics.tableFontSize)
  const textY = y + metrics.tableHeaderHeight * 0.68
  pdf.text('ITEM', 19, textY)
  pdf.text('DESCRIPTION', 34, textY)
  pdf.text('QTY', 123, textY)
  pdf.text('UNIT PRICE', 145, textY)
  pdf.text('NET PRICE', 177, textY)
}

function startContinuationPage(pdf: jsPDF, metrics: PdfLayoutMetrics): number {
  pdf.addPage()
  pdf.setFillColor('#102A4C')
  pdf.rect(0, 0, A4_WIDTH_MM, 5, 'F')
  return 16
}

/**
 * Renders an Invoice, Quotation, or Receipt onto a jsPDF A4 portrait document
 * using the intelligent single-page fitting layout plan.
 */
export function renderBusinessDocumentPdf(pdf: jsPDF, input: PdfRenderInput): PdfLayoutPlan {
  if (input.kind === 'Receipt') {
    return renderReceiptPdf(pdf, input)
  }

  const plan = planA4PdfLayout(pdf, input)
  const { metrics, measured, requiresMultiplePages } = plan
  const navy = '#102A4C'
  const gold = '#D49A19'

  // Top navy bar
  pdf.setFillColor(navy)
  pdf.rect(0, 0, A4_WIDTH_MM, 7, 'F')

  // Header image (building composite for Invoice/Quotation or centered logo)
  let renderedWithBuilding = false
  if (input.includeHeaderBuilding && input.headerCompositeBuilder) {
    try {
      const composite = input.headerCompositeBuilder(
        metrics.contentWidth,
        measured.headerHeight,
        metrics.logoHeight,
      )
      if (composite) {
        pdf.addImage(
          composite,
          'JPEG',
          metrics.marginX,
          metrics.headerTopY,
          metrics.contentWidth,
          measured.headerHeight,
        )
        renderedWithBuilding = true
      }
    } catch {
      /* Fall back to plain logo if optional header background cannot be decoded. */
    }
  }
  if (!renderedWithBuilding && input.logo) {
    const logoWidth =
      input.logo.width && input.logo.height
        ? Math.min(metrics.contentWidth, metrics.logoHeight * (input.logo.width / input.logo.height))
        : metrics.contentWidth
    const logoX = metrics.marginX + (metrics.contentWidth - logoWidth) / 2
    pdf.addImage(
      input.logo.dataUrl,
      input.logo.format ?? 'JPEG',
      logoX,
      metrics.headerTopY,
      logoWidth,
      metrics.logoHeight,
    )
  }

  // Company contact strip
  const contactY = metrics.headerTopY + metrics.logoHeight + metrics.contactTopGap
  if (measured.contactLines.length > 0) {
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(metrics.contactFontSize)
    pdf.setTextColor(input.includeHeaderBuilding ? 45 : 70)
    measured.contactLines.forEach((line, index) => {
      pdf.text(line, metrics.marginX, contactY + index * metrics.contactLineHeight)
    })
  }

  // Gold header divider
  pdf.setDrawColor(gold)
  pdf.setLineWidth(0.8)
  pdf.line(metrics.marginX, measured.headerBottomY, 195, measured.headerBottomY)

  // Parties row (BILL TO + Document DETAILS)
  const partiesY = measured.headerBottomY + metrics.headerToPartiesGap
  pdf.setFillColor(247, 247, 245)
  pdf.setDrawColor(220)
  pdf.setLineWidth(0.2)
  pdf.roundedRect(15, partiesY, 86, measured.partyBoxHeight, 2, 2, 'FD')
  pdf.roundedRect(109, partiesY, 86, measured.partyBoxHeight, 2, 2, 'FD')

  pdf.setTextColor(navy)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(metrics.partyHeadingFontSize)
  pdf.text('BILL TO', 20, partiesY + 6)
  pdf.setTextColor(35)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(metrics.partyFontSize)
  measured.billToLines.forEach((line, index) => {
    pdf.text(line, 20, partiesY + 11.5 + index * metrics.partyLineHeight)
  })

  pdf.setTextColor(navy)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(metrics.partyHeadingFontSize)
  pdf.text(`${input.kind.toUpperCase()} DETAILS`, 114, partiesY + 6)
  pdf.setTextColor(35)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(metrics.partyFontSize)
  const detailStep = metrics.partyLineHeight + 2.2
  pdf.text(`${input.kind} No:`, 114, partiesY + 12)
  pdf.setFont('helvetica', 'bold')
  pdf.text(input.number, 153, partiesY + 12)
  pdf.setFont('helvetica', 'normal')
  pdf.text(`Date: ${input.dateLabel}`, 114, partiesY + 12 + detailStep)
  const thirdDetailLabel =
    input.kind === 'Quotation'
      ? `Valid Until: ${input.dueOrValidDateLabel}`
      : input.kind === 'Invoice'
        ? `Due Date: ${input.dueOrValidDateLabel}`
        : `Invoice: ${input.relatedInvoiceLabel}`
  pdf.text(thirdDetailLabel, 114, partiesY + 12 + detailStep * 2)

  // Service Items table
  let y = partiesY + measured.partyBoxHeight + metrics.partiesToTableGap
  drawTableHeader(pdf, y, metrics)
  y += metrics.tableHeaderHeight

  const activeItems = input.items.filter(item => item.description.trim())
  activeItems.forEach((item, index) => {
    const rowHeight = measured.itemRowHeights[index]
    const descLines = measured.itemWrappedDescriptions[index]

    if (requiresMultiplePages && y + rowHeight > metrics.contentBottomY - 6) {
      y = startContinuationPage(pdf, metrics)
      drawTableHeader(pdf, y, metrics)
      y += metrics.tableHeaderHeight
    }

    pdf.setTextColor(35)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(metrics.tableFontSize)
    const firstLineY = y + metrics.tableRowVerticalPad * 0.55 + metrics.tableLineHeight * 0.72
    pdf.text(String(index + 1), 19, firstLineY)
    descLines.forEach((descLine, lineIndex) => {
      pdf.text(descLine, 34, firstLineY + lineIndex * metrics.tableLineHeight)
    })
    pdf.text(String(item.quantity), 123, firstLineY)
    pdf.text(input.formatMoney(item.unitPrice), 145, firstLineY)
    pdf.text(input.formatMoney(item.displayAmount), 177, firstLineY)

    pdf.setDrawColor(220)
    pdf.setLineWidth(0.2)
    pdf.line(metrics.marginX, y + rowHeight, 195, y + rowHeight)
    y += rowHeight
  })

  // Totals block (keep totals together on one page)
  if (requiresMultiplePages && y + measured.totalsHeight > metrics.contentBottomY) {
    y = startContinuationPage(pdf, metrics)
  }

  y += metrics.tableToTotalsGap
  pdf.setFont('helvetica', 'bold')
  pdf.setTextColor(70)
  pdf.setFontSize(metrics.totalsFontSize)
  pdf.text(`SUB TOTAL: ${input.formatMoney(input.totals.subtotal)}`, 195, y, { align: 'right' })
  y += metrics.totalsLineHeight

  if (input.vatRegistered) {
    pdf.text(`VAT (${input.vatRate}%): ${input.formatMoney(input.totals.vatTotal)}`, 195, y, {
      align: 'right',
    })
    y += metrics.totalsLineHeight
  }

  pdf.setFillColor(navy)
  pdf.roundedRect(122, y - 2, 73, metrics.grandTotalBoxHeight, 2, 2, 'F')
  pdf.setTextColor(255)
  pdf.setFontSize(metrics.grandTotalFontSize)
  pdf.text(
    `GRAND TOTAL: ${input.formatMoney(input.totals.grandTotal)}`,
    158.5,
    y - 2 + metrics.grandTotalBoxHeight * 0.67,
    { align: 'center' },
  )
  y += metrics.grandTotalBoxHeight - 2 + metrics.grandTotalAfterGap

  if (input.kind === 'Invoice') {
    pdf.setTextColor(70)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(metrics.invoicePaidFontSize)
    pdf.text(`Amount paid: ${input.formatMoney(input.amountPaid)}`, 195, y, { align: 'right' })
    y += metrics.invoicePaidLineHeight
    pdf.text(`Balance due: ${input.formatMoney(input.balanceDue)}`, 195, y, { align: 'right' })
    y += metrics.invoicePaidLineHeight + 2
  }

  // Bank Details & Signature/Stamp section
  // In multi-page mode, if details + notes would leave an orphan trailing note alone on the next page,
  // move the details + notes closing block together onto the continuation page.
  const closingCombinedHeight =
    metrics.totalsToDetailsGap +
    measured.detailsBoxHeight +
    measured.notesBlockHeight +
    measured.acceptanceBlockHeight
  const remainingOnPage = metrics.contentBottomY - y

  let detailsY = y + metrics.totalsToDetailsGap
  if (requiresMultiplePages) {
    const detailsFitsAlone = detailsY + measured.detailsBoxHeight <= metrics.contentBottomY
    const notesAndAcceptanceHeight = measured.notesBlockHeight + measured.acceptanceBlockHeight
    const wouldOrphanTinyTail =
      detailsFitsAlone &&
      y + closingCombinedHeight > metrics.contentBottomY &&
      notesAndAcceptanceHeight < 36 &&
      remainingOnPage < closingCombinedHeight

    if (!detailsFitsAlone || wouldOrphanTinyTail) {
      detailsY = startContinuationPage(pdf, metrics)
    }
  }

  pdf.setDrawColor(215)
  pdf.setFillColor(255, 255, 255)
  pdf.setLineWidth(0.2)
  pdf.roundedRect(15, detailsY, 86, measured.detailsBoxHeight, 2, 2, 'FD')
  pdf.roundedRect(109, detailsY, 86, measured.detailsBoxHeight, 2, 2, 'FD')

  pdf.setFont('helvetica', 'bold')
  pdf.setTextColor(45)
  pdf.setFontSize(metrics.detailsHeadingFontSize)
  pdf.text('BANK DETAILS', 19, detailsY + 6.5)
  pdf.setFont('helvetica', 'normal')
  pdf.setTextColor(90)
  pdf.setFontSize(metrics.bankFontSize)
  measured.bankLines.forEach((line, index) => {
    pdf.text(line, 19, detailsY + 12 + index * metrics.bankLineHeight)
  })

  pdf.setFont('helvetica', 'bold')
  pdf.setTextColor(45)
  pdf.setFontSize(metrics.detailsHeadingFontSize)
  pdf.text('SIGNATURE & COMPANY STAMP', 113, detailsY + 6.5)

  const signatureY = detailsY + 10
  const sigLineY = signatureY + metrics.signatureSlotMaxHeight + 0.8
  const stampSlotTop = signatureY - 1
  if (input.signatureImage) {
    const scale = Math.min(
      metrics.signatureSlotMaxWidth / input.signatureImage.width,
      metrics.signatureSlotMaxHeight / input.signatureImage.height,
    )
    const drawWidth = input.signatureImage.width * scale
    const drawHeight = input.signatureImage.height * scale
    pdf.addImage(
      input.signatureImage.dataUrl,
      input.signatureImage.format ?? 'PNG',
      113,
      sigLineY - 0.5 - drawHeight,
      drawWidth,
      drawHeight,
    )
  } else {
    pdf.setFont('helvetica', 'normal')
    pdf.setTextColor(145)
    pdf.setFontSize(metrics.signatureFontSize)
    pdf.text('Signature image or handwritten signature', 113, signatureY + 8, {
      maxWidth: metrics.signatureSlotMaxWidth,
    })
  }

  pdf.setDrawColor(180)
  pdf.line(113, sigLineY, 191, sigLineY)
  pdf.setFont('helvetica', 'normal')
  pdf.setTextColor(70)
  pdf.setFontSize(metrics.signatureFontSize)
  const nameLineGap = Math.max(4.5, (measured.detailsBoxHeight - (sigLineY - detailsY)) * 0.42)
  pdf.text(input.signatureName || 'Authorized representative', 113, sigLineY + nameLineGap)
  pdf.text(`Date: ${input.dateLabel}`, 113, sigLineY + nameLineGap * 2)

  if (input.stampImage) {
    const scale = Math.min(
      metrics.stampSlotMaxWidth / input.stampImage.width,
      metrics.stampSlotMaxHeight / input.stampImage.height,
    )
    const drawWidth = input.stampImage.width * scale
    const drawHeight = input.stampImage.height * scale
    const stampX = metrics.stampSlotX + (metrics.stampSlotMaxWidth - drawWidth)
    const stampY = stampSlotTop + (metrics.stampSlotMaxHeight - drawHeight) / 2
    pdf.addImage(
      input.stampImage.dataUrl,
      input.stampImage.format ?? 'PNG',
      stampX,
      stampY,
      drawWidth,
      drawHeight,
    )
  } else {
    pdf.setDrawColor(205)
    pdf.rect(metrics.stampSlotX, stampSlotTop, metrics.stampSlotMaxWidth, metrics.stampSlotMaxHeight)
    pdf.setFontSize(metrics.signatureFontSize)
    pdf.setTextColor(110)
    pdf.text(
      'COMPANY STAMP',
      metrics.stampSlotX + metrics.stampSlotMaxWidth / 2,
      stampSlotTop + metrics.stampSlotMaxHeight / 2 + 1,
      { align: 'center' },
    )
  }

  // Notes & Terms
  y = detailsY + measured.detailsBoxHeight + metrics.detailsToNotesGap
  if (
    requiresMultiplePages &&
    y + metrics.notesHeadingGap + metrics.notesLineHeight * 2 > metrics.contentBottomY
  ) {
    y = startContinuationPage(pdf, metrics)
  }

  pdf.setFont('helvetica', 'bold')
  pdf.setTextColor(45)
  pdf.setFontSize(metrics.notesHeadingFontSize)
  pdf.text('NOTES & TERMS', metrics.marginX, y)
  y += metrics.notesHeadingGap

  pdf.setFont('helvetica', 'normal')
  pdf.setTextColor(90)
  pdf.setFontSize(metrics.notesFontSize)

  if (measured.noteLines.length > 0) {
    for (const line of measured.noteLines) {
      if (requiresMultiplePages && y + metrics.notesLineHeight > metrics.contentBottomY) {
        y = startContinuationPage(pdf, metrics)
        pdf.setFont('helvetica', 'bold')
        pdf.setTextColor(45)
        pdf.setFontSize(metrics.notesHeadingFontSize)
        pdf.text('NOTES & TERMS (CONTINUED)', metrics.marginX, y)
        y += metrics.notesHeadingGap
        pdf.setFont('helvetica', 'normal')
        pdf.setTextColor(90)
        pdf.setFontSize(metrics.notesFontSize)
      }
      pdf.text(line, metrics.marginX, y)
      y += metrics.notesLineHeight
    }
  }

  // Customer Acceptance (Quotations only, kept together)
  if (input.kind === 'Quotation') {
    y += metrics.notesToAcceptanceGap
    if (requiresMultiplePages && y + metrics.acceptanceHeight > metrics.contentBottomY) {
      y = startContinuationPage(pdf, metrics)
    }
    pdf.setFont('helvetica', 'bold')
    pdf.setTextColor(45)
    pdf.setFontSize(metrics.acceptanceFontSize)
    pdf.text('CUSTOMER ACCEPTANCE', metrics.marginX, y)
    pdf.setFont('helvetica', 'normal')
    pdf.text('I accept this quotation and the terms above.', metrics.marginX, y + metrics.acceptanceLineHeight)
    pdf.text(
      'Signature: ______________________________     Date: ______________',
      metrics.marginX,
      y + metrics.acceptanceLineHeight * 2 + 1.5,
    )
  }

  // Footer on every page
  drawFooterOnAllPages(pdf, input.company.businessName, metrics)

  return plan
}

// ---------------------------------------------------------------------------
// Dedicated Receipt PDF Layout & Renderer (Distinct Payment Acknowledgement)
// ---------------------------------------------------------------------------

type ReceiptLayoutConfig = {
  tier: PdfFitTier
  headerScale: number
  headerTopY: number
  logoHeight: number
  titleFontSize: number
  subtitleFontSize: number
  companyNameFontSize: number
  contactFontSize: number
  contactLineHeight: number
  headerBottomPad: number
  sectionGap: number
  bannerHeight: number
  bannerAmountFontSize: number
  cardHeadingFontSize: number
  cardFontSize: number
  cardLineHeight: number
  cardPadV: number
  minInfoCardHeight: number
  tableHeaderHeight: number
  tableFontSize: number
  tableLineHeight: number
  tableRowPadV: number
  minItemRowHeight: number
  summaryFontSize: number
  summaryRowHeight: number
  summaryHighlightHeight: number
  summaryFooterHeight: number
  notesFontSize: number
  notesLineHeight: number
  signOffBoxHeight: number
  signatureSlotMaxWidth: number
  signatureSlotMaxHeight: number
  stampSlotX: number
  stampSlotMaxWidth: number
  stampSlotMaxHeight: number
  footerLineY: number
  footerTextY: number
  contentBottomY: number
}

const RECEIPT_STANDARD_CONFIG: ReceiptLayoutConfig = {
  tier: 'standard',
  headerScale: 1,
  headerTopY: 10.5,
  logoHeight: 22,
  titleFontSize: 22,
  subtitleFontSize: 6.8,
  companyNameFontSize: 9.2,
  contactFontSize: 7.4,
  contactLineHeight: 3.4,
  headerBottomPad: 3.5,
  sectionGap: 6,
  bannerHeight: 31,
  bannerAmountFontSize: 16.5,
  cardHeadingFontSize: 7.6,
  cardFontSize: 7.8,
  cardLineHeight: 3.9,
  cardPadV: 4,
  minInfoCardHeight: 31,
  tableHeaderHeight: 8,
  tableFontSize: 7.8,
  tableLineHeight: 3.6,
  tableRowPadV: 3.6,
  minItemRowHeight: 9.2,
  summaryFontSize: 8.2,
  summaryRowHeight: 6.4,
  summaryHighlightHeight: 7.6,
  summaryFooterHeight: 8.2,
  notesFontSize: 7.4,
  notesLineHeight: 3.6,
  signOffBoxHeight: 36,
  signatureSlotMaxWidth: 52,
  signatureSlotMaxHeight: 16.5,
  stampSlotX: 138,
  stampSlotMaxWidth: 50,
  stampSlotMaxHeight: 22,
  footerLineY: PDF_FOOTER_LINE_Y,
  footerTextY: PDF_FOOTER_TEXT_Y,
  contentBottomY: PDF_SAFE_CONTENT_BOTTOM_Y,
}

const RECEIPT_COMPACT_SPACING_CONFIG: ReceiptLayoutConfig = {
  ...RECEIPT_STANDARD_CONFIG,
  tier: 'compact-spacing',
  headerTopY: 9,
  logoHeight: 20,
  headerBottomPad: 2.5,
  sectionGap: 4.2,
  bannerHeight: 27.5,
  bannerAmountFontSize: 15.5,
  cardLineHeight: 3.5,
  cardPadV: 3,
  minInfoCardHeight: 26,
  tableHeaderHeight: 7.2,
  tableLineHeight: 3.3,
  tableRowPadV: 2.5,
  minItemRowHeight: 7.6,
  summaryRowHeight: 5.5,
  summaryHighlightHeight: 6.6,
  summaryFooterHeight: 7.2,
  notesLineHeight: 3.3,
  signOffBoxHeight: 32,
  signatureSlotMaxHeight: 14.5,
  stampSlotMaxHeight: 19,
}

const RECEIPT_COMPACT_TYPOGRAPHY_CONFIG: ReceiptLayoutConfig = {
  ...RECEIPT_COMPACT_SPACING_CONFIG,
  tier: 'compact-typography',
  titleFontSize: 20,
  companyNameFontSize: 8.6,
  contactFontSize: 7,
  contactLineHeight: 3.1,
  sectionGap: 3.6,
  bannerHeight: 25.5,
  bannerAmountFontSize: 14.5,
  cardHeadingFontSize: 7.2,
  cardFontSize: 7.3,
  cardLineHeight: 3.2,
  minInfoCardHeight: 24,
  tableHeaderHeight: 6.8,
  tableFontSize: 7.3,
  tableLineHeight: 3.05,
  tableRowPadV: 2.1,
  minItemRowHeight: 6.9,
  summaryFontSize: 7.6,
  summaryRowHeight: 5,
  summaryHighlightHeight: 6.1,
  summaryFooterHeight: 6.8,
  notesFontSize: 7,
  notesLineHeight: 3.1,
  signOffBoxHeight: 30,
  signatureSlotMaxHeight: 13.5,
  stampSlotMaxHeight: 17.5,
}

function buildReceiptScaledConfig(scale: number): ReceiptLayoutConfig {
  const tightened = scale <= 0.8
  return {
    ...RECEIPT_COMPACT_TYPOGRAPHY_CONFIG,
    tier: 'scaled-fit',
    headerScale: scale,
    headerTopY: 8.5,
    logoHeight: Number((20 * scale).toFixed(2)),
    titleFontSize: tightened ? 18 : 19,
    sectionGap: tightened ? 3 : 3.4,
    bannerHeight: tightened ? 23.5 : 24.5,
    bannerAmountFontSize: tightened ? 13.5 : 14,
    cardFontSize: tightened ? 7 : 7.2,
    cardLineHeight: tightened ? 3 : 3.1,
    minInfoCardHeight: 22,
    tableHeaderHeight: 6.5,
    tableFontSize: tightened ? 7 : 7.2,
    tableLineHeight: tightened ? 2.9 : 3,
    tableRowPadV: tightened ? 1.7 : 2,
    minItemRowHeight: tightened ? 6.2 : 6.6,
    summaryFontSize: 7.3,
    summaryRowHeight: 4.7,
    summaryHighlightHeight: 5.7,
    summaryFooterHeight: 6.4,
    notesFontSize: 6.8,
    notesLineHeight: 2.95,
    signOffBoxHeight: tightened ? 28 : 29,
    signatureSlotMaxHeight: 12.5,
    stampSlotMaxHeight: 16.5,
    footerLineY: 283,
    footerTextY: 289,
    contentBottomY: 279,
  }
}

function resolveReceiptDetails(input: PdfRenderInput): PdfReceiptDetails {
  if (input.receiptDetails) return input.receiptDetails

  const relatedInvoiceNumber = input.relatedInvoiceLabel || '—'
  const hasRelatedInvoice = Boolean(relatedInvoiceNumber && relatedInvoiceNumber !== '—')
  const amountReceived = input.amountPaid > 0 ? input.amountPaid : input.totals.grandTotal
  const balanceDue = Math.max(0, input.balanceDue)
  const isFullySettled = amountReceived > 0 && balanceDue === 0
  const isPartialPayment = amountReceived > 0 && balanceDue > 0
  const badgeState = isFullySettled ? 'paid' : isPartialPayment ? 'partial' : 'pending'

  return {
    badgeState,
    badgeLabel: isFullySettled
      ? 'PAID IN FULL'
      : isPartialPayment
        ? 'PAYMENT RECEIVED'
        : 'PENDING PAYMENT',
    statusSubtext: isFullySettled
      ? 'Invoice settled · Balance N$0.00'
      : isPartialPayment
        ? 'Partial payment acknowledged'
        : 'Awaiting payment confirmation',
    paymentStatusLabel: isFullySettled
      ? 'Paid in Full'
      : isPartialPayment
        ? 'Partial Payment'
        : 'Awaiting Payment',
    paymentDescription:
      input.notes.trim() ||
      (hasRelatedInvoice ? `Payment for ${relatedInvoiceNumber}` : 'Payment received'),
    paymentMethod: 'Not specified',
    paymentReference: '',
    relatedInvoiceNumber,
    hasRelatedInvoice,
    amountReceived,
    originalInvoiceAmount: hasRelatedInvoice ? amountReceived + balanceDue : null,
    previousPaymentsAmount: 0,
    totalPaidToDate: hasRelatedInvoice ? amountReceived : amountReceived > 0 ? amountReceived : null,
    outstandingBalance: hasRelatedInvoice ? balanceDue : amountReceived > 0 ? 0 : null,
    isFullySettled,
    isPartialPayment,
    itemsFromRelatedInvoice: false,
  }
}

type ReceiptSummaryRow = {
  label: string
  value: string
  kind: 'standard' | 'highlight' | 'settled' | 'balance'
}

function buildReceiptSummaryRows(
  details: PdfReceiptDetails,
  formatMoney: (value: number) => string,
): ReceiptSummaryRow[] {
  const rows: ReceiptSummaryRow[] = []

  if (details.originalInvoiceAmount !== null) {
    rows.push({
      label: 'Original Invoice Amount',
      value: formatMoney(details.originalInvoiceAmount),
      kind: 'standard',
    })
  }
  if (details.previousPaymentsAmount > 0) {
    rows.push({
      label: 'Previous Payments',
      value: formatMoney(details.previousPaymentsAmount),
      kind: 'standard',
    })
  }

  rows.push({
    label: 'Current Payment Received',
    value: formatMoney(details.amountReceived),
    kind: 'highlight',
  })

  if (details.totalPaidToDate !== null && details.originalInvoiceAmount !== null) {
    rows.push({
      label: 'Total Paid to Date',
      value: formatMoney(details.totalPaidToDate),
      kind: 'standard',
    })
  }

  if (details.outstandingBalance !== null) {
    if (details.outstandingBalance === 0) {
      rows.push({
        label: 'Outstanding Balance',
        value: `${formatMoney(0)} (Settled)`,
        kind: 'settled',
      })
    } else {
      rows.push({
        label: 'Remaining Balance',
        value: formatMoney(details.outstandingBalance),
        kind: 'balance',
      })
    }
  }

  return rows
}

type ReceiptDetailRow = { label: string; valueLines: string[] }

type ReceiptMeasured = {
  details: PdfReceiptDetails
  contactLines: string[]
  billToLines: string[]
  paymentDetailRows: ReceiptDetailRow[]
  itemWrappedDescriptions: string[][]
  itemRowHeights: number[]
  summaryRows: ReceiptSummaryRow[]
  noteLines: string[]
  headerHeight: number
  headerBottomY: number
  infoBandHeight: number
  itemsTableHeight: number
  summaryBoxHeight: number
  notesHeight: number
  summaryNotesBandHeight: number
  totalSinglePageHeight: number
}

function buildReceiptMetricsAdapter(cfg: ReceiptLayoutConfig): PdfLayoutMetrics {
  return {
    ...BASE_STANDARD_METRICS,
    tier: cfg.tier,
    headerScale: cfg.headerScale,
    headerTopY: cfg.headerTopY,
    logoHeight: cfg.logoHeight,
    contactFontSize: cfg.contactFontSize,
    contactLineHeight: cfg.contactLineHeight,
    partyFontSize: cfg.cardFontSize,
    partyHeadingFontSize: cfg.cardHeadingFontSize,
    partyLineHeight: cfg.cardLineHeight,
    minPartyBoxHeight: cfg.minInfoCardHeight,
    tableHeaderHeight: cfg.tableHeaderHeight,
    tableFontSize: cfg.tableFontSize,
    tableLineHeight: cfg.tableLineHeight,
    minItemRowHeight: cfg.minItemRowHeight,
    minDetailsBoxHeight: cfg.signOffBoxHeight,
    signatureSlotMaxWidth: cfg.signatureSlotMaxWidth,
    signatureSlotMaxHeight: cfg.signatureSlotMaxHeight,
    stampSlotX: cfg.stampSlotX,
    stampSlotMaxWidth: cfg.stampSlotMaxWidth,
    stampSlotMaxHeight: cfg.stampSlotMaxHeight,
    notesFontSize: cfg.notesFontSize,
    notesLineHeight: cfg.notesLineHeight,
    footerLineY: cfg.footerLineY,
    footerTextY: cfg.footerTextY,
    contentBottomY: cfg.contentBottomY,
  }
}

function measureReceiptWithConfig(
  pdf: jsPDF,
  input: PdfRenderInput,
  cfg: ReceiptLayoutConfig,
): ReceiptMeasured {
  const details = resolveReceiptDetails(input)
  const contactString = buildCompanyContactString(input.company)
  const contactLines = contactString
    ? splitLines(pdf, contactString, 114, cfg.contactFontSize)
    : []

  const leftHeaderH =
    cfg.logoHeight + 4.5 + contactLines.length * cfg.contactLineHeight + cfg.headerBottomPad
  const rightHeaderH = 18 + cfg.headerBottomPad
  const headerHeight = Math.max(leftHeaderH, rightHeaderH)
  const headerBottomY = cfg.headerTopY + headerHeight

  const rawBillTo = input.billToLines.length ? input.billToLines : ['Customer / Company']
  const billToLines = splitLines(pdf, rawBillTo, 77, cfg.cardFontSize)
  const billToHeight = 9.5 + billToLines.length * cfg.cardLineHeight + cfg.cardPadV

  const rawDetailPairs: Array<[string, string]> = [
    ['Description', details.paymentDescription],
    ['Method', details.paymentMethod],
  ]
  if (details.paymentReference) {
    rawDetailPairs.push(['Reference', details.paymentReference])
  }
  rawDetailPairs.push(['Invoice No', details.relatedInvoiceNumber])
  rawDetailPairs.push(['Status', details.paymentStatusLabel])

  const paymentDetailRows: ReceiptDetailRow[] = rawDetailPairs.map(([label, val]) => ({
    label,
    valueLines: splitLines(pdf, val || '—', 52, cfg.cardFontSize, 'bold'),
  }))
  const detailLinesTotal = paymentDetailRows.reduce(
    (sum, r) => sum + Math.max(1, r.valueLines.length),
    0,
  )
  const paymentDetailsHeight =
    9.5 +
    detailLinesTotal * cfg.cardLineHeight +
    Math.max(0, paymentDetailRows.length - 1) * 1.1 +
    cfg.cardPadV

  const infoBandHeight = Math.max(cfg.minInfoCardHeight, billToHeight, paymentDetailsHeight)

  const activeItems = input.items.filter(item => item.description.trim())
  const itemWrappedDescriptions = activeItems.map(item =>
    splitLines(pdf, item.description.trim(), 86, cfg.tableFontSize),
  )
  const itemRowHeights = itemWrappedDescriptions.map(lines =>
    Math.max(cfg.minItemRowHeight, lines.length * cfg.tableLineHeight + cfg.tableRowPadV),
  )
  const itemsCaptionHeight = 5.5
  const itemsTableHeight =
    itemsCaptionHeight +
    cfg.tableHeaderHeight +
    itemRowHeights.reduce((sum, h) => sum + h, 0)

  const summaryRows = buildReceiptSummaryRows(details, input.formatMoney)
  const summaryHeaderHeight = 7
  const summaryRowsHeight = summaryRows.reduce((sum, row) => {
    if (row.kind === 'highlight') return sum + cfg.summaryHighlightHeight
    if (row.kind === 'settled' || row.kind === 'balance') return sum + cfg.summaryFooterHeight
    return sum + cfg.summaryRowHeight
  }, 0)
  const summaryBoxHeight = summaryHeaderHeight + summaryRowsHeight + 2

  const notesSource = (
    input.notes ||
    (details.badgeState !== 'pending'
      ? 'Thank you for your payment. This receipt confirms funds received by Independence View Loft Tours and Shuttle.'
      : '')
  ).trim()
  const noteLines = notesSource
    ? splitLines(pdf, notesSource, 82, cfg.notesFontSize)
    : []
  const notesHeight = 8.5 + Math.max(1, noteLines.length) * cfg.notesLineHeight + 3
  const summaryNotesBandHeight = Math.max(summaryBoxHeight, notesHeight)

  const totalSinglePageHeight =
    headerBottomY +
    cfg.sectionGap +
    cfg.bannerHeight +
    cfg.sectionGap +
    infoBandHeight +
    cfg.sectionGap +
    itemsTableHeight +
    cfg.sectionGap +
    summaryNotesBandHeight +
    cfg.sectionGap +
    cfg.signOffBoxHeight

  return {
    details,
    contactLines,
    billToLines,
    paymentDetailRows,
    itemWrappedDescriptions,
    itemRowHeights,
    summaryRows,
    noteLines,
    headerHeight,
    headerBottomY,
    infoBandHeight,
    itemsTableHeight,
    summaryBoxHeight,
    notesHeight,
    summaryNotesBandHeight,
    totalSinglePageHeight,
  }
}

function toPdfLayoutPlanFromReceipt(
  cfg: ReceiptLayoutConfig,
  rm: ReceiptMeasured,
  requiresMultiplePages: boolean,
): PdfLayoutPlan {
  return {
    tier: cfg.tier,
    requiresMultiplePages,
    metrics: buildReceiptMetricsAdapter(cfg),
    measured: {
      contactLines: rm.contactLines,
      billToLines: rm.billToLines,
      itemWrappedDescriptions: rm.itemWrappedDescriptions,
      bankLines: [],
      noteLines: rm.noteLines,
      headerHeight: rm.headerHeight,
      headerBottomY: rm.headerBottomY,
      partyBoxHeight: rm.infoBandHeight,
      itemRowHeights: rm.itemRowHeights,
      itemsTotalHeight: rm.itemsTableHeight,
      totalsHeight: rm.summaryBoxHeight,
      detailsBoxHeight: cfg.signOffBoxHeight,
      notesBlockHeight: rm.notesHeight,
      acceptanceBlockHeight: 0,
      totalSinglePageHeight: rm.totalSinglePageHeight,
    },
  }
}

function selectReceiptPlan(
  pdf: jsPDF,
  input: PdfRenderInput,
): { cfg: ReceiptLayoutConfig; rm: ReceiptMeasured; requiresMultiplePages: boolean } {
  const candidates: ReceiptLayoutConfig[] = [
    RECEIPT_STANDARD_CONFIG,
    RECEIPT_COMPACT_SPACING_CONFIG,
    RECEIPT_COMPACT_TYPOGRAPHY_CONFIG,
    ...SCALED_STEPS.map(buildReceiptScaledConfig),
  ]

  for (const cfg of candidates) {
    const rm = measureReceiptWithConfig(pdf, input, cfg)
    if (rm.totalSinglePageHeight <= cfg.contentBottomY) {
      return { cfg, rm, requiresMultiplePages: false }
    }
  }

  const multiCfg: ReceiptLayoutConfig = {
    ...RECEIPT_COMPACT_SPACING_CONFIG,
    tier: 'multi-page',
  }
  const rm = measureReceiptWithConfig(pdf, input, multiCfg)
  return { cfg: multiCfg, rm, requiresMultiplePages: true }
}

function planReceiptA4PdfLayout(pdf: jsPDF, input: PdfRenderInput): PdfLayoutPlan {
  const { cfg, rm, requiresMultiplePages } = selectReceiptPlan(pdf, input)
  return toPdfLayoutPlanFromReceipt(cfg, rm, requiresMultiplePages)
}

function drawReceiptTableHeader(pdf: jsPDF, y: number, cfg: ReceiptLayoutConfig) {
  pdf.setFillColor('#F1F5F9')
  pdf.rect(PDF_MARGIN_X, y, PDF_CONTENT_WIDTH, cfg.tableHeaderHeight, 'F')
  pdf.setDrawColor('#102A4C')
  pdf.setLineWidth(0.45)
  pdf.line(PDF_MARGIN_X, y + cfg.tableHeaderHeight, 195, y + cfg.tableHeaderHeight)

  pdf.setTextColor('#102A4C')
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(cfg.tableFontSize - 0.3)
  const textY = y + cfg.tableHeaderHeight * 0.68
  pdf.text('#', 18.5, textY)
  pdf.text('SERVICE / ITEM DESCRIPTION', 28, textY)
  pdf.text('QTY', 124, textY, { align: 'center' })
  pdf.text('UNIT PRICE', 159, textY, { align: 'right' })
  pdf.text('AMOUNT', 192, textY, { align: 'right' })
}

function drawReceiptFooterOnAllPages(
  pdf: jsPDF,
  businessName: string,
  cfg: ReceiptLayoutConfig,
) {
  const totalPages = pdf.getNumberOfPages()
  for (let page = 1; page <= totalPages; page++) {
    pdf.setPage(page)
    pdf.setDrawColor('#D49A19')
    pdf.setLineWidth(0.4)
    pdf.line(PDF_MARGIN_X, cfg.footerLineY, 195, cfg.footerLineY)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7.8)
    pdf.setTextColor(95)
    const baseLabel = `${businessName}  ·  Official Payment Receipt`
    const footerLabel =
      totalPages > 1 ? `${baseLabel}  ·  Page ${page} of ${totalPages}` : baseLabel
    pdf.text(footerLabel, 105, cfg.footerTextY, { align: 'center' })
  }
}

function renderReceiptPdf(pdf: jsPDF, input: PdfRenderInput): PdfLayoutPlan {
  const { cfg, rm, requiresMultiplePages } = selectReceiptPlan(pdf, input)
  const { details } = rm
  const navy = '#102A4C'
  const gold = '#D49A19'

  // Top executive navy accent bar + hairline gold underline
  pdf.setFillColor(navy)
  pdf.rect(0, 0, A4_WIDTH_MM, 4.5, 'F')
  pdf.setFillColor(gold)
  pdf.rect(0, 4.5, A4_WIDTH_MM, 0.8, 'F')

  // A. Compact Horizontal Header
  if (input.logo) {
    const logoWidth =
      input.logo.width && input.logo.height
        ? Math.min(82, cfg.logoHeight * (input.logo.width / input.logo.height))
        : 52
    pdf.addImage(
      input.logo.dataUrl,
      input.logo.format ?? 'JPEG',
      PDF_MARGIN_X,
      cfg.headerTopY,
      logoWidth,
      cfg.logoHeight,
    )
  }

  // Company name & compact contact strip on left under logo
  const companyNameY = cfg.headerTopY + cfg.logoHeight + 3.2
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(cfg.companyNameFontSize)
  pdf.setTextColor(navy)
  pdf.text(input.company.businessName, PDF_MARGIN_X, companyNameY)

  if (rm.contactLines.length > 0) {
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(cfg.contactFontSize)
    pdf.setTextColor(82, 96, 113)
    rm.contactLines.forEach((line, idx) => {
      pdf.text(line, PDF_MARGIN_X, companyNameY + 3.6 + idx * cfg.contactLineHeight)
    })
  }

  // Right-aligned RECEIPT heading & subtitle
  const titleY = cfg.headerTopY + 9.5
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(cfg.titleFontSize)
  pdf.setTextColor(navy)
  pdf.text('RECEIPT', 195, titleY, { align: 'right' })

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(cfg.subtitleFontSize)
  pdf.setTextColor(168, 118, 16)
  pdf.text('OFFICIAL PAYMENT ACKNOWLEDGEMENT', 195, titleY + 5, { align: 'right' })

  pdf.setDrawColor(gold)
  pdf.setLineWidth(0.55)
  pdf.line(160, titleY + 7.4, 195, titleY + 7.4)

  // Thin mustard-gold header divider
  pdf.setDrawColor(gold)
  pdf.setLineWidth(0.5)
  pdf.line(PDF_MARGIN_X, rm.headerBottomY, 195, rm.headerBottomY)

  // B. Distinctive Payment Confirmation Card
  let y = rm.headerBottomY + cfg.sectionGap
  pdf.setFillColor(248, 250, 252)
  pdf.setDrawColor(215, 223, 232)
  pdf.setLineWidth(0.3)
  pdf.roundedRect(PDF_MARGIN_X, y, PDF_CONTENT_WIDTH, cfg.bannerHeight, 2, 2, 'FD')

  // Left mustard-gold accent strip
  pdf.setFillColor(gold)
  pdf.rect(PDF_MARGIN_X, y + 0.5, 2.4, cfg.bannerHeight - 1, 'F')

  // Status badge pill
  const badgeX = 21.5
  const badgeY = y + 4
  const badgeH = 6.2
  const badgeText =
    details.badgeState === 'paid'
      ? 'PAID IN FULL'
      : details.badgeState === 'partial'
        ? 'PAYMENT RECEIVED · PARTIAL'
        : 'PENDING PAYMENT'
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(7.2)
  const badgeW = Math.max(30, pdf.getTextWidth(badgeText) + 10.5)

  if (details.badgeState === 'pending') {
    pdf.setFillColor(232, 238, 245)
    pdf.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.4, 1.4, 'F')
    pdf.setTextColor(navy)
    pdf.text(badgeText, badgeX + 4, badgeY + 4.2)
  } else {
    pdf.setFillColor(navy)
    pdf.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.4, 1.4, 'F')
    pdf.setFillColor(gold)
    pdf.circle(badgeX + 3.6, badgeY + badgeH / 2, 1.15, 'F')
    pdf.setTextColor(255)
    pdf.text(badgeText, badgeX + 6.8, badgeY + 4.2)
  }

  // Receipt key metadata row inside confirmation card
  const metaLabelY = y + cfg.bannerHeight * 0.52
  const metaValueY = metaLabelY + 4.3
  const metaCols = [
    { x: 21.5, label: 'RECEIPT NO.', value: input.number || 'Assigned on save' },
    { x: 58, label: 'RECEIPT DATE', value: input.dateLabel },
    { x: 91, label: 'RELATED INVOICE', value: details.relatedInvoiceNumber },
  ]
  for (const col of metaCols) {
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(6.4)
    pdf.setTextColor(100, 116, 139)
    pdf.text(col.label, col.x, metaLabelY)

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(8.2)
    pdf.setTextColor(navy)
    pdf.text(col.value, col.x, metaValueY)
  }

  // Subtle status note at bottom of left zone
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(6.9)
  pdf.setTextColor(82, 96, 113)
  pdf.text(details.statusSubtext, 21.5, y + cfg.bannerHeight - 3.3)

  // Right Hero Panel — Amount Received (Solid Navy with Gold Label)
  const heroX = 127
  const heroW = 65.5
  const heroPad = 2.4
  const heroH = cfg.bannerHeight - heroPad * 2
  const heroY = y + heroPad
  pdf.setFillColor(navy)
  pdf.roundedRect(heroX, heroY, heroW, heroH, 1.8, 1.8, 'F')

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(6.6)
  pdf.setTextColor(232, 185, 72)
  pdf.text('AMOUNT RECEIVED', heroX + heroW / 2, heroY + 5.2, { align: 'center' })

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(cfg.bannerAmountFontSize)
  pdf.setTextColor(255)
  pdf.text(input.formatMoney(details.amountReceived), heroX + heroW / 2, heroY + heroH * 0.58, {
    align: 'center',
  })

  pdf.setDrawColor(gold)
  pdf.setLineWidth(0.3)
  pdf.line(heroX + 8, heroY + heroH - 6.6, heroX + heroW - 8, heroY + heroH - 6.6)

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(6.8)
  pdf.setTextColor(226, 232, 240)
  const heroSub =
    details.outstandingBalance === 0 && details.badgeState !== 'pending'
      ? `Settled · Balance ${input.formatMoney(0)}`
      : details.outstandingBalance !== null && details.outstandingBalance > 0
        ? `Remaining Balance: ${input.formatMoney(details.outstandingBalance)}`
        : details.paymentStatusLabel
  pdf.text(heroSub, heroX + heroW / 2, heroY + heroH - 2.6, { align: 'center' })

  // C. Two-Column Information Band: RECEIVED FROM + PAYMENT DETAILS
  y += cfg.bannerHeight + cfg.sectionGap
  const cardW = 87.5
  pdf.setFillColor(255, 255, 255)
  pdf.setDrawColor(218, 226, 235)
  pdf.setLineWidth(0.25)
  pdf.roundedRect(PDF_MARGIN_X, y, cardW, rm.infoBandHeight, 2, 2, 'FD')
  pdf.roundedRect(107.5, y, cardW, rm.infoBandHeight, 2, 2, 'FD')

  // Left card: RECEIVED FROM (all stored customer fields preserved)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(cfg.cardHeadingFontSize)
  pdf.setTextColor(navy)
  pdf.text('RECEIVED FROM', 19.5, y + 5.6)
  pdf.setDrawColor(gold)
  pdf.setLineWidth(0.45)
  pdf.line(19.5, y + 7, 39, y + 7)

  rm.billToLines.forEach((line, index) => {
    pdf.setFont('helvetica', index === 0 ? 'bold' : 'normal')
    pdf.setFontSize(index === 0 ? cfg.cardFontSize + 0.5 : cfg.cardFontSize)
    pdf.setTextColor(index === 0 ? 16 : 51, index === 0 ? 42 : 65, index === 0 ? 76 : 85)
    pdf.text(line, 19.5, y + 11.2 + index * cfg.cardLineHeight)
  })

  // Right card: PAYMENT DETAILS
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(cfg.cardHeadingFontSize)
  pdf.setTextColor(navy)
  pdf.text('PAYMENT DETAILS', 112, y + 5.6)
  pdf.setDrawColor(gold)
  pdf.setLineWidth(0.45)
  pdf.line(112, y + 7, 134, y + 7)

  let detailCursorY = y + 11.2
  for (const row of rm.paymentDetailRows) {
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(cfg.cardFontSize - 0.2)
    pdf.setTextColor(100, 116, 139)
    pdf.text(`${row.label}:`, 112, detailCursorY)

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(cfg.cardFontSize - 0.1)
    pdf.setTextColor(navy)
    row.valueLines.forEach((vLine, lIdx) => {
      pdf.text(vLine, 138, detailCursorY + lIdx * cfg.cardLineHeight)
    })
    detailCursorY += Math.max(1, row.valueLines.length) * cfg.cardLineHeight + 1.1
  }

  // D. Inherited Invoice Services / Items Schedule
  y += rm.infoBandHeight + cfg.sectionGap
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(cfg.cardHeadingFontSize)
  pdf.setTextColor(navy)
  pdf.text(
    details.itemsFromRelatedInvoice ? 'INVOICE ITEMS COVERED' : 'PAYMENT ITEMIZATION',
    PDF_MARGIN_X,
    y + 3.4,
  )
  if (details.itemsFromRelatedInvoice && details.hasRelatedInvoice) {
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(cfg.cardFontSize - 0.6)
    pdf.setTextColor(100, 116, 139)
    pdf.text(`Services billed under ${details.relatedInvoiceNumber}`, 195, y + 3.4, {
      align: 'right',
    })
  }
  y += 5.5

  drawReceiptTableHeader(pdf, y, cfg)
  y += cfg.tableHeaderHeight

  const activeItems = input.items.filter(item => item.description.trim())
  const metricsAdapter = buildReceiptMetricsAdapter(cfg)
  activeItems.forEach((item, index) => {
    const rowHeight = rm.itemRowHeights[index]
    const descLines = rm.itemWrappedDescriptions[index]

    if (requiresMultiplePages && y + rowHeight > cfg.contentBottomY - 6) {
      y = startContinuationPage(pdf, metricsAdapter)
      drawReceiptTableHeader(pdf, y, cfg)
      y += cfg.tableHeaderHeight
    }

    pdf.setTextColor(40, 50, 64)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(cfg.tableFontSize)
    const firstLineY = y + cfg.tableRowPadV * 0.55 + cfg.tableLineHeight * 0.7
    pdf.text(String(index + 1), 18.5, firstLineY)
    descLines.forEach((descLine, lineIndex) => {
      pdf.text(descLine, 28, firstLineY + lineIndex * cfg.tableLineHeight)
    })
    pdf.text(String(item.quantity), 124, firstLineY, { align: 'center' })
    pdf.text(input.formatMoney(item.unitPrice), 159, firstLineY, { align: 'right' })
    pdf.text(input.formatMoney(item.displayAmount), 192, firstLineY, { align: 'right' })

    pdf.setDrawColor(229, 234, 240)
    pdf.setLineWidth(0.2)
    pdf.line(PDF_MARGIN_X, y + rowHeight, 195, y + rowHeight)
    y += rowHeight
  })

  // E. Bottom Split Band: Acknowledgement Notes (left) + Payment Summary (right)
  y += cfg.sectionGap
  if (requiresMultiplePages && y + rm.summaryNotesBandHeight > cfg.contentBottomY) {
    y = startContinuationPage(pdf, metricsAdapter)
  }

  // Left: Acknowledgement & Notes
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(cfg.cardHeadingFontSize)
  pdf.setTextColor(navy)
  pdf.text('ACKNOWLEDGEMENT & NOTES', PDF_MARGIN_X, y + 4.5)
  pdf.setDrawColor(gold)
  pdf.setLineWidth(0.45)
  pdf.line(PDF_MARGIN_X, y + 5.9, 39, y + 5.9)

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(cfg.notesFontSize)
  pdf.setTextColor(71, 85, 105)
  rm.noteLines.forEach((line, idx) => {
    pdf.text(line, PDF_MARGIN_X, y + 10.2 + idx * cfg.notesLineHeight)
  })

  // Right: Structured Payment Summary Card
  const sumX = 105
  const sumW = 90
  pdf.setFillColor(255, 255, 255)
  pdf.setDrawColor(215, 223, 232)
  pdf.setLineWidth(0.28)
  pdf.roundedRect(sumX, y, sumW, rm.summaryBoxHeight, 2, 2, 'FD')

  pdf.setFillColor(248, 250, 252)
  pdf.rect(sumX + 0.2, y + 0.2, sumW - 0.4, 6.8, 'F')
  pdf.setDrawColor(224, 230, 237)
  pdf.setLineWidth(0.2)
  pdf.line(sumX, y + 7, sumX + sumW, y + 7)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(cfg.cardHeadingFontSize - 0.1)
  pdf.setTextColor(navy)
  pdf.text('PAYMENT SUMMARY', sumX + 4.5, y + 4.7)

  let sumCursorY = y + 7
  for (const row of rm.summaryRows) {
    if (row.kind === 'highlight') {
      const h = cfg.summaryHighlightHeight
      pdf.setFillColor(251, 244, 228)
      pdf.rect(sumX + 0.2, sumCursorY, sumW - 0.4, h, 'F')
      pdf.setFillColor(gold)
      pdf.rect(sumX + 0.2, sumCursorY, 1.8, h, 'F')
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(cfg.summaryFontSize + 0.3)
      pdf.setTextColor(navy)
      const ty = sumCursorY + h * 0.66
      pdf.text(row.label, sumX + 4.8, ty)
      pdf.text(row.value, sumX + sumW - 4.2, ty, { align: 'right' })
      sumCursorY += h
    } else if (row.kind === 'settled') {
      const h = cfg.summaryFooterHeight
      pdf.setFillColor(238, 244, 250)
      pdf.rect(sumX + 0.2, sumCursorY, sumW - 0.4, h, 'F')
      pdf.setDrawColor(navy)
      pdf.setLineWidth(0.35)
      pdf.line(sumX, sumCursorY, sumX + sumW, sumCursorY)
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(cfg.summaryFontSize + 0.2)
      pdf.setTextColor(navy)
      const ty = sumCursorY + h * 0.66
      pdf.text(row.label, sumX + 4.5, ty)
      pdf.text(row.value, sumX + sumW - 4.2, ty, { align: 'right' })
      sumCursorY += h
    } else if (row.kind === 'balance') {
      const h = cfg.summaryFooterHeight
      pdf.setFillColor(navy)
      pdf.rect(sumX + 0.2, sumCursorY, sumW - 0.4, h, 'F')
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(cfg.summaryFontSize + 0.2)
      pdf.setTextColor(255)
      const ty = sumCursorY + h * 0.66
      pdf.text(row.label, sumX + 4.5, ty)
      pdf.text(row.value, sumX + sumW - 4.2, ty, { align: 'right' })
      sumCursorY += h
    } else {
      const h = cfg.summaryRowHeight
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(cfg.summaryFontSize)
      pdf.setTextColor(71, 85, 105)
      const ty = sumCursorY + h * 0.68
      pdf.text(row.label, sumX + 4.5, ty)
      pdf.setFont('helvetica', 'bold')
      pdf.setTextColor(30, 41, 59)
      pdf.text(row.value, sumX + sumW - 4.2, ty, { align: 'right' })
      pdf.setDrawColor(238, 242, 247)
      pdf.setLineWidth(0.2)
      pdf.line(sumX + 3, sumCursorY + h, sumX + sumW - 3, sumCursorY + h)
      sumCursorY += h
    }
  }

  // F. Authorized Sign-Off — Signature & Company Stamp (Wide separation, zero overlap)
  y += rm.summaryNotesBandHeight + cfg.sectionGap
  if (requiresMultiplePages && y + cfg.signOffBoxHeight > cfg.contentBottomY) {
    y = startContinuationPage(pdf, metricsAdapter)
  }

  pdf.setFillColor(255, 255, 255)
  pdf.setDrawColor(215, 223, 232)
  pdf.setLineWidth(0.25)
  pdf.roundedRect(PDF_MARGIN_X, y, PDF_CONTENT_WIDTH, cfg.signOffBoxHeight, 2, 2, 'FD')

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(cfg.cardHeadingFontSize)
  pdf.setTextColor(navy)
  pdf.text('SIGNATURE & COMPANY STAMP', 20, y + 5.6)

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(6.7)
  pdf.setTextColor(100, 116, 139)
  pdf.text('AUTHORIZED PAYMENT SIGN-OFF', 190, y + 5.6, { align: 'right' })

  const sigSlotTop = y + 8
  const sigLineY = sigSlotTop + cfg.signatureSlotMaxHeight + 0.6

  if (input.signatureImage) {
    const scale = Math.min(
      cfg.signatureSlotMaxWidth / input.signatureImage.width,
      cfg.signatureSlotMaxHeight / input.signatureImage.height,
    )
    const drawW = input.signatureImage.width * scale
    const drawH = input.signatureImage.height * scale
    pdf.addImage(
      input.signatureImage.dataUrl,
      input.signatureImage.format ?? 'PNG',
      20,
      sigLineY - 0.5 - drawH,
      drawW,
      drawH,
    )
  } else {
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7.2)
    pdf.setTextColor(145)
    pdf.text('Authorized signature', 20, sigSlotTop + 9)
  }

  pdf.setDrawColor(180, 190, 202)
  pdf.setLineWidth(0.25)
  pdf.line(20, sigLineY, 102, sigLineY)

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(7.4)
  pdf.setTextColor(navy)
  pdf.text(input.signatureName || 'Authorized representative', 20, sigLineY + 4.3)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(7)
  pdf.setTextColor(100, 116, 139)
  pdf.text(`Date: ${input.dateLabel}`, 20, sigLineY + 8.1)

  const stampSlotTop = y + 8
  if (input.stampImage) {
    const scale = Math.min(
      cfg.stampSlotMaxWidth / input.stampImage.width,
      cfg.stampSlotMaxHeight / input.stampImage.height,
    )
    const drawW = input.stampImage.width * scale
    const drawH = input.stampImage.height * scale
    const stampX = cfg.stampSlotX + (cfg.stampSlotMaxWidth - drawW)
    const stampY = stampSlotTop + (cfg.stampSlotMaxHeight - drawH) / 2
    pdf.addImage(
      input.stampImage.dataUrl,
      input.stampImage.format ?? 'PNG',
      stampX,
      stampY,
      drawW,
      drawH,
    )
  } else {
    pdf.setDrawColor(205)
    pdf.rect(cfg.stampSlotX, stampSlotTop, cfg.stampSlotMaxWidth, cfg.stampSlotMaxHeight)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7)
    pdf.setTextColor(120)
    pdf.text(
      'COMPANY STAMP',
      cfg.stampSlotX + cfg.stampSlotMaxWidth / 2,
      stampSlotTop + cfg.stampSlotMaxHeight / 2 + 1,
      { align: 'center' },
    )
  }

  // G. Minimal Executive Footer on all pages
  drawReceiptFooterOnAllPages(pdf, input.company.businessName, cfg)

  return toPdfLayoutPlanFromReceipt(cfg, rm, requiresMultiplePages)
}
