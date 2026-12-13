import type { ContributionRecord, FundSettings } from "@/types";
import { formatDateTime, formatMoney, monthName } from "@/lib/format";
import {
  contributorsPdfFilename,
  summarizeMonthContributors,
  type MonthContributorsSummary,
} from "@/lib/contributors";

const FONT_REGULAR_URL = "/fonts/NotoSansArabic-Regular.ttf";
const FONT_BOLD_URL = "/fonts/NotoSansArabic-Bold.ttf";
const FONT_FAMILY = "NotoArabic";

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN = 14;
const TABLE_START_Y = 96;
const CONTENT_START_Y = 27;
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
  white: [255, 255, 255] as const,
};

type Rgb = readonly [number, number, number];

export interface ContributorsPdfInput {
  settings: Pick<FundSettings, "community_name" | "active_financial_year">;
  year: number;
  month: number;
  records: ContributionRecord[];
}

export interface ContributorsPdfResult {
  blob: Blob;
  filename: string;
  summary: MonthContributorsSummary;
}

interface Shaper {
  (value: string): string;
}

interface BidiEngine {
  getEmbeddingLevels: (text: string, direction?: "ltr" | "rtl") => unknown;
  getReorderedString: (text: string, levels: unknown) => string;
}

function setFill(doc: { setFillColor: (r: number, g: number, b: number) => void }, color: Rgb) {
  doc.setFillColor(color[0], color[1], color[2]);
}

function setDraw(doc: { setDrawColor: (r: number, g: number, b: number) => void }, color: Rgb) {
  doc.setDrawColor(color[0], color[1], color[2]);
}

