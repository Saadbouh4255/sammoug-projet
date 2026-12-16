import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import type { AnnualFinancialSummary } from "@/lib/annualReport";

/**
 * Comprehensive annual financial report (separate from the monthly
 * contributors export, which is unchanged). Arabic is passed in logical
 * order and rendered by jsPDF's built-in shaping/bidi engine — see
 * contributorsPdf.ts for why external pre-shaping must not be applied.
 * Latin strings (app name, MRU amounts) use jsPDF's built-in helvetica
 * because the bundled NotoSansArabic font has no Latin glyphs.
 */

const FONT_REGULAR_URL = "/fonts/NotoSansArabic-Regular.ttf";
const FONT_BOLD_URL = "/fonts/NotoSansArabic-Bold.ttf";
const FONT_FAMILY = "NotoArabic";
const LATIN_FONT = "helvetica";

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN = 14;
const CONTENT_END_Y = PAGE_HEIGHT - 18;
const FOOTER_Y = PAGE_HEIGHT - 11;

const COLORS = {
  forest: [40, 84, 63] as const,
  forestDeep: [30, 66, 50] as const,
  sageSoft: [232, 238, 233] as const,
  canvas: [250, 248, 244] as const,
  ink: [36, 53, 44] as const,
  muted: [113, 132, 119] as const,
  line: [230, 234, 231] as const,
  gold: [197, 164, 109] as const,
  goldSoft: [243, 234, 217] as const,
  goldInk: [95, 71, 32] as const,
  success: [57, 131, 91] as const,
  danger: [165, 61, 61] as const,
  white: [255, 255, 255] as const,
};

type Rgb = readonly [number, number, number];

export interface AnnualFinancialPdfInput {
  communityName: string;
  currency: string;
  year: number;
  generatedAt: Date;
  summary: AnnualFinancialSummary;
}

export interface AnnualFinancialPdfResult {
  blob: Blob;
  filename: string;
  summary: AnnualFinancialSummary;
}

export function annualFinancialPdfFilename(year: number): string {
  return `CaisseSammouga-annual-financial-${year}.pdf`;
}

function setFill(doc: any, color: Rgb) {
  doc.setFillColor(color[0], color[1], color[2]);
}
function setDraw(doc: any, color: Rgb) {
  doc.setDrawColor(color[0], color[1], color[2]);
}
function setText(doc: any, color: Rgb) {
  doc.setTextColor(color[0], color[1], color[2]);
}

