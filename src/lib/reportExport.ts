import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeHtml(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportToCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function exportToExcel(
  filename: string,
  sheetTitle: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): void {
  const thead = `<tr>${headers
    .map(
      (h) =>
        `<th style="background:#0F4C81;color:#FFFFFF;font-weight:700;padding:6px 10px;border:1px solid #CBD5E1;text-align:left;">${escapeHtml(
          h
        )}</th>`
    )
    .join('')}</tr>`;

  const tbody = rows
    .map(
      (row) =>
        `<tr>${row
          .map(
            (cell) =>
              `<td style="padding:5px 10px;border:1px solid #E2E8F0;vertical-align:top;">${escapeHtml(
                cell
              )}</td>`
          )
          .join('')}</tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(sheetTitle)}</title>
</head>
<body>
  <h2 style="font-family:Arial,sans-serif;color:#0F172A;margin-bottom:4px;">${escapeHtml(sheetTitle)}</h2>
  <p style="font-family:Arial,sans-serif;color:#475569;font-size:12px;margin-top:0;">Diekspor oleh WMS PUSAT · ${escapeHtml(
    new Date().toLocaleString('id-ID')
  )}</p>
  <table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:12px;">
    <thead>${thead}</thead>
    <tbody>${tbody}</tbody>
  </table>
</body>
</html>`;

  const blob = new Blob(['\uFEFF', html], {
    type: 'application/vnd.ms-excel;charset=utf-8;',
  });
  triggerBlobDownload(blob, filename.endsWith('.xls') ? filename : `${filename}.xls`);
}

export interface PdfReportOptions {
  filename: string;
  title: string;
  subtitle: string;
  scopeLabel: string;
  generatedBy: string;
  kpis: Array<{ label: string; value: string }>;
  headers: string[];
  rows: Array<Array<string | number | null | undefined>>;
  orientation?: 'portrait' | 'landscape';
  rightAlignColumns?: number[];
}

export function exportToPdf(options: PdfReportOptions): void {
  const {
    filename,
    title,
    subtitle,
    scopeLabel,
    generatedBy,
    kpis,
    headers,
    rows,
    orientation = 'landscape',
    rightAlignColumns = [],
  } = options;

  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const nowStr = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const docRef = `WMS-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

  // 1. Corporate Branded Top Banner (Page 1)
  doc.setFillColor(15, 76, 129); // #0F4C81 Deep Cobalt
  doc.rect(0, 0, pageWidth, 24, 'F');

  // Geometric Brand Mark (2x2 clean grid mark)
  doc.setFillColor(255, 255, 255);
  doc.rect(marginX, 6.2, 4.4, 4.4, 'F');
  doc.rect(marginX + 5.2, 6.2, 4.4, 4.4, 'F');
  doc.rect(marginX, 11.4, 4.4, 4.4, 'F');
  doc.setFillColor(125, 211, 252); // Sky highlight square
  doc.rect(marginX + 5.2, 11.4, 4.4, 4.4, 'F');

  // Brand Title
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('WMS PUSAT', marginX + 13, 11.5);

  doc.setTextColor(219, 234, 254);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('NATIONAL WAREHOUSE & ENTERPRISE ASSET MANAGEMENT SYSTEM', marginX + 13, 16.5);

  // Right Document Tag
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('LAPORAN OPERASIONAL RESMI', pageWidth - marginX, 11.2, { align: 'right' });
  doc.setTextColor(219, 234, 254);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`Ref: ${docRef}`, pageWidth - marginX, 16.2, { align: 'right' });

  // 2. Document Title & Metadata Strip
  let cursorY = 33;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text(title, marginX, cursorY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(subtitle, marginX, cursorY + 5);
  doc.text(`Cakupan Filter: ${scopeLabel}`, marginX, cursorY + 9.5);

  doc.text(`Waktu Ekspor: ${nowStr}`, pageWidth - marginX, cursorY + 5, { align: 'right' });
  doc.text(`Operator: ${generatedBy}`, pageWidth - marginX, cursorY + 9.5, { align: 'right' });

  cursorY += 13.5;

  // 3. Executive KPI Summary Strip (up to 4 boxes)
  const visibleKpis = kpis.slice(0, 4);
  if (visibleKpis.length > 0) {
    const gap = 3;
    const boxWidth = (contentWidth - gap * (visibleKpis.length - 1)) / visibleKpis.length;
    const boxHeight = 14.5;

    visibleKpis.forEach((kpi, idx) => {
      const x = marginX + idx * (boxWidth + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.roundedRect(x, cursorY, boxWidth, boxHeight, 1.2, 1.2, 'FD');

      // Subtle cobalt accent strip on top edge of KPI box
      doc.setFillColor(15, 76, 129);
      doc.rect(x, cursorY, boxWidth, 1.1, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(kpi.label.toUpperCase(), x + 3, cursorY + 5.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(String(kpi.value), x + 3, cursorY + 11.5);
    });

    cursorY += boxHeight + 5;
  }

  // 4. Structured Corporate Data Table
  const columnStyles: Record<number, { halign?: 'left' | 'center' | 'right' }> = {};
  for (const colIdx of rightAlignColumns) {
    columnStyles[colIdx] = { halign: 'right' };
  }

  const normalizedRows =
    rows.length > 0
      ? rows.map((row) =>
          row.map((cell) => (cell === null || cell === undefined ? '-' : String(cell)))
        )
      : [[...headers.map((_, idx) => (idx === 0 ? 'Tidak ada data sesuai filter laporan.' : ''))]];

  autoTable(doc, {
    head: [headers],
    body: normalizedRows,
    startY: cursorY,
    margin: { top: 20, left: marginX, right: marginX, bottom: 18 },
    theme: 'grid',
    showHead: 'everyPage',
    headStyles: {
      fillColor: [15, 76, 129],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      cellPadding: 2.5,
      lineColor: [15, 76, 129],
      lineWidth: 0.2,
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: [15, 23, 42],
      cellPadding: 2.2,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles,
  });

  // 5. Running Headers (Page 2+) & Branded Footers (All Pages)
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);

    if (p > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(15, 76, 129);
      doc.text(`WMS PUSAT · ${title}`, marginX, 11);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`${docRef} · ${nowStr}`, pageWidth - marginX, 11, { align: 'right' });

      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.line(marginX, 14, pageWidth - marginX, 14);
    }

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'WMS PUSAT — Dokumen Operasional Resmi Inventaris & Aset · Internal Perusahaan',
      marginX,
      pageHeight - 8.5
    );
    doc.text(`Halaman ${p} dari ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, {
      align: 'right',
    });
  }

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function printReportSection(): void {
  window.print();
}
