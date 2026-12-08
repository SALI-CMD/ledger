import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatCurrency } from './currency';
import { formatShortDate } from './utils';
import type {
  Contribution,
  Expense,
  Member,
  Trip,
  TripFinancialSummary,
} from '@/types';

function pdfMoney(minor: number, currency: string) {
  return formatCurrency(minor, currency, { pdfSafe: true });
}

function addPdfHeader(doc: jsPDF, trip: Trip, subtitle: string) {
  doc.setFillColor(19, 78, 61); // #134E3D Deep Emerald
  doc.rect(0, 0, 210, 30, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('TripLedger', 14, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(220, 239, 229); // #DCEFE5
  doc.text('Travel Together. Track Better.', 14, 19);
  doc.text(subtitle, 196, 13, { align: 'right' });
  doc.text(`Generated ${new Date().toLocaleDateString('en-IN')}`, 196, 19, {
    align: 'right',
  });

  doc.setTextColor(17, 24, 21);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(trip.name, 14, 41);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(91, 104, 98);
  doc.text(
    `${trip.destination}  |  ${formatShortDate(trip.startDate)} - ${formatShortDate(trip.endDate)}  |  Status: ${trip.status.toUpperCase()}`,
    14,
    47
  );
}

function addPageFooters(doc: jsPDF) {
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(130, 140, 135);
    doc.text(
      `TripLedger Financial Report  |  Page ${i} of ${pageCount}`,
      105,
      290,
      { align: 'center' }
    );
  }
}

export function downloadCompleteReportPdf(
  trip: Trip,
  summary: TripFinancialSummary,
  members: Member[],
  contributions: Contribution[],
  expenses: Expense[]
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const c = trip.currency;
  addPdfHeader(doc, trip, 'Complete Financial Settlement Report');

  // Key Financial Summary Grid
  autoTable(doc, {
    startY: 53,
    head: [['Metric', 'Amount', 'Metric', 'Amount']],
    body: [
      [
        'Total Members',
        String(summary.totalMembers),
        'Total Expected Fund',
        pdfMoney(summary.totalExpectedFundMinor, c),
      ],
      [
        'Total Fund Collected',
        pdfMoney(summary.totalCollectedFundMinor, c),
        'Pending Contributions',
        pdfMoney(summary.pendingContributionsMinor, c),
      ],
      [
        'Total Trip Expenses',
        pdfMoney(summary.totalExpensesMinor, c),
        'Available Pooled Balance',
        pdfMoney(summary.availablePooledBalanceMinor, c),
      ],
      [
        'Avg. Expense / Person',
        pdfMoney(summary.averageExpensePerPersonMinor, c),
        'Pending Reimbursements',
        pdfMoney(summary.pendingReimbursementsMinor, c),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [19, 78, 61], textColor: 255, fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 2.5 },
    columnStyles: {
      1: { halign: 'right', fontStyle: 'bold' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
  });

  // Category Breakdown
  const catStartY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(17, 24, 21);
  doc.text('Category-Wise Expense Breakdown', 14, catStartY);

  autoTable(doc, {
    startY: catStartY + 3,
    head: [['Category', 'Planned Budget', 'Actual Spend', 'Share %']],
    body: summary.categoryBreakdown
      .filter((cat) => cat.actualMinor > 0 || cat.plannedMinor > 0)
      .map((cat) => [
        cat.categoryName,
        cat.plannedMinor > 0 ? pdfMoney(cat.plannedMinor, c) : '-',
        pdfMoney(cat.actualMinor, c),
        summary.totalExpensesMinor > 0
          ? `${((cat.actualMinor / summary.totalExpensesMinor) * 100).toFixed(1)}%`
          : '0%',
      ]),
    theme: 'striped',
    headStyles: { fillColor: [19, 78, 61], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right', fontStyle: 'bold' },
      3: { halign: 'right' },
    },
  });

  // Member Settlement Statement
  const memStartY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Member Contributions & Settlement Summary', 14, memStartY);

  autoTable(doc, {
    startY: memStartY + 3,
    head: [['Member', 'Contributed', 'Personal Paid', 'Expense Share', 'Net Settlement', 'Status']],
    body: summary.memberSummaries.map((m) => [
      m.fullName,
      pdfMoney(m.totalContributedMinor, c),
      pdfMoney(m.personallyPaidMinor, c),
      pdfMoney(m.allocatedExpenseShareMinor, c),
      m.refundAmountMinor > 0
        ? `+${pdfMoney(m.refundAmountMinor, c)} (Refund)`
        : m.additionalPayableMinor > 0
          ? `-${pdfMoney(m.additionalPayableMinor, c)} (Due)`
          : pdfMoney(0, c),
      m.settlementStatus,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [19, 78, 61], textColor: 255, fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 2 },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
    },
  });

  // Complete Expense Ledger
  const expStartY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  const finalStartY = expStartY > 245 ? (() => { doc.addPage(); return 18; })() : expStartY;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Complete Expense Transactions', 14, finalStartY);

  const memberMap = new Map(members.map((m) => [m.id, m.fullName]));
  const sortedExpenses = [...expenses].sort((a, b) =>
    a.dateTime.localeCompare(b.dateTime)
  );

  autoTable(doc, {
    startY: finalStartY + 3,
    head: [['Date', 'Expense', 'Category', 'Source', 'Method', 'Amount']],
    body: sortedExpenses.map((e) => [
      formatShortDate(e.dateTime.slice(0, 10)),
      e.title,
      e.categoryName,
      e.paymentSource === 'pooled_fund'
        ? 'Trip Fund'
        : `Personal (${memberMap.get(e.paidByMemberId ?? '') ?? 'Member'})`,
      e.paymentMethod,
      pdfMoney(e.amountMinor, c),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [19, 78, 61], textColor: 255, fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 2 },
    columnStyles: { 5: { halign: 'right', fontStyle: 'bold' } },
  });

  // Contribution history log
  if (contributions.length > 0) {
    const cStartY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    const cY = cStartY > 245 ? (() => { doc.addPage(); return 18; })() : cStartY;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Contribution Receipts Log', 14, cY);

    autoTable(doc, {
      startY: cY + 3,
      head: [['Date', 'Member', 'Method', 'Reference', 'Amount']],
      body: contributions.map((ct) => [
        formatShortDate(ct.paymentDate),
        memberMap.get(ct.memberId) ?? 'Member',
        ct.paymentMethod,
        ct.transactionRef || '-',
        pdfMoney(ct.amountMinor, c),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [19, 78, 61], textColor: 255, fontSize: 8 },
      styles: { fontSize: 8, cellPadding: 2 },
      columnStyles: { 4: { halign: 'right', fontStyle: 'bold' } },
    });
  }

  addPageFooters(doc);
  doc.save(`${trip.name.toLowerCase().replace(/\s+/g, '-')}-complete-report.pdf`);
}

export function downloadOnePageSummaryPdf(
  trip: Trip,
  summary: TripFinancialSummary
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const c = trip.currency;
  addPdfHeader(doc, trip, 'One-Page Financial Summary');

  autoTable(doc, {
    startY: 52,
    head: [['Trip Pool Overview', 'Amount']],
    body: [
      ['Members', String(summary.totalMembers)],
      ['Total Fund Collected', pdfMoney(summary.totalCollectedFundMinor, c)],
      ['Total Trip Expenses', pdfMoney(summary.totalExpensesMinor, c)],
      ['Available Pooled Balance', pdfMoney(summary.availablePooledBalanceMinor, c)],
      ['Average Expense Per Person', pdfMoney(summary.averageExpensePerPersonMinor, c)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [19, 78, 61], textColor: 255, fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 2.2 },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
  });

  const catY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  autoTable(doc, {
    startY: catY,
    head: [['Category', 'Spend', '% of Total']],
    body: summary.categoryBreakdown
      .filter((x) => x.actualMinor > 0)
      .map((x) => [
        x.categoryName,
        pdfMoney(x.actualMinor, c),
        summary.totalExpensesMinor > 0
          ? `${((x.actualMinor / summary.totalExpensesMinor) * 100).toFixed(1)}%`
          : '0%',
      ]),
    theme: 'striped',
    headStyles: { fillColor: [19, 78, 61], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8.5, cellPadding: 2 },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' }, 2: { halign: 'right' } },
  });

  const memY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  autoTable(doc, {
    startY: memY,
    head: [['Member', 'Paid', 'Share', 'Settlement']],
    body: summary.memberSummaries.map((m) => [
      m.fullName,
      pdfMoney(m.totalContributedMinor + m.personallyPaidMinor, c),
      pdfMoney(m.allocatedExpenseShareMinor, c),
      m.refundAmountMinor > 0
        ? `Refund ${pdfMoney(m.refundAmountMinor, c)}`
        : m.additionalPayableMinor > 0
          ? `Due ${pdfMoney(m.additionalPayableMinor, c)}`
          : 'Settled',
    ]),
    theme: 'striped',
    headStyles: { fillColor: [19, 78, 61], textColor: 255, fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 1.8 },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
  });

  addPageFooters(doc);
  doc.save(`${trip.name.toLowerCase().replace(/\s+/g, '-')}-summary.pdf`);
}

function escapeCsvCell(val: string | number | undefined): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadCsvFile(filename: string, headers: string[], rows: (string | number | undefined)[][]) {
  const csv = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportExpensesCsv(trip: Trip, expenses: Expense[], members: Member[]) {
  const memberMap = new Map(members.map((m) => [m.id, m.fullName]));
  const slug = trip.name.toLowerCase().replace(/\s+/g, '-');
  downloadCsvFile(
    `${slug}-expenses.csv`,
    ['Date', 'Title', 'Category', 'Amount', 'Currency', 'Payment Source', 'Paid By', 'Method', 'Notes'],
    expenses.map((e) => [
      e.dateTime,
      e.title,
      e.categoryName,
      (e.amountMinor / 100).toFixed(2),
      trip.currency,
      e.paymentSource === 'pooled_fund' ? 'Trip Fund' : 'Personal',
      e.paidByMemberId ? memberMap.get(e.paidByMemberId) ?? '' : 'Trip Pool',
      e.paymentMethod,
      e.notes ?? '',
    ])
  );
}

export function exportContributionsCsv(trip: Trip, contributions: Contribution[], members: Member[]) {
  const memberMap = new Map(members.map((m) => [m.id, m.fullName]));
  const slug = trip.name.toLowerCase().replace(/\s+/g, '-');
  downloadCsvFile(
    `${slug}-contributions.csv`,
    ['Payment Date', 'Member', 'Amount', 'Currency', 'Method', 'Reference', 'Notes'],
    contributions.map((c) => [
      c.paymentDate,
      memberMap.get(c.memberId) ?? '',
      (c.amountMinor / 100).toFixed(2),
      trip.currency,
      c.paymentMethod,
      c.transactionRef ?? '',
      c.notes ?? '',
    ])
  );
}

export function exportSettlementsCsv(trip: Trip, summary: TripFinancialSummary) {
  const slug = trip.name.toLowerCase().replace(/\s+/g, '-');
  downloadCsvFile(
    `${slug}-settlements.csv`,
    [
      'Member',
      'Expected Contribution',
      'Contributed',
      'Personally Paid',
      'Expense Share',
      'Reimbursed',
      'Refunded',
      'Refund Due',
      'Additional Payable',
      'Status',
    ],
    summary.memberSummaries.map((m) => [
      m.fullName,
      (m.expectedContributionMinor / 100).toFixed(2),
      (m.totalContributedMinor / 100).toFixed(2),
      (m.personallyPaidMinor / 100).toFixed(2),
      (m.allocatedExpenseShareMinor / 100).toFixed(2),
      (m.reimbursementsReceivedMinor / 100).toFixed(2),
      (m.refundsReceivedMinor / 100).toFixed(2),
      (m.refundAmountMinor / 100).toFixed(2),
      (m.additionalPayableMinor / 100).toFixed(2),
      m.settlementStatus,
    ])
  );
}

export function buildFormattedTextSummary(
  trip: Trip,
  summary: TripFinancialSummary,
  shareUrl?: string
): string {
  const c = trip.currency;
  const lines: string[] = [
    `*${trip.name}* — Expense & Settlement Summary`,
    `Destination: ${trip.destination}`,
    `Dates: ${formatShortDate(trip.startDate)} to ${formatShortDate(trip.endDate)}`,
    `Members: ${summary.totalMembers}`,
    ``,
    `Total Collected: ${formatCurrency(summary.totalCollectedFundMinor, c)}`,
    `Total Expenses: ${formatCurrency(summary.totalExpensesMinor, c)}`,
    `Available Balance: ${formatCurrency(summary.availablePooledBalanceMinor, c)}`,
    `Avg. per Person: ${formatCurrency(summary.averageExpensePerPersonMinor, c)}`,
    ``,
    `*Category Breakdown:*`,
    ...summary.categoryBreakdown
      .filter((x) => x.actualMinor > 0)
      .map((x) => `- ${x.categoryName}: ${formatCurrency(x.actualMinor, c)}`),
    ``,
    `*Member Settlement:*`,
    ...summary.memberSummaries.map((m) => {
      if (m.refundAmountMinor > 0) {
        return `- ${m.fullName}: Refund ${formatCurrency(m.refundAmountMinor, c)}`;
      }
      if (m.additionalPayableMinor > 0) {
        return `- ${m.fullName}: Pay ${formatCurrency(m.additionalPayableMinor, c)}`;
      }
      return `- ${m.fullName}: Settled`;
    }),
  ];

  if (shareUrl) {
    lines.push('', `View live read-only report: ${shareUrl}`);
  }
  lines.push('', 'Generated with TripLedger — Travel Together. Track Better.');
  return lines.join('\n');
}