function setText(doc: { setTextColor: (r: number, g: number, b: number) => void }, color: Rgb) {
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

function containsArabic(value: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(value);
}

/**
 * jsPDF draws glyphs left-to-right and does not run the Unicode bidi/shaping
 * algorithm, so Arabic text is converted to presentation forms and then
 * reordered visually before it is written to the page.
 */
function makeShaper(convertArabic: (value: string) => string, bidi: BidiEngine): Shaper {
  return (value: string) => {
    if (!value || !containsArabic(value)) return value;
    const shaped = convertArabic(value);
    const levels = bidi.getEmbeddingLevels(shaped, "rtl");
    return bidi.getReorderedString(shaped, levels);
  };
}

function drawFirstPageHeader(
  doc: any,
  shape: Shaper,
  input: ContributorsPdfInput,
  summary: MonthContributorsSummary,
) {
  setFill(doc, COLORS.forest);
  doc.rect(0, 0, PAGE_WIDTH, 40, "F");
  setFill(doc, COLORS.gold);
  doc.rect(0, 40, PAGE_WIDTH, 1.4, "F");

  doc.setFont(FONT_FAMILY, "bold");
  doc.setFontSize(17);
  setText(doc, COLORS.white);
  doc.text(shape(input.settings.community_name), PAGE_WIDTH - MARGIN, 16, { align: "right" });

  doc.setFont(FONT_FAMILY, "normal");
  doc.setFontSize(10);
  setText(doc, COLORS.sageSoft);
  doc.text(shape("كشف المشتركات المساهمات"), PAGE_WIDTH - MARGIN, 25, { align: "right" });

  doc.setFontSize(8);
  setText(doc, [214, 226, 217]);
  doc.text(shape(`تاريخ الإصدار: ${formatDateTime(new Date().toISOString())}`), MARGIN, 16, {
    align: "left",
  });
  doc.text(shape(`السنة المالية ${input.settings.active_financial_year}`), MARGIN, 23, {
    align: "left",
  });

  doc.setFont(FONT_FAMILY, "bold");
  doc.setFontSize(15);
  setText(doc, COLORS.ink);
  doc.text(
    shape(`مساهمات شهر ${monthName(input.month)} ${input.year}`),
    PAGE_WIDTH - MARGIN,
    53,
    { align: "right" },
  );

  doc.setFont(FONT_FAMILY, "normal");
  doc.setFontSize(8.5);
  setText(doc, COLORS.muted);
  doc.text(
    shape("يعرض هذا الكشف المشتركات اللواتي سجّلن مساهمة خلال الشهر المحدد فقط."),
    PAGE_WIDTH - MARGIN,
    60,
    { align: "right" },
  );

  const cardY = 65;
  const cardHeight = 21;
  const gap = 6;
  const cardWidth = (PAGE_WIDTH - MARGIN * 2 - gap) / 2;
  drawSummaryCard(
    doc,
    shape,
    MARGIN,
    cardY,
    cardWidth,
    cardHeight,
    "عدد المشتركات المساهمات",
    String(summary.contributorsCount),
    COLORS.success,
  );
  drawSummaryCard(
    doc,
    shape,
    MARGIN + cardWidth + gap,
    cardY,
    cardWidth,
    cardHeight,
    "إجمالي المبلغ المحصل",
    formatMoney(summary.totalMinor),
    COLORS.goldInk,
  );
}

function drawSummaryCard(
  doc: any,
  shape: Shaper,
  x: number,
  y: number,
  width: number,
  height: number,
  label: string,
  value: string,
  accent: Rgb,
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
  doc.text(shape(label), x + width - 5.5, y + 7.4, { align: "right" });

  doc.setFont(FONT_FAMILY, "bold");
  doc.setFontSize(label.startsWith("إجمالي") ? 12.5 : 15);
  setText(doc, COLORS.forest);
  doc.text(shape(value), x + width - 5.5, y + 16.2, { align: "right" });
}

function drawContinuationHeader(doc: any, shape: Shaper, input: ContributorsPdfInput) {
  setFill(doc, COLORS.forest);
  doc.rect(0, 0, PAGE_WIDTH, 20, "F");
  setFill(doc, COLORS.gold);
  doc.rect(0, 20, PAGE_WIDTH, 1, "F");

  doc.setFont(FONT_FAMILY, "bold");
  doc.setFontSize(11);
  setText(doc, COLORS.white);
  doc.text(shape(input.settings.community_name), PAGE_WIDTH - MARGIN, 9, { align: "right" });

  doc.setFont(FONT_FAMILY, "normal");
  doc.setFontSize(8.5);
  setText(doc, COLORS.sageSoft);
  doc.text(
    shape(`كشف مساهمات ${monthName(input.month)} ${input.year}`),
    PAGE_WIDTH - MARGIN,
    15.5,
    { align: "right" },
  );
}

function drawFooter(doc: any, shape: Shaper, pageNumber: number) {
  setDraw(doc, COLORS.line);
  doc.setLineWidth(0.2);
  doc.line(MARGIN, FOOTER_Y - 6, PAGE_WIDTH - MARGIN, FOOTER_Y - 6);

  doc.setFont(FONT_FAMILY, "normal");
  doc.setFontSize(8);
  setText(doc, COLORS.muted);
  doc.text(shape("CaisseSammouga • كشف المشتركات المساهمات"), PAGE_WIDTH - MARGIN, FOOTER_Y, {
    align: "right",
  });
  doc.text(shape(`صفحة ${pageNumber}`), MARGIN, FOOTER_Y, { align: "left" });
}

export async function buildContributorsPdf(
  input: ContributorsPdfInput,
): Promise<ContributorsPdfResult> {
  const summary = summarizeMonthContributors(input.records);
  if (summary.rows.length === 0) {
    throw new Error("لا توجد مساهمات في الشهر المحدد لتصديرها.");
  }

  const [
    { jsPDF },
    autoTableModule,
    reshaperModule,
    bidiModule,
    regularFont,
    boldFont,
  ] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    import("arabic-reshaper"),
    import("bidi-js"),
    fontAsBase64(FONT_REGULAR_URL),
    fontAsBase64(FONT_BOLD_URL),
  ]);

  const autoTable = (autoTableModule as { default?: unknown }).default ?? autoTableModule;
  const reshaper = (reshaperModule as { default?: { convertArabic?: unknown } }).default ?? reshaperModule;
  const bidiFactory = (bidiModule as { default?: unknown }).default ?? bidiModule;

  const convertArabic = (reshaper as { convertArabic?: (value: string) => string }).convertArabic;
  if (typeof convertArabic !== "function") {
    throw new Error("تعذر تهيئة معالج النص العربي.");
  }
  const bidi = (bidiFactory as () => BidiEngine)();
  const shape = makeShaper(convertArabic, bidi);

  if (typeof autoTable !== "function") {
    throw new Error("تعذر تهيئة مصدّر الجدول.");
  }

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true }) as any;

  doc.addFileToVFS("NotoSansArabic-Regular.ttf", regularFont);
  doc.addFont("NotoSansArabic-Regular.ttf", FONT_FAMILY, "normal");
  doc.addFileToVFS("NotoSansArabic-Bold.ttf", boldFont);
  doc.addFont("NotoSansArabic-Bold.ttf", FONT_FAMILY, "bold");
  doc.setFont(FONT_FAMILY, "normal");

  drawFirstPageHeader(doc, shape, input, summary);

  (autoTable as (document: unknown, options: Record<string, unknown>) => void)(doc, {
    startY: TABLE_START_Y,
    margin: {
      top: CONTENT_START_Y,
      right: MARGIN,
      bottom: 18,
      left: MARGIN,
    },
    tableWidth: PAGE_WIDTH - MARGIN * 2,
    theme: "grid",
    showHead: "everyPage",
    showFoot: "lastPage",
    rowPageBreak: "avoid",
    head: [["المبلغ المساهم به", "اسم المشتركة", "م"]],
    body: summary.rows.map((row, index) => [
      formatMoney(row.amountMinor),
      row.fullName,
      String(index + 1),
    ]),
    foot: [[formatMoney(summary.totalMinor), "الإجمالي", ""]],
    styles: {
      font: FONT_FAMILY,
      fontSize: 9.5,
      cellPadding: { top: 2.4, right: 3, bottom: 2.4, left: 3 },
      textColor: [...COLORS.ink],
      lineColor: [...COLORS.line],
      lineWidth: 0.2,
      valign: "middle",
      overflow: "linebreak",
      minCellHeight: 9,
    },
    headStyles: {
      font: FONT_FAMILY,
      fontStyle: "bold",
      fillColor: [...COLORS.sageSoft],
      textColor: [...COLORS.forest],
      fontSize: 9.5,
      minCellHeight: 10,
    },
    footStyles: {
      font: FONT_FAMILY,
      fontStyle: "bold",
      fillColor: [...COLORS.goldSoft],
      textColor: [...COLORS.goldInk],
      fontSize: 10,
      minCellHeight: 11,
    },
    alternateRowStyles: {
      fillColor: [...COLORS.canvas],
    },
    columnStyles: {
      0: { cellWidth: 48, halign: "left", fontStyle: "bold", textColor: [...COLORS.forest] },
      1: { cellWidth: "auto", halign: "right", fontStyle: "bold" },
      2: { cellWidth: 13, halign: "center", textColor: [...COLORS.muted] },
    },
    didParseCell: (data: { cell: { text: string[] } }) => {
      data.cell.text = data.cell.text.map(shape);
    },
    willDrawPage: (data: { pageNumber: number }) => {
      if (data.pageNumber > 1) drawContinuationHeader(doc, shape, input);
    },
    didDrawPage: (data: { pageNumber: number }) => {
      drawFooter(doc, shape, data.pageNumber);
    },
  });

  return {
    blob: doc.output("blob") as Blob,
    filename: contributorsPdfFilename(input.year, input.month),
    summary,
  };
}

export function supportsPdfShare(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") return false;
  try {
    const probe = new File([new Blob(["pdf"], { type: "application/pdf" })], "probe.pdf", {
      type: "application/pdf",
    });
    return typeof navigator.canShare === "function" && navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function shareContributorsPdf(
  blob: Blob,
  filename: string,
  title: string,
): Promise<boolean> {
  if (!supportsPdfShare()) return false;
  const file = new File([blob], filename, { type: "application/pdf" });
  await navigator.share({ files: [file], title });
  return true;
}
