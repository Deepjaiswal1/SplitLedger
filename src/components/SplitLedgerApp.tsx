'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Show, SignInButton, UserButton, useUser } from '@clerk/nextjs';
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  FileDown,
  FolderPlus,
  Handshake,
  IndianRupee,
  Info,
  ListChecks,
  LogIn,
  Pencil,
  Plus,
  PlusCircle,
  Receipt,
  RotateCcw,
  Save,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppState,
  Expense,
  Member,
  MemberBalance,
  computeFinancials,
  computeShares,
  formatINR,
  getDefaultState,
  uid,
} from '@/lib/ledger';
import { exportGroupExpensesPdf } from '@/lib/pdfExport';

const STORAGE_KEY = 'splitledger_nextjs_v4';

interface SavedLedgerDoc extends AppState {
  ledgerId: string;
  updatedAt?: string;
}

export default function SplitLedgerApp() {
  const { isSignedIn, isLoaded, user } = useUser();
  const [ledgerId, setLedgerId] = useState<string>(() => uid('ldg'));
  const [state, setState] = useState<AppState>(getDefaultState);
  const [savedLedgers, setSavedLedgers] = useState<SavedLedgerDoc[]>([]);
  const [savingToDb, setSavingToDb] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  // Expense Form State
  const [editingId, setEditingId] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [amountInput, setAmountInput] = useState<string>('');
  const [paidById, setPaidById] = useState<string>('');
  const [splitAmongIds, setSplitAmongIds] = useState<string[]>([]);
  const [formErrors, setFormErrors] = useState<{
    title?: string;
    amount?: string;
    paidBy?: string;
    split?: string;
  }>({});

  // UI View State
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null);
  const [settlementView, setSettlementView] = useState<'simplified' | 'pairwise'>('pairwise');
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [modalGroupName, setModalGroupName] = useState('');
  const [modalDraftMembers, setModalDraftMembers] = useState<Member[]>([]);
  const [modalMemberCount, setModalMemberCount] = useState('2');
  const [modalError, setModalError] = useState('');
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 2800);
  }, []);

  // Load local draft on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { ledgerId?: string; state?: AppState };
        if (parsed?.state && Array.isArray(parsed.state.members) && Array.isArray(parsed.state.expenses)) {
          if (parsed.ledgerId) setLedgerId(parsed.ledgerId);
          setState(parsed.state);
          setSplitAmongIds([]);
          if (parsed.state.members[0]) setPaidById(parsed.state.members[0].id);
          setHydrated(true);
          return;
        }
      }
    } catch {
      // Ignore storage errors
    }
    const def = getDefaultState();
    setSplitAmongIds([]);
    setHydrated(true);
  }, []);

  // Persist local draft
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ledgerId, state }));
    } catch {
      // Ignore storage errors
    }
  }, [ledgerId, state, hydrated]);

  // Fetch saved ledgers from MongoDB Atlas when signed in
  const fetchSavedLedgers = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;
    try {
      const res = await fetch('/api/ledgers');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.ledgers)) {
        setSavedLedgers(data.ledgers);
      }
    } catch {
      // Ignore transient errors
    }
  }, [isLoaded, isSignedIn]);

  useEffect(() => {
    fetchSavedLedgers();
  }, [fetchSavedLedgers]);

  const handleSaveToDb = async () => {
    if (!isSignedIn) {
      showToast('Please sign in first to save to NeonDB.', 'info');
      return;
    }
    setSavingToDb(true);
    try {
      const res = await fetch('/api/ledgers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ledgerId,
          groupName: state.groupName,
          members: state.members,
          expenses: state.expenses,
          settlements: state.settlements,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save');
      }
      setLastSavedAt(data.updatedAt || new Date().toISOString());
      await fetchSavedLedgers();
      showToast(`Saved "${state.groupName}" to NeonDB`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSavingToDb(false);
    }
  };

  const handleCreateNewRecord = () => {
    const newId = uid('ldg');
    setLedgerId(newId);
    setState({
      groupName: `New Group (${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})`,
      members: [],
      expenses: [],
      settlements: [],
      filter: 'all',
    });
    setLastSavedAt(null);
    resetExpenseForm();
    showToast('Started a new record — previous saved records remain untouched', 'info');
  };

  const handleLoadSavedLedger = (doc: SavedLedgerDoc) => {
    setLedgerId(doc.ledgerId);
    setState({
      groupName: doc.groupName,
      members: doc.members,
      expenses: doc.expenses,
      settlements: doc.settlements || [],
      filter: 'all',
    });
    setSplitAmongIds([]);
    if (doc.members[0]) setPaidById(doc.members[0].id);
    setLastSavedAt(doc.updatedAt || null);
    showToast(`Loaded "${doc.groupName}"`, 'info');
  };

  const fin = useMemo(() => computeFinancials(state), [state]);
  const getMemberName = (id: string) => state.members.find((m) => m.id === id)?.name || 'Unknown';

  const liveSplit = useMemo(() => {
    const val = parseFloat(amountInput);
    if (!Number.isFinite(val) || val <= 0 || splitAmongIds.length === 0) return null;
    const totalPaise = Math.round(val * 100);
    const n = splitAmongIds.length;
    const base = Math.floor(totalPaise / n);
    const rem = totalPaise % n;
    return { totalPaise, n, base, rem };
  }, [amountInput, splitAmongIds]);

  const resetExpenseForm = () => {
    setEditingId('');
    setTitle('');
    setAmountInput('');
    setPaidById(state.members[0]?.id || '');
    setSplitAmongIds([]);
    setFormErrors({});
  };

  const handleExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: typeof formErrors = {};
    const cleanTitle = title.trim();
    const amountNum = parseFloat(amountInput);

    if (!cleanTitle) errs.title = 'Please enter an expense description.';
    if (!Number.isFinite(amountNum) || amountNum <= 0) errs.amount = 'Enter a valid amount greater than ₹0.';
    if (!paidById || !state.members.some((m) => m.id === paidById)) errs.paidBy = 'Select who paid.';
    if (splitAmongIds.length === 0) errs.split = 'Select at least one member to split among.';

    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    const amountPaise = Math.round(amountNum * 100);

    if (editingId) {
      setState((prev) => ({
        ...prev,
        expenses: prev.expenses.map((exp) =>
          exp.id === editingId
            ? { ...exp, title: cleanTitle, amountPaise, paidById, splitAmongIds: [...splitAmongIds] }
            : exp
        ),
      }));
      showToast(`Updated "${cleanTitle}"`);
    } else {
      const newExp: Expense = {
        id: uid('exp'),
        title: cleanTitle,
        amountPaise,
        paidById,
        splitAmongIds: [...splitAmongIds],
        settledMemberIds: [],
        isSettled: false,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({ ...prev, expenses: [newExp, ...prev.expenses] }));
      showToast(`Added "${cleanTitle}" (${formatINR(amountPaise)})`);
    }

    resetExpenseForm();
  };

  const handleEditExpense = (exp: Expense) => {
    setEditingId(exp.id);
    setTitle(exp.title);
    setAmountInput((exp.amountPaise / 100).toFixed(2));
    setPaidById(exp.paidById);
    setSplitAmongIds([...exp.splitAmongIds]);
    setFormErrors({});
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteExpense = (exp: Expense) => {
    setConfirmDialog({
      title: 'Delete Expense',
      message: `Are you sure you want to delete "${exp.title}" (${formatINR(exp.amountPaise)})?`,
      confirmLabel: 'Delete',
      onConfirm: () => {
        setState((prev) => ({
          ...prev,
          expenses: prev.expenses.filter((x) => x.id !== exp.id),
        }));
        if (editingId === exp.id) resetExpenseForm();
        setConfirmDialog(null);
        showToast('Expense deleted', 'info');
      },
    });
  };

  const toggleExpenseSettled = (expId: string) => {
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.map((exp) =>
        exp.id === expId
          ? {
              ...exp,
              isSettled: !exp.isSettled,
              settledMemberIds: !exp.isSettled ? exp.splitAmongIds.filter((id) => id !== exp.paidById) : [],
            }
          : exp
      ),
    }));
  };

  const toggleParticipantShareSettled = (expId: string, memberId: string) => {
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.map((exp) => {
        if (exp.id !== expId || memberId === exp.paidById) return exp;
        const current = new Set(exp.settledMemberIds || []);
        if (exp.isSettled) {
          exp.splitAmongIds.forEach((id) => {
            if (id !== exp.paidById && id !== memberId) current.add(id);
          });
          return { ...exp, isSettled: false, settledMemberIds: Array.from(current) };
        }
        if (current.has(memberId)) current.delete(memberId);
        else current.add(memberId);
        const nonPayers = exp.splitAmongIds.filter((id) => id !== exp.paidById);
        const allDone = nonPayers.length > 0 && nonPayers.every((id) => current.has(id));
        return { ...exp, isSettled: allDone, settledMemberIds: Array.from(current) };
      }),
    }));
  };

  const openGroupModal = (focusNew = false) => {
    setModalGroupName(state.groupName);
    const draft = state.members.map((m) => ({ ...m }));
    if (draft.length === 0) {
      draft.push({ id: uid('m'), name: '' }, { id: uid('m'), name: '' });
    } else if (focusNew) {
      draft.push({ id: uid('m'), name: '' });
    }
    setModalDraftMembers(draft);
    setModalMemberCount(String(Math.max(2, draft.length)));
    setModalError('');
    setGroupModalOpen(true);
  };

  const applyMemberCount = () => {
    const count = parseInt(modalMemberCount, 10);
    if (!Number.isFinite(count) || count < 2 || count > 30) {
      setModalError('Group size must be between 2 and 30 members.');
      return;
    }
    setModalError('');
    setModalDraftMembers((prev) => {
      const next = [...prev];
      while (next.length < count) next.push({ id: uid('m'), name: '' });
      return next.slice(0, count);
    });
  };

  const saveGroupModal = () => {
    const groupName = modalGroupName.trim() || 'Group Expenses';
    const cleaned = modalDraftMembers.map((m) => ({ id: m.id, name: m.name.trim() }));
    if (cleaned.length < 2) {
      setModalError('At least 2 members are required.');
      return;
    }
    if (cleaned.some((m) => !m.name)) {
      setModalError('Member names cannot be empty.');
      return;
    }
    const seen = new Set<string>();
    for (const m of cleaned) {
      const lower = m.name.toLowerCase();
      if (seen.has(lower)) {
        setModalError(`Duplicate member name "${m.name}" is not allowed.`);
        return;
      }
      seen.add(lower);
    }

    const keptIds = new Set(cleaned.map((m) => m.id));
    const removedIds = state.members.filter((m) => !keptIds.has(m.id)).map((m) => m.id);
    const hasOrphaned = removedIds.some((rid) =>
      state.expenses.some((e) => e.paidById === rid || e.splitAmongIds.includes(rid))
    );

    const commit = () => {
      setState((prev) => ({
        ...prev,
        groupName,
        members: cleaned,
        expenses:
          removedIds.length > 0
            ? prev.expenses
                .filter((e) => keptIds.has(e.paidById))
                .map((e) => ({
                  ...e,
                  splitAmongIds: e.splitAmongIds.filter((id) => keptIds.has(id)),
                  settledMemberIds: (e.settledMemberIds || []).filter((id) => keptIds.has(id)),
                }))
                .filter((e) => e.splitAmongIds.length > 0)
            : prev.expenses,
        settlements:
          removedIds.length > 0
            ? prev.settlements.filter((s) => keptIds.has(s.fromId) && keptIds.has(s.toId))
            : prev.settlements,
      }));
      if (!paidById || !keptIds.has(paidById)) {
        setPaidById(cleaned[0]?.id || '');
      }
      setSplitAmongIds([]);
      setGroupModalOpen(false);
      setConfirmDialog(null);
      showToast('Group updated');
    };

    if (hasOrphaned) {
      setConfirmDialog({
        title: 'Remove Members with Expenses?',
        message: 'Removed members are part of existing expenses. Saving will update or remove those expenses.',
        confirmLabel: 'Remove & Update',
        onConfirm: commit,
      });
    } else {
      commit();
    }
  };

  const filteredExpenses = state.expenses.filter((exp) => {
    if (state.filter === 'settled') return exp.isSettled;
    if (state.filter === 'pending') return !exp.isSettled;
    return true;
  });

  const avgPerMember = state.members.length > 0 ? Math.round(fin.totalSpendPaise / state.members.length) : 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">SplitLedger</h1>
                <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-100 truncate max-w-[180px]">
                  {state.groupName}
                </span>
              </div>
              <p className="text-xs text-slate-500 hidden sm:block">Clerk Auth &amp; NeonDB Edition</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Show when="signed-in">
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-xs font-semibold text-slate-700 truncate max-w-[130px]">
                  {user?.fullName || user?.firstName || user?.primaryEmailAddress?.emailAddress || 'Account'}
                </span>
                <UserButton />
              </div>
            </Show>
            <Show when="signed-out">
              <SignInButton mode="modal">
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50"
                >
                  <LogIn className="w-4 h-4 text-indigo-600" />
                  <span>Sign In</span>
                </button>
              </SignInButton>
            </Show>

            <button
              type="button"
              onClick={handleSaveToDb}
              disabled={savingToDb}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{savingToDb ? 'Saving...' : 'Save Record'}</span>
            </button>

            <button
              type="button"
              onClick={() => openGroupModal(false)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50"
            >
              <Users className="w-4 h-4 text-indigo-600" />
              <span>Group Setup</span>
            </button>

            <button
              type="button"
              onClick={() => {
                exportGroupExpensesPdf(state);
                showToast('PDF report downloaded');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm"
            >
              <FileDown className="w-4 h-4" />
              <span className="hidden sm:inline">Export to PDF</span>
              <span className="sm:hidden">PDF</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Saved Records / NeonDB Bar */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 no-print">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Saved Records ({savedLedgers.length})
                </p>
                <p className="text-xs text-slate-500">
                  {isSignedIn
                    ? lastSavedAt
                      ? `Last saved to NeonDB at ${new Date(lastSavedAt).toLocaleTimeString('en-IN')}`
                      : 'Click "Save Record" to persist this ledger to NeonDB'
                    : 'Sign in to sync & keep all your past records in NeonDB'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {savedLedgers.length > 0 && (
                <select
                  value={ledgerId}
                  onChange={(e) => {
                    const doc = savedLedgers.find((d) => d.ledgerId === e.target.value);
                    if (doc) handleLoadSavedLedger(doc);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white max-w-[220px]"
                >
                  {!savedLedgers.some((d) => d.ledgerId === ledgerId) && (
                    <option value={ledgerId}>Current Unsaved: {state.groupName}</option>
                  )}
                  {savedLedgers.map((doc) => (
                    <option key={doc.ledgerId} value={doc.ledgerId}>
                      {doc.groupName} ({doc.expenses.length} exp)
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={handleCreateNewRecord}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>New Record</span>
              </button>
            </div>
          </div>
        </section>

        {/* Group Banner */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900">{state.groupName}</h2>
                <button
                  type="button"
                  onClick={() => openGroupModal(false)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 px-2 py-0.5 rounded-md hover:bg-indigo-50 no-print"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Group</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {state.members.length === 0 ? (
                  <span className="text-xs text-slate-500">
                    No members added yet — click <strong>Group Setup</strong> or <strong>Add Member</strong> to create your group.
                  </span>
                ) : (
                  state.members.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setExpandedMemberId(expandedMemberId === m.id ? null : m.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                      expandedMemberId === m.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center ${
                        expandedMemberId === m.id ? 'bg-white text-indigo-600' : 'bg-indigo-600 text-white'
                      }`}
                    >
                      {m.name.slice(0, 2).toUpperCase()}
                    </span>
                    <span>{m.name}</span>
                  </button>
                ))
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-center no-print">
              <button
                type="button"
                onClick={() => openGroupModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add Member</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setConfirmDialog({
                    title: 'Clear Current Expenses',
                    message: 'Clear expenses in this active view? Previously saved records in NeonDB remain safe.',
                    confirmLabel: 'Clear Current',
                    onConfirm: () => {
                      setState((prev) => ({ ...prev, expenses: [], settlements: [] }));
                      resetExpenseForm();
                      setConfirmDialog(null);
                      showToast('Current expenses cleared', 'info');
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        </section>

        {/* KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">Total Spending</span>
              <span className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <IndianRupee className="w-4 h-4" />
              </span>
            </div>
            <p className="mt-2 text-xl sm:text-2xl font-bold tabular-nums">{formatINR(fin.totalSpendPaise)}</p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">{formatINR(avgPerMember)} avg / member</p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">Expenses</span>
              <span className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                <Receipt className="w-4 h-4" />
              </span>
            </div>
            <p className="mt-2 text-xl sm:text-2xl font-bold tabular-nums">{state.expenses.length}</p>
            <p className="mt-0.5 text-xs text-slate-500">{fin.settledExpensesCount} settled in ledger</p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">Group Size</span>
              <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </span>
            </div>
            <p className="mt-2 text-xl sm:text-2xl font-bold tabular-nums">{state.members.length}</p>
            <p className="mt-0.5 text-xs text-slate-500">Active participants</p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">Pending Transfers</span>
              <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                <ArrowLeftRight className="w-4 h-4" />
              </span>
            </div>
            <p className="mt-2 text-xl sm:text-2xl font-bold tabular-nums">{fin.transfers.length}</p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">{formatINR(fin.pendingAmountPaise)} to settle</p>
          </div>
        </section>

        {/* Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column */}
          <div className="lg:col-span-5 space-y-6 no-print">
            {/* Add/Edit Expense Form */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <PlusCircle className="w-4 h-4" />
                  </div>
                  <h3 className="text-base font-bold">{editingId ? 'Edit Expense' : 'Add Expense'}</h3>
                </div>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetExpenseForm}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800 px-2.5 py-1 rounded-md bg-slate-100"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <form onSubmit={handleExpenseSubmit} className="space-y-4" noValidate>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1.5">
                    Expense Description
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setFormErrors((p) => ({ ...p, title: undefined }));
                    }}
                    placeholder="e.g., Dinner, Cab Ride, Groceries"
                    maxLength={80}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                  {formErrors.title && <p className="mt-1 text-xs text-rose-600 font-medium">{formErrors.title}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1.5">
                      Amount Spent (₹)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 font-semibold text-sm">₹</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={amountInput}
                        onChange={(e) => {
                          setAmountInput(e.target.value);
                          setFormErrors((p) => ({ ...p, amount: undefined }));
                        }}
                        placeholder="0.00"
                        className="w-full pl-8 pr-3.5 py-2.5 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                    </div>
                    {formErrors.amount && <p className="mt-1 text-xs text-rose-600 font-medium">{formErrors.amount}</p>}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1.5">
                      Paid By
                    </label>
                    <select
                      value={paidById}
                      onChange={(e) => setPaidById(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    >
                      {state.members.length === 0 ? (
                        <option value="">Add members first</option>
                      ) : (
                        state.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide">
                      Split Among
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSplitAmongIds(state.members.map((m) => m.id));
                          setFormErrors((p) => ({ ...p, split: undefined }));
                        }}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                      >
                        Select All
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => setSplitAmongIds([])}
                        className="text-xs font-medium text-slate-500 hover:text-slate-700"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {state.members.map((m) => {
                      const active = splitAmongIds.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSplitAmongIds((prev) =>
                              prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                            );
                            setFormErrors((p) => ({ ...p, split: undefined }));
                          }}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
                          }`}
                        >
                          {m.name}
                        </button>
                      );
                    })}
                  </div>
                  {formErrors.split && <p className="mt-1.5 text-xs text-rose-600 font-medium">{formErrors.split}</p>}
                </div>

                <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-indigo-900">Automatic Equal Split</span>
                    <span className="text-sm font-bold text-indigo-700 tabular-nums">
                      {liveSplit ? `${formatINR(liveSplit.base)} / person` : '₹0.00 / person'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-indigo-700/80">
                    {!liveSplit
                      ? 'Enter an amount and select members to see the split.'
                      : liveSplit.rem === 0
                      ? `Split equally across ${liveSplit.n} member${liveSplit.n > 1 ? 's' : ''} (${formatINR(liveSplit.totalPaise)} total).`
                      : `${liveSplit.rem} member${liveSplit.rem > 1 ? 's' : ''} at ${formatINR(liveSplit.base + 1)} and ${
                          liveSplit.n - liveSplit.rem
                        } at ${formatINR(liveSplit.base)} to match ${formatINR(liveSplit.totalPaise)} exactly.`}
                  </p>
                </div>

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>{editingId ? 'Save Changes' : 'Add Expense'}</span>
                </button>
              </form>
            </section>

            {/* Who Owes Whom */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <Handshake className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold">Who Owes Whom</h3>
                    <p className="text-xs text-slate-500">
                      {settlementView === 'simplified'
                        ? 'Minimum transfers across group'
                        : 'Direct expense-by-expense pairwise debts'}
                    </p>
                  </div>
                </div>

                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setSettlementView('pairwise')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                      settlementView === 'pairwise' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Direct Pairwise
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettlementView('simplified')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                      settlementView === 'simplified' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Simplified
                  </button>
                </div>
              </div>

              {settlementView === 'simplified' ? (
                <div className="space-y-2.5">
                  {fin.transfers.length === 0 ? (
                    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-4 text-center">
                      <p className="text-sm font-semibold text-emerald-800">All settled up!</p>
                      <p className="text-xs text-emerald-700/80 mt-0.5">No pending balances between members.</p>
                    </div>
                  ) : (
                    fin.transfers.map((t, idx) => (
                      <div
                        key={`${t.fromId}_${t.toId}_${idx}`}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/60"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                            <ArrowRight className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="text-sm text-slate-800">
                              <span className="font-semibold text-slate-900">{t.fromName}</span>
                              <span className="text-slate-500"> owes </span>
                              <span className="font-semibold text-slate-900">{t.toName}</span>
                            </p>
                            <p className="text-sm font-bold text-indigo-600 tabular-nums">{formatINR(t.amountPaise)}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setState((prev) => ({
                              ...prev,
                              settlements: [
                                {
                                  id: uid('stl'),
                                  fromId: t.fromId,
                                  toId: t.toId,
                                  amountPaise: t.amountPaise,
                                  settledAt: new Date().toISOString(),
                                },
                                ...prev.settlements,
                              ],
                            }));
                            showToast(`Recorded ${t.fromName} paid ${t.toName} ${formatINR(t.amountPaise)}`);
                          }}
                          className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Mark Settled</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {fin.pairwiseDetails.length === 0 ? (
                    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-4 text-center">
                      <p className="text-sm font-semibold text-emerald-800">No direct pairwise balances!</p>
                    </div>
                  ) : (
                    fin.pairwiseDetails.map((p) => (
                      <div key={`${p.fromId}_${p.toId}`} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <p className="text-sm text-slate-800">
                              <span className="font-semibold text-slate-900">{p.fromName}</span>
                              <span className="text-slate-500"> owes </span>
                              <span className="font-semibold text-slate-900">{p.toName}</span>
                            </p>
                            <span className="text-sm font-bold text-indigo-600 tabular-nums">{formatINR(p.amountPaise)}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setState((prev) => ({
                                ...prev,
                                settlements: [
                                  {
                                    id: uid('stl'),
                                    fromId: p.fromId,
                                    toId: p.toId,
                                    amountPaise: p.amountPaise,
                                    settledAt: new Date().toISOString(),
                                  },
                                  ...prev.settlements,
                                ],
                              }));
                              showToast(`Recorded ${p.fromName} paid ${p.toName} ${formatINR(p.amountPaise)}`);
                            }}
                            className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Mark Settled</span>
                          </button>
                        </div>
                        <div className="space-y-1 pl-2 border-l-2 border-indigo-200">
                          {p.items.map((it, i) => (
                            <div key={`${it.expenseId}_${i}`} className="flex items-center justify-between text-xs text-slate-600">
                              <span className="truncate pr-2">
                                {it.title} {it.direction === 'offset' ? `(offset paid by ${p.fromName})` : ''}
                              </span>
                              <span
                                className={`tabular-nums font-medium ${
                                  it.direction === 'offset' ? 'text-emerald-700' : 'text-rose-600'
                                }`}
                              >
                                {it.direction === 'offset' ? '-' : '+'}
                                {formatINR(it.amountPaise)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {state.settlements.length > 0 && (
                <div className="mt-5 pt-4 border-t border-slate-100">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Recorded Settlements</h4>
                    <button
                      type="button"
                      onClick={() => {
                        setState((prev) => ({ ...prev, settlements: [] }));
                        showToast('Settlement history cleared', 'info');
                      }}
                      className="text-xs text-slate-400 hover:text-rose-600"
                    >
                      Clear History
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {state.settlements.map((s) => (
                      <div key={s.id} className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 text-xs">
                        <span className="text-slate-600">
                          <strong className="text-slate-800">{getMemberName(s.fromId)}</strong> paid{' '}
                          <strong className="text-slate-800">{getMemberName(s.toId)}</strong>{' '}
                          <strong className="text-emerald-700 tabular-nums">{formatINR(s.amountPaise)}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setState((prev) => ({
                              ...prev,
                              settlements: prev.settlements.filter((x) => x.id !== s.id),
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600 font-medium"
                        >
                          Undo
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Right Column */}
          <div className="lg:col-span-7 space-y-6">
            {/* Member Balances with Expandable Per-Member Audit */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                    <BarChart3 className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold">Member Balances &amp; Spending Audit</h3>
                    <p className="text-xs text-slate-500">Click any member row to inspect every expense they paid or owe</p>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      <th className="py-3 px-4 sm:px-5">Member</th>
                      <th className="py-3 px-3 text-right">Total Paid</th>
                      <th className="py-3 px-3 text-right">Total Share</th>
                      <th className="py-3 px-4 sm:px-5 text-right">Net Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {fin.memberBalances.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-10 px-4 text-center text-sm text-slate-500">
                          No members yet. Click <strong>Group Setup</strong> or <strong>Add Member</strong> above to get started.
                        </td>
                      </tr>
                    ) : (
                      fin.memberBalances.map((b: MemberBalance) => {
                      const isExpanded = expandedMemberId === b.id;
                      return (
                        <React.Fragment key={b.id}>
                          <tr
                            onClick={() => setExpandedMemberId(isExpanded ? null : b.id)}
                            className={`cursor-pointer transition-colors ${
                              isExpanded ? 'bg-indigo-50/50' : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <td className="py-3 px-4 sm:px-5 font-semibold text-slate-900">
                              <div className="flex items-center gap-2">
                                {isExpanded ? (
                                  <ChevronUp className="w-4 h-4 text-indigo-600 shrink-0" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                                )}
                                <span>{b.name}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right text-slate-700 tabular-nums">{formatINR(b.paidPaise)}</td>
                            <td className="py-3 px-3 text-right text-slate-700 tabular-nums">{formatINR(b.sharePaise)}</td>
                            <td className="py-3 px-4 sm:px-5 text-right">
                              {b.netPaise > 0 ? (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/70 tabular-nums">
                                  +{formatINR(b.netPaise)} (Gets back)
                                </span>
                              ) : b.netPaise < 0 ? (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200/70 tabular-nums">
                                  {formatINR(b.netPaise)} (Owes)
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 tabular-nums">
                                  ₹0.00 (Settled)
                                </span>
                              )}
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-slate-50/90">
                              <td colSpan={4} className="px-4 sm:px-6 py-4 border-t border-indigo-100">
                                <div className="space-y-4">
                                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-xs">
                                    <span className="font-semibold text-slate-700">
                                      {b.name}&apos;s Balance Formula:
                                    </span>
                                    <span className="tabular-nums text-slate-700">
                                      Paid <strong>{formatINR(b.paidPaise)}</strong> &minus; Share{' '}
                                      <strong>{formatINR(b.sharePaise)}</strong>
                                      {b.settledOutPaise - b.settledInPaise !== 0 && (
                                        <>
                                          {' '}
                                          + Settled Adj.{' '}
                                          <strong>{formatINR(b.settledOutPaise - b.settledInPaise)}</strong>
                                        </>
                                      )}{' '}
                                      ={' '}
                                      <strong
                                        className={
                                          b.netPaise > 0
                                            ? 'text-emerald-700'
                                            : b.netPaise < 0
                                            ? 'text-rose-700'
                                            : 'text-slate-700'
                                        }
                                      >
                                        {b.netPaise > 0 ? `+${formatINR(b.netPaise)}` : formatINR(b.netPaise)}
                                      </strong>
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                                      <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                                        Expenses Paid by {b.name} ({b.paidItems.length})
                                      </h4>
                                      {b.paidItems.length === 0 ? (
                                        <p className="text-xs text-slate-400">Did not pay for any expense.</p>
                                      ) : (
                                        <ul className="space-y-2 text-xs">
                                          {b.paidItems.map((it) => (
                                            <li key={it.expenseId} className="flex items-start justify-between gap-2 pb-1.5 border-b border-slate-100 last:border-0 last:pb-0">
                                              <div>
                                                <p className="font-semibold text-slate-800">{it.title}</p>
                                                <p className="text-slate-500">
                                                  Own share: {formatINR(it.ownSharePaise)} &bull; Others owe:{' '}
                                                  {formatINR(it.owedByOthersPaise)}
                                                </p>
                                              </div>
                                              <span className="font-bold text-emerald-700 tabular-nums">
                                                {formatINR(it.amountPaise)}
                                              </span>
                                            </li>
                                          ))}
                                        </ul>
                                      )}
                                    </div>

                                    <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                                      <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                                        {b.name}&apos;s Share in Expenses ({b.shareItems.length})
                                      </h4>
                                      {b.shareItems.length === 0 ? (
                                        <p className="text-xs text-slate-400">Not included in any expense split.</p>
                                      ) : (
                                        <ul className="space-y-2 text-xs">
                                          {b.shareItems.map((it) => (
                                            <li key={it.expenseId} className="flex items-start justify-between gap-2 pb-1.5 border-b border-slate-100 last:border-0 last:pb-0">
                                              <div>
                                                <p className="font-semibold text-slate-800">{it.title}</p>
                                                <p className="text-slate-500">
                                                  Paid by {it.paidByName} ({formatINR(it.totalAmountPaise)} / {it.splitCount})
                                                  {it.isShareSettled ? ' • Settled' : ''}
                                                </p>
                                              </div>
                                              <span className="font-bold text-slate-800 tabular-nums">
                                                {formatINR(it.sharePaise)}
                                              </span>
                                            </li>
                                          ))}
                                        </ul>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Expense Ledger */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <ListChecks className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold">Expense Ledger</h3>
                    <p className="text-xs text-slate-500">Exact per-person shares, individual paid toggles, edit &amp; delete</p>
                  </div>
                </div>

                <select
                  value={state.filter}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      filter: e.target.value as AppState['filter'],
                    }))
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white no-print"
                >
                  <option value="all">All Expenses</option>
                  <option value="pending">Pending Only</option>
                  <option value="settled">Settled Only</option>
                </select>
              </div>

              <div className="divide-y divide-slate-100">
                {filteredExpenses.length === 0 ? (
                  <div className="p-10 text-center">
                    <p className="text-sm font-semibold text-slate-700">No expenses to display</p>
                    <p className="text-xs text-slate-500 mt-1">Add an expense or change your filter.</p>
                  </div>
                ) : (
                  filteredExpenses.map((exp) => {
                    const validSplits = exp.splitAmongIds.filter((id) => state.members.some((m) => m.id === id));
                    const shares = computeShares(exp.amountPaise, validSplits);
                    const baseShare = validSplits.length > 0 ? Math.floor(exp.amountPaise / validSplits.length) : 0;
                    const settledSet = new Set(exp.settledMemberIds || []);

                    return (
                      <div key={exp.id} className={`p-4 sm:p-5 ${exp.isSettled ? 'bg-emerald-50/20' : ''}`}>
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4
                                className={`text-sm sm:text-base font-bold ${
                                  exp.isSettled ? 'line-through decoration-emerald-500/60 text-slate-500' : 'text-slate-900'
                                }`}
                              >
                                {exp.title}
                              </h4>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100">
                                Paid by {getMemberName(exp.paidById)}
                              </span>
                              {exp.isSettled ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">
                                  <CheckCircle2 className="w-3 h-3" /> Settled
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200/70">
                                  Pending
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {validSplits.map((pid) => {
                                const isPayer = pid === exp.paidById;
                                const isPaid = isPayer || exp.isSettled || settledSet.has(pid);
                                return (
                                  <button
                                    key={pid}
                                    type="button"
                                    disabled={isPayer}
                                    onClick={() => toggleParticipantShareSettled(exp.id, pid)}
                                    title={isPayer ? 'Payer' : 'Click to toggle share settled'}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                                      isPayer
                                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200 cursor-default'
                                        : isPaid
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-300'
                                    }`}
                                  >
                                    <span>{getMemberName(pid)}:</span>
                                    <span className="tabular-nums font-semibold">{formatINR(shares[pid] || 0)}</span>
                                    {!isPayer && isPaid && <Check className="w-3 h-3" />}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="flex sm:flex-col items-baseline sm:items-end justify-between gap-1 shrink-0">
                            <span className="text-base sm:text-lg font-bold tabular-nums">{formatINR(exp.amountPaise)}</span>
                            <span className="text-xs font-medium text-indigo-600 tabular-nums">
                              {formatINR(baseShare)} / person
                            </span>
                          </div>
                        </div>

                        <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap no-print">
                          <button
                            type="button"
                            onClick={() => toggleExpenseSettled(exp.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                              exp.isSettled
                                ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                            }`}
                          >
                            {exp.isSettled ? <RotateCcw className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                            <span>{exp.isSettled ? 'Reopen Expense' : 'Mark as Paid / Settled'}</span>
                          </button>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleEditExpense(exp)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-indigo-700 hover:bg-indigo-50"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteExpense(exp)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        </div>
      </main>

      {/* Group Setup Modal */}
      {groupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">Group &amp; Member Setup</h3>
                <p className="text-xs text-slate-500">Set group size, edit names, or add/remove members</p>
              </div>
              <button type="button" onClick={() => setGroupModalOpen(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1.5">Group Name</label>
                <input
                  type="text"
                  value={modalGroupName}
                  onChange={(e) => setModalGroupName(e.target.value)}
                  maxLength={60}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1.5">Number of People</label>
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={modalMemberCount}
                    onChange={(e) => setModalMemberCount(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  onClick={applyMemberCount}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200"
                >
                  Set Count
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide">Member Names</label>
                  <button
                    type="button"
                    onClick={() => setModalDraftMembers((p) => [...p, { id: uid('m'), name: '' }])}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Person</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {modalDraftMembers.map((m, idx) => (
                    <div key={m.id} className="flex items-center gap-2">
                      <span className="w-6 text-xs font-semibold text-slate-400 text-right tabular-nums">{idx + 1}.</span>
                      <input
                        type="text"
                        value={m.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setModalDraftMembers((prev) => prev.map((x, i) => (i === idx ? { ...x, name: val } : x)));
                          setModalError('');
                        }}
                        placeholder={`Member ${idx + 1} name`}
                        maxLength={40}
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                      <button
                        type="button"
                        disabled={modalDraftMembers.length <= 2}
                        onClick={() => setModalDraftMembers((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
                {modalError && <p className="mt-2 text-xs text-rose-600 font-medium">{modalError}</p>}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-700 bg-white border border-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveGroupModal}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700"
              >
                Save Group
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Info className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">{confirmDialog.title}</h3>
                <p className="mt-1 text-sm text-slate-600">{confirmDialog.message}</p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-700 bg-white border border-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDialog.onConfirm}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700"
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50">
          <div
            className={`px-4 py-2.5 rounded-xl shadow-lg text-xs sm:text-sm font-medium text-white ${
              toast.type === 'error' ? 'bg-rose-600' : toast.type === 'info' ? 'bg-slate-800' : 'bg-emerald-600'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}
    </div>
  );
}
