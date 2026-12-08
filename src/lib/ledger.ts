export interface Member {
  id: string;
  name: string;
}

export interface Expense {
  id: string;
  title: string;
  amountPaise: number;
  paidById: string;
  splitAmongIds: string[];
  settledMemberIds: string[]; // non-payer participants who settled their share on this expense
  isSettled: boolean;
  createdAt: string;
}

export interface Settlement {
  id: string;
  fromId: string;
  toId: string;
  amountPaise: number;
  settledAt: string;
}

export interface AppState {
  groupName: string;
  members: Member[];
  expenses: Expense[];
  settlements: Settlement[];
  filter: 'all' | 'pending' | 'settled';
}

export interface MemberPaidItem {
  expenseId: string;
  title: string;
  amountPaise: number;
  ownSharePaise: number;
  owedByOthersPaise: number;
  splitCount: number;
  createdAt: string;
  isSettled: boolean;
}

export interface MemberShareItem {
  expenseId: string;
  title: string;
  paidById: string;
  paidByName: string;
  totalAmountPaise: number;
  sharePaise: number;
  splitCount: number;
  isPayer: boolean;
  isShareSettled: boolean;
  createdAt: string;
}

export interface MemberBalance {
  id: string;
  name: string;
  paidPaise: number;
  sharePaise: number;
  rawNetPaise: number; // paidPaise - sharePaise
  settledOutPaise: number; // settlements paid by this member
  settledInPaise: number; // settlements received by this member
  netPaise: number; // remaining net balance
  paidItems: MemberPaidItem[];
  shareItems: MemberShareItem[];
}

export interface Transfer {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amountPaise: number;
}