async function fontAsBase64(url: string): Promise<string> {
  const response = await fetch(url, { cache: "force-cache" });
  if (!response.ok) throw new Error(`تعذر تحميل خط الملف: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  const chunkSize = 0x2000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function latinCurrency(currency: string): string {
  const cleaned = currency.replace(/[^A-Za-z]/g, "").toUpperCase();
  return cleaned || "MRU";
}

function drawSummaryCard(
  doc: any,
  x: number,
  y: number,
  width: number,
  height: number,
  label: string,
  value: string,
  accent: Rgb,
  valueFont: "arabic" | "latin" = "arabic",
) {
  setFill(doc, COLORS.canvas);
  setDraw(doc, COLORS.line);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, width, height, 3.2, 3.2, "FD");

  setFill(doc, accent);
  doc.rect(x + width - 1.6, y + 3.5, 1.2, height - 7, "F");

  doc.setFont(FONT_FAMILY, "normal");
  doc.setFontSize(8.5);
  setText(doc, COLORS.muted);
  doc.text(label, x + width - 5.5, y + 7.2, { align: "right" });

  if (valueFont === "latin") {
    doc.setFont(LATIN_FONT, "bold");
    doc.setFontSize(12.5);
  } else {
    doc.setFont(FONT_FAMILY, "bold");
    doc.setFontSize(15);
  }
  setText(doc, COLORS.forest);
  doc.text(value, x + width - 5.5, y + 16, { align: "right" });
}

function drawContinuationHeader(doc: any, input: AnnualFinancialPdfInput) {
  setFill(doc, COLORS.forest);
  doc.rect(0, 0, PAGE_WIDTH, 20, "F");
  setFill(doc, COLORS.gold);
  doc.rect(0, 20, PAGE_WIDTH, 1, "F");

  doc.setFont(FONT_FAMILY, "bold");
  doc.setFontSize(11);
  setText(doc, COLORS.white);
  doc.text(input.communityName, PAGE_WIDTH - MARGIN, 9, { align: "right" });

  doc.setFont(FONT_FAMILY, "normal");
  doc.setFontSize(8.5);
  setText(doc, COLORS.sageSoft);
  doc.text(
    `التقرير المالي الشامل ${input.year}`,
    PAGE_WIDTH - MARGIN,
    15.5,
    { align: "right" },
  );
}

function drawFooter(doc: any, pageNumber: number) {
  setDraw(doc, COLORS.line);
  doc.setLineWidth(0.2);
  doc.line(MARGIN, FOOTER_Y - 6, PAGE_WIDTH - MARGIN, FOOTER_Y - 6);

  doc.setFont(FONT_FAMILY, "normal");
  doc.setFontSize(8);
  setText(doc, COLORS.muted);
  doc.text("التقرير المالي الشامل", PAGE_WIDTH - MARGIN, FOOTER_Y, {
    align: "right",
  });
  doc.text(`صفحة ${pageNumber}`, MARGIN, FOOTER_Y, { align: "left" });
}

export async function buildAnnualFinancialPdf(
  input: AnnualFinancialPdfInput,
): Promise<AnnualFinancialPdfResult> {
  const { summary, year } = input;
  const currency = latinCurrency(input.currency);
  const fmtMru = (minor: number) =>
    `${formatMoney(minor, { currency: false })} ${currency}`;

  const [{ jsPDF }, autoTableModule, regularFont, boldFont] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    fontAsBase64(FONT_REGULAR_URL),
    fontAsBase64(FONT_BOLD_URL),
  ]);

  const autoTable = (autoTableModule as { default?: unknown }).default ?? autoTableModule;
  if (typeof autoTable !== "function") {
    throw new Error("تعذر تهيئة مصدّر الجدول.");
  }

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true }) as any;

  doc.addFileToVFS("NotoSansArabic-Regular.ttf", regularFont);
  doc.addFont("NotoSansArabic-Regular.ttf", FONT_FAMILY, "normal");
  doc.addFileToVFS("NotoSansArabic-Bold.ttf", boldFont);
  doc.addFont("NotoSansArabic-Bold.ttf", FONT_FAMILY, "bold");
  doc.setFont(FONT_FAMILY, "normal");

  // ---- Header band -------------------------------------------------------
  setFill(doc, COLORS.forest);
  doc.rect(0, 0, PAGE_WIDTH, 40, "F");
  setFill(doc, COLORS.gold);
  doc.rect(0, 40, PAGE_WIDTH, 1.4, "F");

  doc.setFont(FONT_FAMILY, "bold");
  doc.setFontSize(17);
  setText(doc, COLORS.white);
  doc.text(input.communityName, PAGE_WIDTH - MARGIN, 16, { align: "right" });

  doc.setFont(FONT_FAMILY, "normal");
  doc.setFontSize(10);
  setText(doc, COLORS.sageSoft);
  doc.text("التقرير المالي الشامل", PAGE_WIDTH - MARGIN, 25, { align: "right" });

  doc.setFont(LATIN_FONT, "bold");
  doc.setFontSize(10);
  setText(doc, COLORS.white);
  doc.text(`Caisse Sammouga • ${currency}`, MARGIN, 13, { align: "left" });

  doc.setFont(FONT_FAMILY, "normal");
  doc.setFontSize(8);
  setText(doc, [214, 226, 217]);
  doc.text(
    `تاريخ الإصدار: ${formatDateTime(input.generatedAt.toISOString())}`,
    MARGIN,
    22,
    { align: "left" },
  );
  doc.text(`السنة المالية ${year}`, MARGIN, 29, { align: "left" });

  // ---- Title / period ----------------------------------------------------
  doc.setFont(FONT_FAMILY, "bold");
  doc.setFontSize(15);
  setText(doc, COLORS.ink);
  doc.text("التقرير المالي الشامل", PAGE_WIDTH - MARGIN, 53, { align: "right" });

  doc.setFont(FONT_FAMILY, "normal");
  doc.setFontSize(8.5);
  setText(doc, COLORS.muted);
  doc.text(
    `السنة المالية ${year} — من 1 يناير ${year} إلى ${formatDate(input.generatedAt.toISOString())}`,
    PAGE_WIDTH - MARGIN,
    60,
    { align: "right" },
  );

  // ---- Summary cards ------------------------------------------------------
  const cardY0 = 65;
  const cardHeight = 19;
  const cardGap = 5;
  const gap = 6;
  const cardWidth = (PAGE_WIDTH - MARGIN * 2 - gap) / 2;
  const rowX = [MARGIN, MARGIN + cardWidth + gap];
  const cards: Array<{
    label: string;
    value: string;
    accent: Rgb;
    valueFont?: "arabic" | "latin";
  }> = [
    { label: "الرصيد الافتتاحي", value: fmtMru(summary.openingBalanceMinor), accent: COLORS.muted, valueFont: "latin" },
    { label: "إجمالي المساهمات", value: fmtMru(summary.totalContributionsMinor), accent: COLORS.success, valueFont: "latin" },
    { label: "إجمالي المصاريف", value: fmtMru(summary.totalExpensesMinor), accent: COLORS.danger, valueFont: "latin" },
    { label: "الرصيد المتبقي المتاح", value: fmtMru(summary.availableBalanceMinor), accent: COLORS.forestDeep, valueFont: "latin" },
    { label: "عدد المشتركين النشطين", value: String(summary.activeMembersCount), accent: COLORS.forest },
    { label: "عدد المساهمين", value: String(summary.contributorsCount), accent: COLORS.success },
    { label: "عدد غير المساهمين", value: String(summary.nonContributorsCount), accent: COLORS.goldInk },
    { label: `مساهمات مقدمة للسنة القادمة ${year + 1}`, value: fmtMru(summary.advanceContributionsMinor), accent: COLORS.muted, valueFont: "latin" },
  ];
  cards.forEach((card, index) => {
    const row = Math.floor(index / 2);
    const col = index % 2;
    drawSummaryCard(
      doc,
      rowX[col],
      cardY0 + row * (cardHeight + cardGap),
      cardWidth,
      cardHeight,
      card.label,
      card.value,
      card.accent,
      card.valueFont,
    );
  });
  const cardsEndY = cardY0 + 4 * cardHeight + 3 * cardGap;

  const tableMargin = { top: 27, right: MARGIN, bottom: 18, left: MARGIN };
  const baseStyles = {
    textOptions: { isInputVisual: true },
    font: FONT_FAMILY,
    fontSize: 9.5,
    cellPadding: { top: 2.4, right: 3, bottom: 2.4, left: 3 },
    textColor: [...COLORS.ink],
    lineColor: [...COLORS.line],
    lineWidth: 0.2,
    valign: "middle" as const,
    overflow: "linebreak" as const,
    minCellHeight: 9,
  };
  const headStylesBase = {
    textOptions: { isInputVisual: true },
    font: FONT_FAMILY,
    fontStyle: "bold" as const,
    fillColor: [...COLORS.sageSoft],
    textColor: [...COLORS.forest],
    fontSize: 9.5,
    minCellHeight: 10,
  };

  // ---- Annual member contributions ---------------------------------------
  doc.setFont(FONT_FAMILY, "bold");
  doc.setFontSize(12);
  setText(doc, COLORS.ink);
  doc.text(
    `المساهمات السنوية حسب المشتركة ${year}`,
    PAGE_WIDTH - MARGIN,
    cardsEndY + 11,
    { align: "right" },
  );

  (autoTable as (document: unknown, options: Record<string, unknown>) => void)(doc, {
    startY: cardsEndY + 15,
    margin: tableMargin,
    tableWidth: PAGE_WIDTH - MARGIN * 2,
    theme: "grid",
    showHead: "everyPage",
    showFoot: "lastPage",
    rowPageBreak: "avoid",
    head: [["المساهمة السنوية", "اسم المشتركة", "م"]],
    body: summary.memberRows.map((row, index) => [
      fmtMru(row.amountMinor),
      row.fullName,
      String(index + 1),
    ]),
    foot: [[fmtMru(summary.totalContributionsMinor), "الإجمالي", ""]],
    styles: baseStyles,
    headStyles: headStylesBase,
    footStyles: {
      // No font here: columnStyles fonts must win (helvetica amounts / Arabic names).
      textOptions: { isInputVisual: true },
      fontStyle: "bold",
      fillColor: [...COLORS.goldSoft],
      textColor: [...COLORS.goldInk],
      fontSize: 10,
      minCellHeight: 11,
    },
    alternateRowStyles: { fillColor: [...COLORS.canvas] },
    columnStyles: {
      0: { cellWidth: 48, halign: "left", font: LATIN_FONT, fontStyle: "bold", textColor: [...COLORS.forest] },
      1: { cellWidth: "auto", halign: "right", font: FONT_FAMILY, fontStyle: "bold" },
      2: { cellWidth: 13, halign: "center", font: FONT_FAMILY, textColor: [...COLORS.muted] },
    },
    didParseCell: (data: { section: string; column: { index: number }; cell: { styles: Record<string, unknown> } }) => {
      if (data.section === "foot" && data.column.index === 0) {
        data.cell.styles.font = LATIN_FONT;
      }
    },
    willDrawPage: (data: { pageNumber: number }) => {
      if (data.pageNumber > 1) drawContinuationHeader(doc, input);
    },
    didDrawPage: (data: { pageNumber: number }) => {
      drawFooter(doc, data.pageNumber);
    },
  });

  let cursorY: number = (doc as any).lastAutoTable?.finalY ?? cardsEndY + 15;

  // ---- Expenses ------------------------------------------------------------
  if (cursorY > CONTENT_END_Y - 45) {
    doc.addPage();
    drawContinuationHeader(doc, input);
    cursorY = 27;
  }

  doc.setFont(FONT_FAMILY, "bold");
  doc.setFontSize(12);
  setText(doc, COLORS.ink);
  doc.text(
    `مصاريف السنة المالية ${year}`,
    PAGE_WIDTH - MARGIN,
    cursorY + 11,
    { align: "right" },
  );
  cursorY += 15;

  if (summary.expenseRows.length === 0) {
    doc.setFont(FONT_FAMILY, "normal");
    doc.setFontSize(9.5);
    setText(doc, COLORS.muted);
    doc.text(
      "لا توجد مصاريف مسجلة.",
      PAGE_WIDTH - MARGIN,
      cursorY + 6,
      { align: "right" },
    );
    cursorY += 12;
  } else {
    (autoTable as (document: unknown, options: Record<string, unknown>) => void)(doc, {
      startY: cursorY,
      margin: tableMargin,
      tableWidth: PAGE_WIDTH - MARGIN * 2,
      theme: "grid",
      showHead: "everyPage",
      showFoot: "lastPage",
      rowPageBreak: "avoid",
      head: [["المبلغ", "الوصف", "التاريخ", "م"]],
      body: summary.expenseRows.map((row, index) => [
        fmtMru(row.amountMinor),
        row.description,
        formatDate(row.date),
        String(index + 1),
      ]),
      foot: [[fmtMru(summary.totalExpensesMinor), "الإجمالي", "", ""]],
      styles: baseStyles,
      headStyles: headStylesBase,
      footStyles: {
        textOptions: { isInputVisual: true },
        fontStyle: "bold",
        fillColor: [...COLORS.goldSoft],
        textColor: [...COLORS.goldInk],
        fontSize: 10,
        minCellHeight: 11,
      },
      alternateRowStyles: { fillColor: [...COLORS.canvas] },
      columnStyles: {
        0: { cellWidth: 42, halign: "left", font: LATIN_FONT, fontStyle: "bold", textColor: [...COLORS.danger] },
        1: { cellWidth: "auto", halign: "right", font: FONT_FAMILY },
        2: { cellWidth: 34, halign: "center", font: FONT_FAMILY, textColor: [...COLORS.muted] },
        3: { cellWidth: 12, halign: "center", font: FONT_FAMILY, textColor: [...COLORS.muted] },
      },
      didParseCell: (data: { section: string; column: { index: number }; cell: { styles: Record<string, unknown> } }) => {
        if (data.section === "foot" && data.column.index === 0) {
          data.cell.styles.font = LATIN_FONT;
        }
      },
      willDrawPage: (data: { pageNumber: number }) => {
        if (data.pageNumber > 1) drawContinuationHeader(doc, input);
      },
      didDrawPage: (data: { pageNumber: number }) => {
        drawFooter(doc, data.pageNumber);
      },
    });
    cursorY = (doc as any).lastAutoTable?.finalY ?? cursorY;
  }

  // ---- Remaining balance banner -------------------------------------------
  const bannerHeight = 13;
  if (cursorY + 9 + bannerHeight > CONTENT_END_Y) {
    doc.addPage();
    drawContinuationHeader(doc, input);
    cursorY = 27;
  }
  const bannerY = cursorY + 9;
  setFill(doc, COLORS.forest);
  doc.roundedRect(MARGIN, bannerY, PAGE_WIDTH - MARGIN * 2, bannerHeight, 3.2, 3.2, "F");

  doc.setFont(FONT_FAMILY, "bold");
  doc.setFontSize(11);
  setText(doc, COLORS.white);
  doc.text("الرصيد المتبقي المتاح", PAGE_WIDTH - MARGIN - 5, bannerY + 8.6, {
    align: "right",
  });
  doc.setFont(LATIN_FONT, "bold");
  doc.setFontSize(12);
  doc.text(fmtMru(summary.availableBalanceMinor), MARGIN + 5, bannerY + 8.6, {
    align: "left",
  });

  return {
    blob: doc.output("blob") as Blob,
    filename: annualFinancialPdfFilename(year),
    summary,
  };
}
