import React, {useMemo, useState} from 'react';
import {
  Check,
  CheckSquare,
  Clock,
  Edit3,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import {
  bulkUpdateQuestProgress,
  createQuestTemplate,
  deleteQuestTemplate,
  getAccounts,
  getQuestProgressForCycle,
  getQuestTemplates,
  getSettings,
  manualResetCycleProgress,
  updateQuestTemplate,
  updateSingleQuestProgress,
} from '../db/queries';
import {QuestTemplate, QuestType} from '../types/game';
import {
  DAY_NAMES_ID,
  formatCountdown,
  getDailyCycleKey,
  getNextDailyResetDate,
  getNextWeeklyResetDate,
  getWeeklyCycleKey,
} from '../utils/format';
import {ConfirmDialog} from './ConfirmDialog';

interface QuestsViewProps {
  refreshKey: number;
  onDataChange: () => void;
  onOpenSettings: () => void;
}

export const QuestsView: React.FC<QuestsViewProps> = ({
  refreshKey,
  onDataChange,
  onOpenSettings,
}) => {
  const [questType, setQuestType] = useState<QuestType>('daily');
  const [search, setSearch] = useState('');
  const [accountFilter, setAccountFilter] = useState<
    'all' | 'incomplete' | 'completed'
  >('all');
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([]);
  const [selectedQuestsForBulk, setSelectedQuestsForBulk] = useState<string[]>(
    []
  );

  // Template Modal
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<QuestTemplate | null>(
    null
  );
  const [tplTitle, setTplTitle] = useState('');
  const [tplMax, setTplMax] = useState('3');
  const [tplDesc, setTplDesc] = useState('');
  const [deleteTemplateTarget, setDeleteTemplateTarget] =
    useState<QuestTemplate | null>(null);
  const [confirmManualReset, setConfirmManualReset] = useState(false);

  const settings = useMemo(() => getSettings(), [refreshKey]);
  const cycleKey =
    questType === 'daily'
      ? getDailyCycleKey(settings.daily_reset_time)
      : getWeeklyCycleKey(
          settings.weekly_reset_day,
          settings.weekly_reset_time
        );

  const now = new Date();
  const countdown =
    questType === 'daily'
      ? formatCountdown(
          getNextDailyResetDate(settings.daily_reset_time, now),
          now
        )
      : formatCountdown(
          getNextWeeklyResetDate(
            settings.weekly_reset_day,
            settings.weekly_reset_time,
            now
          ),
          now
        );

  const accounts = useMemo(
    () => getAccounts().filter((a) => a.is_active === 1),
    [refreshKey]
  );
  const templates = useMemo(
    () => getQuestTemplates(questType),
    [questType, refreshKey]
  );
  const activeTemplates = useMemo(
    () => templates.filter((t) => t.is_active === 1),
    [templates]
  );
  const progressRows = useMemo(
    () => getQuestProgressForCycle(questType, cycleKey),
    [questType, cycleKey, refreshKey]
  );

  const progressMap = useMemo(() => {
    const m = new Map<string, {used: number; status: string}>();
    for (const r of progressRows) {
      m.set(`${r.account_id}::${r.quest_id}`, {
        used: r.attempts_used,
        status: r.status,
      });
    }
    return m;
  }, [progressRows]);

  const enrichedAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts
      .map((acc) => {
        let completed = 0;
        let usedSum = 0;
        let maxSum = 0;
        for (const qt of activeTemplates) {
          const p = progressMap.get(`${acc.id}::${qt.id}`);
          const used = p?.used ?? 0;
          usedSum += used;
          maxSum += qt.max_attempts;
          if (used >= qt.max_attempts) completed++;
        }
        const isAllDone =
          activeTemplates.length > 0 && completed >= activeTemplates.length;
        return {
          ...acc,
          completed,
          totalQuests: activeTemplates.length,
          usedSum,
          maxSum,
          isAllDone,
        };
      })
      .filter((acc) => {
        if (accountFilter === 'incomplete' && acc.isAllDone) return false;
        if (accountFilter === 'completed' && !acc.isAllDone) return false;
        if (!q) return true;
        return (
          acc.name.toLowerCase().includes(q) ||
          acc.account_code.toLowerCase().includes(q) ||
          acc.label.toLowerCase().includes(q)
        );
      });
  }, [accounts, activeTemplates, progressMap, search, accountFilter]);

  const openAddTemplate = () => {
    setEditingTemplate(null);
    setTplTitle('');
    setTplMax('3');
    setTplDesc('');
    setTemplateModalOpen(true);
  };

  const openEditTemplate = (qt: QuestTemplate) => {
    setEditingTemplate(qt);
    setTplTitle(qt.title);
    setTplMax(String(qt.max_attempts));
    setTplDesc(qt.description);
    setTemplateModalOpen(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplTitle.trim()) return;
    if (editingTemplate) {
      await updateQuestTemplate(editingTemplate.id, {
        title: tplTitle,
        max_attempts: Number(tplMax) || 1,
        description: tplDesc,
        is_active: true,
      });
    } else {
      await createQuestTemplate({
        title: tplTitle,
        quest_type: questType,
        max_attempts: Number(tplMax) || 1,
        description: tplDesc,
      });
    }
    setTemplateModalOpen(false);
    onDataChange();
  };

  const handleBulkAction = async (mode: 'complete' | 'increment' | 'reset') => {
    const qIds =
      selectedQuestsForBulk.length > 0
        ? selectedQuestsForBulk
        : activeTemplates.map((t) => t.id);
    if (selectedAccounts.length === 0 || qIds.length === 0) return;
    await bulkUpdateQuestProgress({
      accountIds: selectedAccounts,
      questIds: qIds,
      questType,
      cycleKey,
      mode,
    });
    setSelectedAccounts([]);
    onDataChange();
  };

  return (
    <div className="space-y-5">
      {/* Top Switcher & Cycle Schedule */}
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-1 rounded-xl bg-[#0B0F17] p-1 self-start">
            {(['daily', 'weekly'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setQuestType(t);
                  setSelectedAccounts([]);
                  setSelectedQuestsForBulk([]);
                }}
                className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  questType === t
                    ? t === 'daily'
                      ? 'bg-sky-500 text-slate-950'
                      : 'bg-indigo-400 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t === 'daily' ? 'Daily Quest' : 'Weekly Quest'}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
            <div className="flex items-center gap-1.5 font-mono">
              <Clock className="h-4 w-4 text-sky-400" />
              <span>Siklus: {cycleKey}</span>
              <span aria-hidden="true">·</span>
              <span>Reset dlm {countdown}</span>
              <span className="text-slate-500">
                (
                {questType === 'daily'
                  ? `tiap hari ${settings.daily_reset_time}`
                  : `tiap ${DAY_NAMES_ID[settings.weekly_reset_day]} ${settings.weekly_reset_time}`}
                )
              </span>
            </div>

            <button
              type="button"
              onClick={onOpenSettings}
              className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Atur Jadwal Reset</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmManualReset(true)}
              className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-500/40 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/10 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Siklus Ini</span>
            </button>
          </div>
        </div>

        {/* Quest Template Strip */}
        <div className="mt-4 border-t border-slate-800/80 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-slate-200">
              Daftar Template {questType === 'daily' ? 'Daily' : 'Weekly'} Quest (
              {activeTemplates.length})
            </h2>
            <button
              type="button"
              onClick={openAddTemplate}
              className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Quest</span>
            </button>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {templates.map((qt) => (
              <div
                key={qt.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0B0F17] px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-slate-100">
                    {qt.title}
                  </div>
                  <div className="text-xs text-slate-400 font-mono tabular-nums">
                    Maks {qt.max_attempts} attempt /{' '}
                    {questType === 'daily' ? 'hari' : 'minggu'}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditTemplate(qt)}
                    className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                    aria-label={`Edit ${qt.title}`}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTemplateTarget(qt)}
                    className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                    aria-label={`Hapus ${qt.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Filter & Bulk Controls */}
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-4 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari akun aktif..."
              className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] pl-10 pr-4 text-sm text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl bg-[#0B0F17] p-1">
              {(
                [
                  ['all', 'Semua'],
                  ['incomplete', 'Belum Selesai'],
                  ['completed', 'Selesai'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setAccountFilter(k)}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-medium whitespace-nowrap ${
                    accountFilter === k
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                const incompleteIds = enrichedAccounts
                  .filter((a) => !a.isAllDone)
                  .map((a) => a.id);
                setSelectedAccounts(incompleteIds);
              }}
              className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <CheckSquare className="h-3.5 w-3.5 text-sky-400" />
              <span>Pilih Belum Selesai</span>
            </button>
          </div>
        </div>

        {/* Bulk Bar */}
        {selectedAccounts.length > 0 && (
          <div className="flex flex-col gap-3 rounded-xl border border-sky-500/40 bg-sky-500/10 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-sky-200">
                Bulk Update ({selectedAccounts.length} akun terpilih)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeTemplates.map((qt) => {
                  const active =
                    selectedQuestsForBulk.length === 0 ||
                    selectedQuestsForBulk.includes(qt.id);
                  return (
                    <button
                      key={qt.id}
                      type="button"
                      onClick={() =>
                        setSelectedQuestsForBulk((prev) => {
                          if (prev.length === 0) {
                            return activeTemplates
                              .filter((x) => x.id !== qt.id)
                              .map((x) => x.id);
                          }
                          return prev.includes(qt.id)
                            ? prev.filter((x) => x !== qt.id)
                            : [...prev, qt.id];
                        })
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                        active
                          ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                          : 'border-slate-700 bg-[#0B0F17] text-slate-400'
                      }`}
                    >
                      {qt.title}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleBulkAction('increment')}
                className="min-h-[38px] rounded-lg border border-sky-400/50 bg-[#0B0F17] px-3 text-xs font-medium text-sky-200 hover:bg-slate-800 whitespace-nowrap"
              >
                +1 Attempt
              </button>
              <button
                type="button"
                onClick={() => void handleBulkAction('complete')}
                className="min-h-[38px] rounded-lg bg-sky-500 px-3.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
              >
                Tandai Selesai
              </button>
              <button
                type="button"
                onClick={() => void handleBulkAction('reset')}
                className="min-h-[38px] rounded-lg border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setSelectedAccounts([])}
                className="min-h-[38px] rounded-lg px-2.5 text-xs text-slate-400 hover:text-white"
              >
                Batal
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Per-Account Quest Cards */}
      {enrichedAccounts.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#121826] p-10 text-center text-sm text-slate-400">
          Tidak ada akun aktif yang sesuai filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {enrichedAccounts.map((acc) => {
            const isSelected = selectedAccounts.includes(acc.id);
            const pct =
              acc.maxSum > 0
                ? Math.round((acc.usedSum / acc.maxSum) * 100)
                : 0;
            return (
              <div
                key={acc.id}
                className={`rounded-2xl border bg-[#121826] p-4 sm:p-5 ${
                  isSelected ? 'border-sky-500/70' : 'border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedAccounts((prev) =>
                          isSelected
                            ? prev.filter((x) => x !== acc.id)
                            : [...prev, acc.id]
                        )
                      }
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                        isSelected
                          ? 'border-sky-400 bg-sky-500 text-slate-950'
                          : 'border-slate-700 bg-[#0B0F17] text-transparent'
                      }`}
                      aria-label={`Pilih ${acc.name}`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                          style={{backgroundColor: acc.color}}
                        />
                        <span className="font-display text-base font-semibold text-white truncate">
                          {acc.name}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 font-mono tabular-nums">
                        {acc.completed}/{acc.totalQuests} quest selesai ·{' '}
                        {acc.usedSum}/{acc.maxSum} attempt ({pct}%)
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      void bulkUpdateQuestProgress({
                        accountIds: [acc.id],
                        questIds: activeTemplates.map((t) => t.id),
                        questType,
                        cycleKey,
                        mode: acc.isAllDone ? 'reset' : 'complete',
                      }).then(onDataChange)
                    }
                    className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                      acc.isAllDone
                        ? 'border border-slate-700 text-slate-300 hover:bg-slate-800'
                        : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25'
                    }`}
                  >
                    {acc.isAllDone ? 'Reset Semua' : 'Selesaikan Semua'}
                  </button>
                </div>

                {/* Progress Bar */}
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      acc.isAllDone ? 'bg-emerald-400' : 'bg-sky-500'
                    }`}
                    style={{width: `${pct}%`}}
                  />
                </div>

                {/* Individual Quest Rows */}
                <div className="mt-3 divide-y divide-slate-800/70">
                  {activeTemplates.map((qt) => {
                    const p = progressMap.get(`${acc.id}::${qt.id}`);
                    const used = p?.used ?? 0;
                    const rem = Math.max(0, qt.max_attempts - used);
                    const status =
                      used <= 0
                        ? 'Not Started'
                        : used >= qt.max_attempts
                        ? 'Completed'
                        : 'In Progress';

                    return (
                      <div
                        key={qt.id}
                        className="flex items-center justify-between gap-2 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm text-slate-200">
                            {qt.title}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-slate-100 tabular-nums">
                              {used}/{qt.max_attempts}
                            </span>
                            <span className="text-slate-500">·</span>
                            <span className="text-slate-400 font-mono tabular-nums">
                              Sisa {rem}
                            </span>
                            <span className="text-slate-500">·</span>
                            <span
                              className={
                                status === 'Completed'
                                  ? 'text-emerald-400'
                                  : status === 'In Progress'
                                  ? 'text-amber-400'
                                  : 'text-slate-500'
                              }
                            >
                              {status}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              void updateSingleQuestProgress({
                                accountId: acc.id,
                                questId: qt.id,
                                questType,
                                cycleKey,
                                mode: 'decrement',
                              }).then(onDataChange)
                            }
                            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-700 bg-[#0B0F17] text-slate-300 hover:bg-slate-800"
                            aria-label="Kurangi attempt"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void updateSingleQuestProgress({
                                accountId: acc.id,
                                questId: qt.id,
                                questType,
                                cycleKey,
                                mode: 'increment',
                              }).then(onDataChange)
                            }
                            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-700 bg-[#0B0F17] text-slate-300 hover:bg-slate-800"
                            aria-label="Tambah attempt"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void updateSingleQuestProgress({
                                accountId: acc.id,
                                questId: qt.id,
                                questType,
                                cycleKey,
                                mode:
                                  status === 'Completed' ? 'reset' : 'complete',
                              }).then(onDataChange)
                            }
                            className={`flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg ${
                              status === 'Completed'
                                ? 'border border-slate-700 text-slate-400 hover:bg-slate-800'
                                : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                            }`}
                            aria-label={
                              status === 'Completed' ? 'Reset' : 'Selesai'
                            }
                          >
                            {status === 'Completed' ? (
                              <RotateCcw className="h-3.5 w-3.5" />
                            ) : (
                              <Check className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Template Modal */}
      {templateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">
                {editingTemplate
                  ? 'Edit Template Quest'
                  : `Tambah ${questType === 'daily' ? 'Daily' : 'Weekly'} Quest`}
              </h3>
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTemplate} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Nama Quest *
                </label>
                <input
                  type="text"
                  value={tplTitle}
                  onChange={(e) => setTplTitle(e.target.value)}
                  placeholder="Contoh: Time Corridor Clear"
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm text-white focus:border-sky-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Maksimal Attempt ({questType === 'daily' ? 'Per Hari' : 'Per Minggu'})
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={tplMax}
                  onChange={(e) => setTplMax(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm font-mono text-white focus:border-sky-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Deskripsi (Opsional)
                </label>
                <input
                  type="text"
                  value={tplDesc}
                  onChange={(e) => setTplDesc(e.target.value)}
                  placeholder="Catatan singkat target quest..."
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTemplateModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-sky-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTemplateTarget}
        title="Hapus Template Quest?"
        message={`Template "${deleteTemplateTarget?.title}" akan dihapus dari daftar quest aktif.`}
        confirmLabel="Hapus Quest"
        onConfirm={async () => {
          if (deleteTemplateTarget) {
            await deleteQuestTemplate(deleteTemplateTarget.id);
            setDeleteTemplateTarget(null);
            onDataChange();
          }
        }}
        onCancel={() => setDeleteTemplateTarget(null)}
      />

      <ConfirmDialog
        open={confirmManualReset}
        title={`Reset ${questType === 'daily' ? 'Daily' : 'Weekly'} Quest Siklus Ini?`}
        message={`Semua progress attempt untuk siklus ${cycleKey} akan di-reset ke 0. Riwayat siklus sebelumnya dan log aktivitas tetap tersimpan aman.`}
        confirmLabel="Ya, Reset Siklus Ini"
        danger={false}
        onConfirm={async () => {
          await manualResetCycleProgress(questType, cycleKey);
          setConfirmManualReset(false);
          onDataChange();
        }}
        onCancel={() => setConfirmManualReset(false)}
      />
    </div>
  );
};
