import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AppState, computeFinancials, computeShares, formatPdfINR } from './ledger';

export function exportGroupExpensesPdf(state: AppState): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const fin = computeFinancials(state);
  const pageWidth = doc.internal.pageSize.getWidth();
  const nowStr = new Date().toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const getMemberName = (id: string) => state.members.find((m) => m.id === id)?.name || 'Unknown';

  // Header Banner
  doc.setFillColor(79, 70, 229);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('Group Expenses Report', 14, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`${state.groupName}  |  Generated: ${nowStr}`, 14, 21);

  // Overview
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Group Overview', 14, 40);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const memberNames = state.members.map((m) => m.name).join(', ');
  const splitMembersText = doc.splitTextToSize(`Members (${state.members.length}): ${memberNames}`, pageWidth - 28);
  doc.text(splitMembersText, 14, 46);

  const summaryY = 46 + splitMembersText.length * 4.5 + 2;
  doc.text(
    `Total Spend: ${formatPdfINR(fin.totalSpendPaise)}   |   Expenses: ${state.expenses.length}   |   Direct Debts: ${fin.pairwiseDetails.length}`,
    14,
    summaryY
  );

  // Itemized Expenses
  let cursorY = summaryY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Itemized Expenses', 14, cursorY);

  const expenseRows = state.expenses.length > 0
    ? state.expenses.map((exp) => {
        const validSplits = exp.splitAmongIds.filter((id) => state.members.some((m) => m.id === id));
        const shares = computeShares(exp.amountPaise, validSplits);
        const shareValues = validSplits.map((id) => shares[id] || 0);
        const minShare = shareValues.length > 0 ? Math.min(...shareValues) : 0;
        const maxShare = shareValues.length > 0 ? Math.max(...shareValues) : 0;
        const perPersonLabel =
          minShare === maxShare
            ? formatPdfINR(minShare)
            : `${formatPdfINR(minShare)} - ${formatPdfINR(maxShare).replace('Rs. ', '')}`;
        return [
          exp.title,
          formatPdfINR(exp.amountPaise),
          getMemberName(exp.paidById),
          validSplits.map(getMemberName).join(', '),
          perPersonLabel,
          exp.isSettled ? 'Settled' : 'Pending',
        ];
      })
    : [['No expenses recorded', '-', '-', '-', '-', '-']];

  autoTable(doc, {
    startY: cursorY + 3,
    head: [['Description', 'Amount', 'Paid By', 'Split Between', 'Per Person', 'Status']],
    body: expenseRows,
    theme: 'grid',
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: { 1: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'center' } },
    margin: { left: 14, right: 14 },
  });

  // Member Balances
  cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Member Balances & Spending Breakdown', 14, cursorY);

  const balanceRows = fin.memberBalances.map((b) => [
    b.name,
    formatPdfINR(b.paidPaise),
    formatPdfINR(b.sharePaise),
    formatPdfINR(b.settledOutPaise - b.settledInPaise),
    formatPdfINR(b.netPaise),
    b.netPaise > 0 ? 'Gets back' : b.netPaise < 0 ? 'Owes' : 'Settled',
  ]);

  autoTable(doc, {
    startY: cursorY + 3,
    head: [['Member', 'Total Paid', 'Total Share', 'Settled Adj.', 'Net Balance', 'Status']],
    body: balanceRows,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'center' },
    },
    margin: { left: 14, right: 14 },
  });

  // 1. Direct Pairwise Breakdown (Matches App "Direct Pairwise" View)
  cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Who Owes Whom (Direct Pairwise Breakdown)', 14, cursorY);

  const pairwiseRows: string[][] = fin.pairwiseDetails.map((p) => {
    const breakdown = p.items
      .map((it) => `${it.title} (${it.direction === 'offset' ? '-' : '+'}${formatPdfINR(it.amountPaise)})`)
      .join(', ');
    return [`${p.fromName} owes ${p.toName}`, breakdown, formatPdfINR(p.amountPaise), 'Pending'];
  });
  state.settlements.forEach((s) => {
    pairwiseRows.push([
      `${getMemberName(s.fromId)} paid ${getMemberName(s.toId)}`,
      'Recorded settlement payment',
      formatPdfINR(s.amountPaise),
      'Settled',
    ]);
  });
  if (pairwiseRows.length === 0) {
    pairwiseRows.push(['All balances are settled!', '-', 'Rs. 0.00', 'Settled']);
  }

  autoTable(doc, {
    startY: cursorY + 3,
    head: [['Who Owes Whom', 'Expense-by-Expense Calculation', 'Net Amount', 'Status']],
    body: pairwiseRows,
    theme: 'grid',
    headStyles: { fillColor: [5, 150, 105], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
    columnStyles: { 2: { halign: 'right' }, 3: { halign: 'center' } },
    margin: { left: 14, right: 14 },
  });

  // 2. Simplified Minimum Transfers (Optional Reference)
  if (fin.transfers.length > 0) {
    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Simplified Minimum Transfers (Alternative)', 14, cursorY);

    const simplifiedRows = fin.transfers.map((t) => [
      `${t.fromName} owes ${t.toName}`,
      formatPdfINR(t.amountPaise),
      'Pending (Simplified)',
    ]);

    autoTable(doc, {
      startY: cursorY + 3,
      head: [['Settlement', 'Amount', 'Status']],
      body: simplifiedRows,
      theme: 'grid',
      headStyles: { fillColor: [71, 85, 105], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'center' } },
      margin: { left: 14, right: 14 },
    });
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`SplitLedger — Page ${p} of ${totalPages}`, 14, doc.internal.pageSize.getHeight() - 8);
  }

  const safeFilename = state.groupName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'group-expenses';
  doc.save(`${safeFilename}-report.pdf`);
}