export interface PairwiseDetail {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amountPaise: number;
  items: {
    expenseId: string;
    title: string;
    direction: 'owes' | 'offset';
    amountPaise: number;
  }[];
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function formatINR(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const absRupees = Math.abs(paise) / 100;
  return `${sign}₹${absRupees.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPdfINR(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const absRupees = Math.abs(paise) / 100;
  return `${sign}Rs. ${absRupees.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function computeShares(amountPaise: number, memberIds: string[]): Record<string, number> {
  const n = memberIds.length;
  if (n === 0) return {};
  const base = Math.floor(amountPaise / n);
  const remainder = amountPaise % n;
  const map: Record<string, number> = {};
  memberIds.forEach((id, idx) => {
    map[id] = base + (idx < remainder ? 1 : 0);
  });
  return map;
}

export function getDefaultState(): AppState {
  return {
    groupName: 'New Group',
    members: [],
    expenses: [],
    settlements: [],
    filter: 'all',
  };
}

export function computeFinancials(state: AppState) {
  const nameMap: Record<string, string> = {};
  const stats: Record<string, MemberBalance> = {};

  state.members.forEach((m) => {
    nameMap[m.id] = m.name;
    stats[m.id] = {
      id: m.id,
      name: m.name,
      paidPaise: 0,
      sharePaise: 0,
      rawNetPaise: 0,
      settledOutPaise: 0,
      settledInPaise: 0,
      netPaise: 0,
      paidItems: [],
      shareItems: [],
    };
  });

  let totalSpendPaise = 0;
  let settledExpensesCount = 0;

  // Pairwise debt matrix: pairDebt[fromId][toId] = paise
  const pairDebt: Record<string, Record<string, { amountPaise: number; items: PairwiseDetail['items'] }>> = {};
  const ensurePair = (a: string, b: string) => {
    if (!pairDebt[a]) pairDebt[a] = {};
    if (!pairDebt[a][b]) pairDebt[a][b] = { amountPaise: 0, items: [] };
    return pairDebt[a][b];
  };

  state.expenses.forEach((exp) => {
    totalSpendPaise += exp.amountPaise;
    if (exp.isSettled) settledExpensesCount += 1;

    const validParticipants = exp.splitAmongIds.filter((id) => Boolean(stats[id]));
    const shares = computeShares(exp.amountPaise, validParticipants);
    const settledSet = new Set(exp.settledMemberIds || []);

    if (stats[exp.paidById]) {
      const ownShare = shares[exp.paidById] || 0;
      stats[exp.paidById].paidPaise += exp.amountPaise;
      stats[exp.paidById].paidItems.push({
        expenseId: exp.id,
        title: exp.title,
        amountPaise: exp.amountPaise,
        ownSharePaise: ownShare,
        owedByOthersPaise: exp.amountPaise - ownShare,
        splitCount: validParticipants.length,
        createdAt: exp.createdAt,
        isSettled: exp.isSettled,
      });
    }

    validParticipants.forEach((pid) => {
      const share = shares[pid] || 0;
      const isPayer = pid === exp.paidById;
      const isShareSettled = !isPayer && (exp.isSettled || settledSet.has(pid));

      stats[pid].sharePaise += share;
      stats[pid].shareItems.push({
        expenseId: exp.id,
        title: exp.title,
        paidById: exp.paidById,
        paidByName: nameMap[exp.paidById] || 'Unknown',
        totalAmountPaise: exp.amountPaise,
        sharePaise: share,
        splitCount: validParticipants.length,
        isPayer,
        isShareSettled,
        createdAt: exp.createdAt,
      });

      if (!isPayer && share > 0) {
        if (isShareSettled) {
          stats[pid].settledOutPaise += share;
          if (stats[exp.paidById]) {
            stats[exp.paidById].settledInPaise += share;
          }
        } else if (stats[exp.paidById]) {
          const entry = ensurePair(pid, exp.paidById);
          entry.amountPaise += share;
          entry.items.push({
            expenseId: exp.id,
            title: exp.title,
            direction: 'owes',
            amountPaise: share,
          });
        }
      }
    });
  });

  state.settlements.forEach((s) => {
    if (stats[s.fromId]) stats[s.fromId].settledOutPaise += s.amountPaise;
    if (stats[s.toId]) stats[s.toId].settledInPaise += s.amountPaise;
    if (s.amountPaise > 0) {
      const revEntry = ensurePair(s.toId, s.fromId);
      revEntry.amountPaise += s.amountPaise;
      revEntry.items.push({
        expenseId: s.id,
        title: 'Recorded settlement payment',
        direction: 'owes',
        amountPaise: s.amountPaise,
      });
    }
  });

  const memberBalances = state.members.map((m) => {
    const b = stats[m.id];
    b.rawNetPaise = b.paidPaise - b.sharePaise;
    b.netPaise = b.rawNetPaise + b.settledOutPaise - b.settledInPaise;
    return b;
  });

  // Simplified minimum cash-flow transfers
  const debtors = memberBalances
    .filter((b) => b.netPaise < 0)
    .map((b) => ({ id: b.id, name: b.name, amount: -b.netPaise }))
    .sort((a, b) => b.amount - a.amount);

  const creditors = memberBalances
    .filter((b) => b.netPaise > 0)
    .map((b) => ({ id: b.id, name: b.name, amount: b.netPaise }))
    .sort((a, b) => b.amount - a.amount);

  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const amt = Math.min(d.amount, c.amount);
    if (amt > 0) {
      transfers.push({
        fromId: d.id,
        fromName: d.name,
        toId: c.id,
        toName: c.name,
        amountPaise: amt,
      });
    }
    d.amount -= amt;
    c.amount -= amt;
    if (d.amount === 0) i += 1;
    if (c.amount === 0) j += 1;
  }

  // Direct pairwise breakdown (netted per pair only, without cross-creditor simplification)
  const pairwiseDetails: PairwiseDetail[] = [];
  const ids = state.members.map((m) => m.id);
  for (let aIdx = 0; aIdx < ids.length; aIdx += 1) {
    for (let bIdx = aIdx + 1; bIdx < ids.length; bIdx += 1) {
      const a = ids[aIdx];
      const b = ids[bIdx];
      const aToB = pairDebt[a]?.[b]?.amountPaise || 0;
      const bToA = pairDebt[b]?.[a]?.amountPaise || 0;
      const net = aToB - bToA;
      if (net === 0) continue;
      const fromId = net > 0 ? a : b;
      const toId = net > 0 ? b : a;
      const owesItems = (pairDebt[fromId]?.[toId]?.items || []).map((it) => ({ ...it }));
      const offsetItems = (pairDebt[toId]?.[fromId]?.items || []).map((it) => ({
        ...it,
        direction: 'offset' as const,
      }));
      pairwiseDetails.push({
        fromId,
        fromName: nameMap[fromId] || 'Unknown',
        toId,
        toName: nameMap[toId] || 'Unknown',
        amountPaise: Math.abs(net),
        items: [...owesItems, ...offsetItems],
      });
    }
  }
  pairwiseDetails.sort((a, b) => b.amountPaise - a.amountPaise);

  const pendingAmountPaise = transfers.reduce((acc, t) => acc + t.amountPaise, 0);

  return {
    totalSpendPaise,
    settledExpensesCount,
    memberBalances,
    transfers,
    pairwiseDetails,
    pendingAmountPaise,
  };
}
