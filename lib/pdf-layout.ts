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
