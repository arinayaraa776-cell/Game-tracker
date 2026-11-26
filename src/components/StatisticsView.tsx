import React, {useMemo, useState} from 'react';
import {Award, BarChart3, Trophy} from 'lucide-react';
import {
  getAccounts,
  getAccountSummaries,
  getCategories,
  getFarmingProfitAnalysis,
  getSettings,
} from '../db/queries';
import {
  coinsToIDR,
  formatCoins,
  formatIDR,
  toLocalDateString,
} from '../utils/format';
import {HorizontalComparisonChart} from './Charts';

interface StatisticsViewProps {
  refreshKey: number;
  onOpenAccount: (accountId: string) => void;
}

export const StatisticsView: React.FC<StatisticsViewProps> = ({
  refreshKey,
  onOpenAccount,
}) => {
  const [subTab, setSubTab] = useState<'farming' | 'accounts'>('farming');
  const [presetPeriod, setPresetPeriod] = useState<
    'all' | 'today' | 'week' | 'month' | 'year' | 'custom'
  >('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filterAccount, setFilterAccount] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');

  const [rankBy, setRankBy] = useState<
    'income' | 'items' | 'inventory' | 'farming'
  >('income');

  const settings = useMemo(() => getSettings(), [refreshKey]);
  const accounts = useMemo(() => getAccounts(), [refreshKey]);
  const accountSummaries = useMemo(() => getAccountSummaries(), [refreshKey]);
  const activityCategories = useMemo(
    () => getCategories('activity'),
    [refreshKey]
  );

  const computedDateRange = useMemo(() => {
    const now = new Date();
    const today = toLocalDateString(now);
    if (presetPeriod === 'today') return {start: today, end: today};
    if (presetPeriod === 'week') {
      const w = new Date(now);
      w.setDate(now.getDate() - 6);
      return {start: toLocalDateString(w), end: today};
    }
    if (presetPeriod === 'month') {
      const m = new Date(now.getFullYear(), now.getMonth(), 1);
      return {start: toLocalDateString(m), end: today};
    }
    if (presetPeriod === 'year') {
      const y = new Date(now.getFullYear(), 0, 1);
      return {start: toLocalDateString(y), end: today};
    }
    if (presetPeriod === 'custom') return {start: startDate, end: endDate};
    return {start: '', end: ''};
  }, [presetPeriod, startDate, endDate]);

  const profitRows = useMemo(
    () =>
      getFarmingProfitAnalysis({
        startDate: computedDateRange.start,
        endDate: computedDateRange.end,
        accountId: filterAccount,
        category: filterCategory,
      }).sort((a, b) => b.coinsEarned - a.coinsEarned),
    [computedDateRange, filterAccount, filterCategory, refreshKey]
  );

  const topActivity = profitRows[0];
  const mostProductiveAccount = useMemo(() => {
    return [...accountSummaries].sort(
      (a, b) =>
        b.total_coin_earned +
        b.inventory_value_coins -
        (a.total_coin_earned + a.inventory_value_coins)
    )[0];
  }, [accountSummaries]);

  const rankedAccounts = useMemo(() => {
    return [...accountSummaries].sort((a, b) => {
      if (rankBy === 'income') return b.total_coin_earned - a.total_coin_earned;
      if (rankBy === 'items')
        return b.total_items_obtained - a.total_items_obtained;
      if (rankBy === 'inventory')
        return b.inventory_value_coins - a.inventory_value_coins;
      return b.total_farming_count - a.total_farming_count;
    });
  }, [accountSummaries, rankBy]);

  return (
    <div className="space-y-5">
      {/* Sub-view Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#121826] p-4">
        <div className="flex items-center gap-1 rounded-xl bg-[#0B0F17] p-1">
          <button
            type="button"
            onClick={() => setSubTab('farming')}
            className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'farming'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Analisis Profit Farming
          </button>
          <button
            type="button"
            onClick={() => setSubTab('accounts')}
            className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'accounts'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Perbandingan Akun
          </button>
        </div>

        <div className="text-xs text-slate-400">
          Pendapatan aktual & estimasi nilai item belum terjual selalu dipisah.
        </div>
      </div>

      {/* FARMING PROFIT ANALYSIS */}
      {subTab === 'farming' && (
        <div className="space-y-5">
          {/* Filters */}
          <section className="rounded-2xl border border-slate-800 bg-[#121826] p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', 'Semua Waktu'],
                  ['today', 'Hari Ini'],
                  ['week', 'Minggu Ini'],
                  ['month', 'Bulan Ini'],
                  ['year', 'Tahun Ini'],
                  ['custom', 'Rentang Tanggal'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPresetPeriod(k)}
                  className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                    presetPeriod === k
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'bg-[#0B0F17] text-slate-400 hover:text-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {presetPeriod === 'custom' && (
                <>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="min-h-[42px] rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-xs font-mono text-white"
                  />
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="min-h-[42px] rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-xs font-mono text-white"
                  />
                </>
              )}
              <select
                value={filterAccount}
                onChange={(e) => setFilterAccount(e.target.value)}
                className="min-h-[42px] rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-xs text-slate-200"
              >
                <option value="all">Semua Akun</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="min-h-[42px] rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-xs text-slate-200"
              >
                <option value="all">Semua Kategori Aktivitas</option>
                {activityCategories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* Highlight Callouts */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">
                  Aktivitas Paling Menguntungkan (Pendapatan Aktual)
                </span>
                <Trophy className="h-4 w-4 text-amber-400" />
              </div>
              <div className="mt-2 font-display text-xl font-bold text-white">
                {topActivity ? topActivity.category : '-'}
              </div>
              {topActivity && (
                <div className="mt-1 text-xs font-mono text-emerald-400 tabular-nums">
                  {formatCoins(topActivity.coinsEarned)} koin aktual ·{' '}
                  {formatCoins(topActivity.unsoldItemValueCoins)} koin stok
                  belum terjual
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">
                  Akun Paling Produktif
                </span>
                <Award className="h-4 w-4 text-sky-400" />
              </div>
              <div className="mt-2 font-display text-xl font-bold text-white">
                {mostProductiveAccount ? mostProductiveAccount.name : '-'}
              </div>
              {mostProductiveAccount && (
                <div className="mt-1 text-xs font-mono text-sky-400 tabular-nums">
                  {formatCoins(mostProductiveAccount.total_coin_earned)} koin
                  earned ·{' '}
                  {formatCoins(mostProductiveAccount.total_items_obtained)} item
                  drop
                </div>
              )}
            </div>
          </div>

          {/* Comparison Bar Chart */}
          <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
            <div className="flex items-center gap-2 mb-4">
              <BarChart3 className="h-4 w-4 text-sky-400" />
              <h2 className="font-display text-base font-semibold text-white">
                Perbandingan Pendapatan Aktual vs Nilai Item Belum Terjual
              </h2>
            </div>
            <HorizontalComparisonChart
              primaryLabel="Pendapatan Aktual (Koin Completed)"
              secondaryLabel="Estimasi Item Belum Terjual (Koin)"
              items={profitRows.map((r) => ({
                label: r.category,
                value: r.coinsEarned,
                secondaryValue: r.unsoldItemValueCoins,
                color: '#34D399',
                formattedValue: `${formatCoins(r.coinsEarned)} koin`,
                formattedSecondary: `${formatCoins(r.unsoldItemValueCoins)} koin`,
              }))}
            />
          </section>

          {/* Breakdown Table */}
          <section className="rounded-2xl border border-slate-800 bg-[#121826] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Kategori</th>
                    <th className="px-4 py-3 text-right font-medium">
                      Aktivitas
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      Item Drop
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      Terjual
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      Koin Aktual
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      Est. Belum Terjual
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {profitRows.map((row) => (
                    <tr key={row.category} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3 font-medium text-white">
                        {row.category}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums">
                        {row.activityCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums">
                        {formatCoins(row.itemsObtained)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums">
                        {formatCoins(row.itemsSold)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                        {formatCoins(row.coinsEarned)} koin
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-indigo-300 tabular-nums">
                        {formatCoins(row.unsoldItemValueCoins)} koin
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ACCOUNT COMPARISON RANKINGS */}
      {subTab === 'accounts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#121826] p-4">
            <h2 className="font-display text-base font-semibold text-white">
              Ranking & Perbandingan Performa Akun
            </h2>
            <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#0B0F17] p-1">
              {(
                [
                  ['income', 'Pendapatan Koin'],
                  ['items', 'Jumlah Item'],
                  ['inventory', 'Nilai Inventory'],
                  ['farming', 'Aktivitas Farming'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setRankBy(k)}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-medium whitespace-nowrap ${
                    rankBy === k
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#121826] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">#</th>
                    <th className="px-4 py-3 font-medium">Akun</th>
                    <th className="px-4 py-3 text-right font-medium">
                      Quest Selesai
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      Farming
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      Item Drop
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      Pendapatan Koin
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      Est. Inventory
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      Total Wealth (IDR)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {rankedAccounts.map((acc, idx) => {
                    const wealth = coinsToIDR(
                      acc.coin_balance + acc.inventory_value_coins,
                      settings.coin_price_per_1000
                    );
                    return (
                      <tr
                        key={acc.id}
                        onClick={() => onOpenAccount(acc.id)}
                        className="cursor-pointer hover:bg-slate-800/35"
                      >
                        <td className="px-4 py-3 font-mono text-xs text-slate-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                              style={{backgroundColor: acc.color}}
                            />
                            <span className="font-medium text-white">
                              {acc.name}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-300 tabular-nums">
                          {acc.daily_completed + acc.weekly_completed} /{' '}
                          {acc.daily_total + acc.weekly_total}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums">
                          {acc.total_farming_count}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums">
                          {formatCoins(acc.total_items_obtained)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                          {formatCoins(acc.total_coin_earned)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-indigo-300 tabular-nums">
                          {formatCoins(acc.inventory_value_coins)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-sky-400 tabular-nums">
                          {formatIDR(wealth)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
