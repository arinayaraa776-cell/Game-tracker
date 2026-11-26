import React, {useMemo, useState} from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Coins,
  Edit3,
  Minus,
  Package,
  Pickaxe,
  Plus,
  Power,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  bulkUpdateQuestProgress,
  createAccount,
  deleteAccount,
  getAccountSummaries,
  getCoinTransactions,
  getFarmingActivities,
  getIndividualInventory,
  getItemSales,
  getQuestProgressForCycle,
  getQuestTemplates,
  getSettings,
  toggleAccountActive,
  updateAccount,
  updateSingleQuestProgress,
} from '../db/queries';
import {AccountSummary, QuestType} from '../types/game';
import {
  ACCOUNT_COLORS,
  coinsToIDR,
  formatCoins,
  formatDateTimeShort,
  formatIDR,
  getDailyCycleKey,
  getWeeklyCycleKey,
} from '../utils/format';
import {ConfirmDialog} from './ConfirmDialog';

interface AccountsViewProps {
  refreshKey: number;
  selectedAccountId: string | null;
  onSelectAccount: (id: string | null) => void;
  onDataChange: () => void;
}

type SortKey = 'name' | 'quest' | 'income' | 'inventory';

export const AccountsView: React.FC<AccountsViewProps> = ({
  refreshKey,
  selectedAccountId,
  onSelectAccount,
  onDataChange,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>(
    'all'
  );
  const [sortBy, setSortBy] = useState<SortKey>('name');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Form Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountSummary | null>(
    null
  );
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formServer, setFormServer] = useState('');
  const [formLabel, setFormLabel] = useState('');
  const [formColor, setFormColor] = useState(ACCOUNT_COLORS[0]);
  const [formNotes, setFormNotes] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [formError, setFormError] = useState('');

  // Confirm Delete
  const [deleteTarget, setDeleteTarget] = useState<AccountSummary | null>(null);

  // Account Detail tabs
  const [detailTab, setDetailTab] = useState<
    'quests' | 'inventory' | 'farming' | 'transactions'
  >('quests');
  const [bulkQuestModal, setBulkQuestModal] = useState(false);
  const [bulkQuestType, setBulkQuestType] = useState<QuestType>('daily');
  const [bulkQuestIds, setBulkQuestIds] = useState<string[]>([]);

  const settings = useMemo(() => getSettings(), [refreshKey]);
  const accounts = useMemo(() => getAccountSummaries(), [refreshKey]);
  const dailyTemplates = useMemo(
    () => getQuestTemplates('daily').filter((q) => q.is_active === 1),
    [refreshKey]
  );
  const weeklyTemplates = useMemo(
    () => getQuestTemplates('weekly').filter((q) => q.is_active === 1),
    [refreshKey]
  );

  const dailyCycle = getDailyCycleKey(settings.daily_reset_time);
  const weeklyCycle = getWeeklyCycleKey(
    settings.weekly_reset_day,
    settings.weekly_reset_time
  );

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts
      .filter((a) => {
        if (statusFilter === 'active' && a.is_active !== 1) return false;
        if (statusFilter === 'inactive' && a.is_active === 1) return false;
        if (!q) return true;
        return (
          a.name.toLowerCase().includes(q) ||
          a.account_code.toLowerCase().includes(q) ||
          a.server.toLowerCase().includes(q) ||
          a.label.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'income')
          return b.total_coin_earned - a.total_coin_earned;
        if (sortBy === 'inventory')
          return b.inventory_value_coins - a.inventory_value_coins;
        // quest progress ratio
        const ratioA =
          a.daily_attempts_max > 0
            ? a.daily_attempts_used / a.daily_attempts_max
            : 0;
        const ratioB =
          b.daily_attempts_max > 0
            ? b.daily_attempts_used / b.daily_attempts_max
            : 0;
        return ratioB - ratioA;
      });
  }, [accounts, search, statusFilter, sortBy]);

  const openCreateModal = () => {
    setEditingAccount(null);
    setFormName('');
    setFormCode('');
    setFormServer('');
    setFormLabel('');
    setFormColor(ACCOUNT_COLORS[accounts.length % ACCOUNT_COLORS.length]);
    setFormNotes('');
    setFormActive(true);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (acc: AccountSummary) => {
    setEditingAccount(acc);
    setFormName(acc.name);
    setFormCode(acc.account_code);
    setFormServer(acc.server);
    setFormLabel(acc.label);
    setFormColor(acc.color);
    setFormNotes(acc.notes);
    setFormActive(acc.is_active === 1);
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formCode.trim()) {
      setFormError('Nama akun dan ID akun wajib diisi.');
      return;
    }
    if (editingAccount) {
      await updateAccount(editingAccount.id, {
        name: formName,
        account_code: formCode,
        server: formServer,
        notes: formNotes,
        color: formColor,
        label: formLabel,
        is_active: formActive,
      });
    } else {
      await createAccount({
        name: formName,
        account_code: formCode,
        server: formServer,
        notes: formNotes,
        color: formColor,
        label: formLabel,
        is_active: formActive,
      });
    }
    setModalOpen(false);
    onDataChange();
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    await deleteAccount(deleteTarget.id);
    if (selectedAccountId === deleteTarget.id) {
      onSelectAccount(null);
    }
    setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id));
    setDeleteTarget(null);
    onDataChange();
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleOpenBulkQuest = () => {
    const templates =
      bulkQuestType === 'daily' ? dailyTemplates : weeklyTemplates;
    setBulkQuestIds(templates.map((t) => t.id));
    setBulkQuestModal(true);
  };

  const handleRunBulkQuest = async () => {
    if (selectedIds.length === 0 || bulkQuestIds.length === 0) return;
    await bulkUpdateQuestProgress({
      accountIds: selectedIds,
      questIds: bulkQuestIds,
      questType: bulkQuestType,
      cycleKey: bulkQuestType === 'daily' ? dailyCycle : weeklyCycle,
      mode: 'complete',
    });
    setBulkQuestModal(false);
    setSelectedIds([]);
    onDataChange();
  };

  /* ------------------------------------------------------------------------ */
  /* Account Detail View                                                      */
  /* ------------------------------------------------------------------------ */
  const activeDetailAccount = selectedAccountId
    ? accounts.find((a) => a.id === selectedAccountId) ?? null
    : null;

  if (activeDetailAccount) {
    const dailyProg = getQuestProgressForCycle('daily', dailyCycle).filter(
      (p) => p.account_id === activeDetailAccount.id
    );
    const weeklyProg = getQuestProgressForCycle('weekly', weeklyCycle).filter(
      (p) => p.account_id === activeDetailAccount.id
    );
    const dailyMap = new Map(dailyProg.map((p) => [p.quest_id, p]));
    const weeklyMap = new Map(weeklyProg.map((p) => [p.quest_id, p]));

    const accInventory = getIndividualInventory().filter(
      (i) => i.account_id === activeDetailAccount.id
    );
    const accFarming = getFarmingActivities({
      accountId: activeDetailAccount.id,
    });
    const accSales = getItemSales({accountId: activeDetailAccount.id});
    const accCoinTxs = getCoinTransactions({
      accountId: activeDetailAccount.id,
    });

    const wealthIdr = coinsToIDR(
      activeDetailAccount.coin_balance +
        activeDetailAccount.inventory_value_coins,
      settings.coin_price_per_1000
    );

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectAccount(null)}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-800 bg-[#121826] px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali ke Daftar Akun</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openEditModal(activeDetailAccount)}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Edit3 className="h-4 w-4" />
              <span>Edit Akun</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await toggleAccountActive(activeDetailAccount.id);
                onDataChange();
              }}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Power className="h-4 w-4 text-sky-400" />
              <span>
                {activeDetailAccount.is_active === 1
                  ? 'Nonaktifkan'
                  : 'Aktifkan'}
              </span>
            </button>
          </div>
        </div>

        {/* Account Header Card */}
        <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div
                className="mt-1 h-10 w-2.5 rounded-full shrink-0"
                style={{backgroundColor: activeDetailAccount.color}}
              />
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  {activeDetailAccount.name}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-mono">
                    {activeDetailAccount.account_code}
                  </span>
                  {activeDetailAccount.server && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Server {activeDetailAccount.server}</span>
                    </>
                  )}
                  {activeDetailAccount.label && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-sky-400">
                        {activeDetailAccount.label}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      activeDetailAccount.is_active === 1
                        ? 'text-emerald-400'
                        : 'text-slate-500'
                    }
                  >
                    {activeDetailAccount.is_active === 1 ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>
                {activeDetailAccount.notes && (
                  <p className="mt-2 text-sm text-slate-300">
                    {activeDetailAccount.notes}
                  </p>
                )}
              </div>
            </div>

            <div className="text-left sm:text-right">
              <div className="text-xs text-slate-400">Estimasi Kekayaan Akun</div>
              <div className="font-display text-2xl font-bold text-sky-400 tabular-nums">
                {formatIDR(wealthIdr)}
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-800/80 pt-4 sm:grid-cols-4 text-xs">
            <div>
              <div className="text-slate-400">Saldo Koin</div>
              <div className="mt-1 font-mono text-base font-semibold text-white tabular-nums">
                {formatCoins(activeDetailAccount.coin_balance)}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Total Pendapatan Koin</div>
              <div className="mt-1 font-mono text-base font-semibold text-emerald-400 tabular-nums">
                {formatCoins(activeDetailAccount.total_coin_earned)}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Nilai Inventory</div>
              <div className="mt-1 font-mono text-base font-semibold text-indigo-400 tabular-nums">
                {formatCoins(activeDetailAccount.inventory_value_coins)} koin
              </div>
            </div>
            <div>
              <div className="text-slate-400">Daily / Weekly Quest</div>
              <div className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
                {activeDetailAccount.daily_completed}/
                {activeDetailAccount.daily_total} ·{' '}
                {activeDetailAccount.weekly_completed}/
                {activeDetailAccount.weekly_total}
              </div>
            </div>
          </div>
        </section>

        {/* Detail Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-800 bg-[#121826] p-1">
          {(
            [
              ['quests', 'Progress Quest'],
              ['inventory', `Inventory (${accInventory.length})`],
              ['farming', `Farming (${accFarming.length})`],
              ['transactions', `Penjualan & Koin (${accSales.length + accCoinTxs.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setDetailTab(key)}
              className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                detailTab === key
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Detail Tab Body */}
        {detailTab === 'quests' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Daily Quests */}
            <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
              <h3 className="font-display text-base font-semibold text-white">
                Daily Quest ({dailyCycle})
              </h3>
              <div className="mt-3 divide-y divide-slate-800/80">
                {dailyTemplates.map((qt) => {
                  const prog = dailyMap.get(qt.id);
                  const used = prog?.attempts_used ?? 0;
                  const status = prog?.status ?? 'Not Started';
                  return (
                    <div
                      key={qt.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">
                          {qt.title}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs">
                          <span className="font-mono text-slate-300 tabular-nums">
                            {used}/{qt.max_attempts} attempt
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              status === 'Completed'
                                ? 'text-emerald-400'
                                : status === 'In Progress'
                                ? 'text-amber-400'
                                : 'text-slate-400'
                            }
                          >
                            {status}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await updateSingleQuestProgress({
                              accountId: activeDetailAccount.id,
                              questId: qt.id,
                              questType: 'daily',
                              cycleKey: dailyCycle,
                              mode: 'decrement',
                            });
                            onDataChange();
                          }}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800"
                          aria-label="Kurangi attempt"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateSingleQuestProgress({
                              accountId: activeDetailAccount.id,
                              questId: qt.id,
                              questType: 'daily',
                              cycleKey: dailyCycle,
                              mode: 'increment',
                            });
                            onDataChange();
                          }}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800"
                          aria-label="Tambah attempt"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateSingleQuestProgress({
                              accountId: activeDetailAccount.id,
                              questId: qt.id,
                              questType: 'daily',
                              cycleKey: dailyCycle,
                              mode:
                                status === 'Completed' ? 'reset' : 'complete',
                            });
                            onDataChange();
                          }}
                          className={`flex min-h-[40px] items-center gap-1 rounded-lg px-3 text-xs font-semibold ${
                            status === 'Completed'
                              ? 'border border-slate-700 text-slate-300 hover:bg-slate-800'
                              : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                          }`}
                        >
                          {status === 'Completed' ? (
                            <RotateCcw className="h-3.5 w-3.5" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {status === 'Completed' ? 'Reset' : 'Selesai'}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Weekly Quests */}
            <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
              <h3 className="font-display text-base font-semibold text-white">
                Weekly Quest ({weeklyCycle})
              </h3>
              <div className="mt-3 divide-y divide-slate-800/80">
                {weeklyTemplates.map((qt) => {
                  const prog = weeklyMap.get(qt.id);
                  const used = prog?.attempts_used ?? 0;
                  const status = prog?.status ?? 'Not Started';
                  return (
                    <div
                      key={qt.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">
                          {qt.title}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs">
                          <span className="font-mono text-slate-300 tabular-nums">
                            {used}/{qt.max_attempts} attempt
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              status === 'Completed'
                                ? 'text-emerald-400'
                                : status === 'In Progress'
                                ? 'text-amber-400'
                                : 'text-slate-400'
                            }
                          >
                            {status}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await updateSingleQuestProgress({
                              accountId: activeDetailAccount.id,
                              questId: qt.id,
                              questType: 'weekly',
                              cycleKey: weeklyCycle,
                              mode: 'decrement',
                            });
                            onDataChange();
                          }}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800"
                          aria-label="Kurangi attempt"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateSingleQuestProgress({
                              accountId: activeDetailAccount.id,
                              questId: qt.id,
                              questType: 'weekly',
                              cycleKey: weeklyCycle,
                              mode: 'increment',
                            });
                            onDataChange();
                          }}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800"
                          aria-label="Tambah attempt"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateSingleQuestProgress({
                              accountId: activeDetailAccount.id,
                              questId: qt.id,
                              questType: 'weekly',
                              cycleKey: weeklyCycle,
                              mode:
                                status === 'Completed' ? 'reset' : 'complete',
                            });
                            onDataChange();
                          }}
                          className={`flex min-h-[40px] items-center gap-1 rounded-lg px-3 text-xs font-semibold ${
                            status === 'Completed'
                              ? 'border border-slate-700 text-slate-300 hover:bg-slate-800'
                              : 'bg-indigo-400 text-slate-950 hover:bg-indigo-300'
                          }`}
                        >
                          {status === 'Completed' ? (
                            <RotateCcw className="h-3.5 w-3.5" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {status === 'Completed' ? 'Reset' : 'Selesai'}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {detailTab === 'inventory' && (
          <div className="rounded-2xl border border-slate-800 bg-[#121826] overflow-hidden">
            {accInventory.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                Akun ini belum memiliki item di inventory.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-xs text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Item</th>
                      <th className="px-4 py-3 font-medium">Sumber</th>
                      <th className="px-4 py-3 text-right font-medium">
                        Diperoleh
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        Terjual
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        Sisa Stok
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        Est. Nilai
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {accInventory.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-100">
                            {item.item_name}
                          </div>
                          <div className="text-xs text-slate-400">
                            {item.item_category}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-300">
                          {item.source_category}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums">
                          {item.total_obtained}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-emerald-400 tabular-nums">
                          {item.total_sold}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-white tabular-nums">
                          {item.remaining_stock}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-sky-400 tabular-nums">
                          {formatCoins(item.estimated_value)} koin
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {detailTab === 'farming' && (
          <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
            {accFarming.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-400">
                Belum ada catatan aktivitas farming untuk akun ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {accFarming.map((fa) => (
                  <div
                    key={fa.id}
                    className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="font-medium text-slate-100">
                        {fa.target_name}
                      </div>
                      <div className="text-xs text-slate-400">
                        {fa.category}
                        {fa.sub_category && fa.sub_category !== fa.category
                          ? ` · ${fa.sub_category}`
                          : ''}
                        {fa.runs_count > 1 ? ` · ${fa.runs_count} run` : ''}
                        {fa.duration_minutes > 0
                          ? ` · ${fa.duration_minutes} menit`
                          : ''}
                      </div>
                      {fa.drops && fa.drops.length > 0 && (
                        <div className="mt-1 text-xs text-sky-400">
                          Drop:{' '}
                          {fa.drops
                            .map((d) => `${d.quantity}x ${d.item_name}`)
                            .join(', ')}
                        </div>
                      )}
                    </div>
                    <div className="text-xs font-mono text-slate-400 tabular-nums">
                      {formatDateTimeShort(fa.activity_at)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {detailTab === 'transactions' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
              <h3 className="font-display text-sm font-semibold text-white">
                Penjualan Item ({accSales.length})
              </h3>
              <div className="mt-3 divide-y divide-slate-800/80">
                {accSales.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">
                    Belum ada penjualan item.
                  </div>
                ) : (
                  accSales.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between py-2.5 text-xs"
                    >
                      <div>
                        <div className="font-medium text-slate-100">
                          {s.quantity}x {s.item_name}
                        </div>
                        <div className="text-slate-400">
                          {formatDateTimeShort(s.sold_at)} · {s.status}
                        </div>
                      </div>
                      <div className="font-mono font-semibold text-emerald-400 tabular-nums">
                        {s.status === 'Completed'
                          ? `+${formatCoins(s.coins_received)}`
                          : formatCoins(s.total_price)}{' '}
                        koin
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
              <h3 className="font-display text-sm font-semibold text-white">
                Mutasi Koin ({accCoinTxs.length})
              </h3>
              <div className="mt-3 divide-y divide-slate-800/80">
                {accCoinTxs.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">
                    Belum ada mutasi koin.
                  </div>
                ) : (
                  accCoinTxs.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between py-2.5 text-xs"
                    >
                      <div>
                        <div className="font-medium text-slate-100">
                          {tx.notes || tx.tx_type}
                        </div>
                        <div className="text-slate-400">
                          {formatDateTimeShort(tx.tx_at)} · Rate Rp
                          {formatCoins(tx.idr_rate_per_1000)}/1k
                        </div>
                      </div>
                      <div
                        className={`font-mono font-semibold tabular-nums ${
                          tx.direction === 'in'
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {tx.direction === 'in' ? '+' : '-'}
                        {formatCoins(tx.amount_coins)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* Account List Manager                                                     */
  /* ------------------------------------------------------------------------ */
  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-[#121826] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama akun, ID, server, atau label..."
            className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-[#0B0F17] p-1">
            {(
              [
                ['all', 'Semua'],
                ['active', 'Aktif'],
                ['inactive', 'Nonaktif'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === k
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="min-h-[44px] rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-xs font-medium text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="name">Urut: Nama</option>
            <option value="quest">Urut: Progress Quest</option>
            <option value="income">Urut: Pendapatan Koin</option>
            <option value="inventory">Urut: Nilai Inventory</option>
          </select>

          <button
            type="button"
            onClick={openCreateModal}
            className="flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Akun</span>
          </button>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-500/40 bg-sky-500/10 px-4 py-3">
          <div className="text-sm font-medium text-sky-200">
            {selectedIds.length} akun dipilih
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenBulkQuest}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Bulk Selesaikan Quest</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="min-h-[40px] rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              Batal Pilih
            </button>
          </div>
        </div>
      )}

      {/* Account Cards Grid (handles 10-30+ accounts cleanly) */}
      {filteredAccounts.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#121826] p-10 text-center">
          <p className="text-sm text-slate-400">
            Tidak ada akun yang cocok atau belum ada akun terdaftar.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Akun Pertama</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredAccounts.map((acc) => {
            const isSelected = selectedIds.includes(acc.id);
            const wealthIdr = coinsToIDR(
              acc.coin_balance + acc.inventory_value_coins,
              settings.coin_price_per_1000
            );
            return (
              <div
                key={acc.id}
                className={`rounded-2xl border bg-[#121826] p-5 transition-colors ${
                  isSelected
                    ? 'border-sky-500/70'
                    : 'border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleSelect(acc.id)}
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        isSelected
                          ? 'border-sky-400 bg-sky-500 text-slate-950'
                          : 'border-slate-700 bg-[#0B0F17] text-transparent hover:border-slate-500'
                      }`}
                      aria-label={`Pilih akun ${acc.name}`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectAccount(acc.id)}
                        className="text-left group"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                            style={{backgroundColor: acc.color}}
                          />
                          <span className="font-display text-base font-semibold text-white group-hover:text-sky-400 truncate">
                            {acc.name}
                          </span>
                        </div>
                      </button>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                        <span className="font-mono">{acc.account_code}</span>
                        {acc.server && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{acc.server}</span>
                          </>
                        )}
                        {acc.label && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-sky-400">{acc.label}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            acc.is_active === 1
                              ? 'text-emerald-400'
                              : 'text-slate-500'
                          }
                        >
                          {acc.is_active === 1 ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(acc)}
                      className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                      aria-label={`Edit ${acc.name}`}
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(acc)}
                      className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                      aria-label={`Hapus ${acc.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Progress & Financials */}
                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-800/80 pt-3.5 text-xs">
                  <div>
                    <div className="text-slate-400">Daily Quest</div>
                    <div className="mt-0.5 font-mono font-medium text-slate-100 tabular-nums">
                      {acc.daily_completed}/{acc.daily_total} selesai ·{' '}
                      {acc.daily_attempts_used}/{acc.daily_attempts_max} att
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Weekly Quest</div>
                    <div className="mt-0.5 font-mono font-medium text-slate-100 tabular-nums">
                      {acc.weekly_completed}/{acc.weekly_total} selesai ·{' '}
                      {acc.weekly_attempts_used}/{acc.weekly_attempts_max} att
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Saldo & Pendapatan</div>
                    <div className="mt-0.5 font-mono font-medium text-emerald-400 tabular-nums">
                      {formatCoins(acc.coin_balance)} koin
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">
                      Item ({acc.total_items_remaining} stok)
                    </div>
                    <div className="mt-0.5 font-mono font-medium text-indigo-300 tabular-nums">
                      {formatCoins(acc.inventory_value_coins)} koin
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 flex items-center justify-between border-t border-slate-800/80 pt-3">
                  <div className="text-xs">
                    <span className="text-slate-400">Est. Wealth: </span>
                    <span className="font-mono font-semibold text-sky-400 tabular-nums">
                      {formatIDR(wealthIdr)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectAccount(acc.id)}
                    className="min-h-[38px] rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/60 hover:text-white whitespace-nowrap"
                  >
                    Buka Detail
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Account Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">
                {editingAccount ? 'Edit Akun Game' : 'Tambah Akun Game'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAccount} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Nama Akun *
                  </label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Contoh: KuroBlade"
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm text-white focus:border-sky-500 focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    ID Akun / UID *
                  </label>
                  <input
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="Contoh: UID-88101"
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm text-white focus:border-sky-500 focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Server (Opsional)
                  </label>
                  <input
                    type="text"
                    value={formServer}
                    onChange={(e) => setFormServer(e.target.value)}
                    placeholder="Contoh: Asia-01"
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Label Peran (Opsional)
                  </label>
                  <input
                    type="text"
                    value={formLabel}
                    onChange={(e) => setFormLabel(e.target.value)}
                    placeholder="Contoh: Main, Farmer, Alt"
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Warna Identitas Akun
                </label>
                <div className="flex flex-wrap gap-2">
                  {ACCOUNT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormColor(c)}
                      className={`h-9 w-9 rounded-xl border-2 transition-transform ${
                        formColor === c
                          ? 'scale-110 border-white'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                      style={{backgroundColor: c}}
                      aria-label={`Pilih warna ${c}`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Catatan Tambahan
                </label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Catatan strategi farming atau detail karakter..."
                  className="w-full rounded-xl border border-slate-700 bg-[#0B0F17] p-3 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>

              <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-slate-200">
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="h-4 w-4 accent-sky-500"
                />
                <span>Akun Aktif (diikutsertakan dalam target quest)</span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-sky-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
                >
                  {editingAccount ? 'Simpan Perubahan' : 'Tambah Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Quest Modal from Accounts */}
      {bulkQuestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
            <h3 className="font-display text-lg font-semibold text-white">
              Bulk Update Quest ({selectedIds.length} Akun)
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Hanya akun yang Anda pilih yang akan diperbarui progress-nya.
            </p>

            <div className="mt-4 flex gap-2 rounded-xl bg-[#0B0F17] p-1">
              {(['daily', 'weekly'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setBulkQuestType(t);
                    const list =
                      t === 'daily' ? dailyTemplates : weeklyTemplates;
                    setBulkQuestIds(list.map((q) => q.id));
                  }}
                  className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold ${
                    bulkQuestType === t
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t === 'daily' ? 'Daily Quest' : 'Weekly Quest'}
                </button>
              ))}
            </div>

            <div className="mt-4 max-h-56 space-y-2 overflow-y-auto">
              {(bulkQuestType === 'daily'
                ? dailyTemplates
                : weeklyTemplates
              ).map((qt) => {
                const checked = bulkQuestIds.includes(qt.id);
                return (
                  <label
                    key={qt.id}
                    className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-[#0B0F17] px-3.5 py-2 text-sm"
                  >
                    <span className="text-slate-200">{qt.title}</span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setBulkQuestIds((prev) =>
                          checked
                            ? prev.filter((x) => x !== qt.id)
                            : [...prev, qt.id]
                        )
                      }
                      className="h-4 w-4 accent-sky-500"
                    />
                  </label>
                );
              })}
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setBulkQuestModal(false)}
                className="min-h-[44px] rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleRunBulkQuest()}
                className="min-h-[44px] rounded-xl bg-sky-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
              >
                Tandai Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Hapus Akun Game?"
        message={`Akun "${deleteTarget?.name}" beserta seluruh progress quest, inventory, farming, dan transaksinya akan dihapus permanen. Log ringkasan penghapusan tetap tercatat di riwayat.`}
        confirmLabel="Ya, Hapus Akun"
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
