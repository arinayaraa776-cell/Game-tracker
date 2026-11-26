import React, {useMemo, useState} from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Coins,
  Package,
  Pickaxe,
  Plus,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  getAccountSummaries,
  getDashboardMetrics,
  getIncomeSeries,
} from '../db/queries';
import {NavTab} from '../types/game';
import {
  coinsToIDR,
  formatCoins,
  formatCountdown,
  formatIDR,
  getNextDailyResetDate,
  getNextWeeklyResetDate,
} from '../utils/format';
import {IncomeBarChart} from './Charts';

interface DashboardViewProps {
  refreshKey: number;
  dailyResetTime: string;
  weeklyResetDay: number;
  weeklyResetTime: string;
  onNavigate: (tab: NavTab, accountId?: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  refreshKey,
  dailyResetTime,
  weeklyResetDay,
  weeklyResetTime,
  onNavigate,
}) => {
  const [chartPeriod, setChartPeriod] = useState<'daily' | 'weekly' | 'monthly'>(
    'daily'
  );

  const metrics = useMemo(() => getDashboardMetrics(), [refreshKey]);
  const chartData = useMemo(
    () => getIncomeSeries(chartPeriod),
    [chartPeriod, refreshKey]
  );
  const accounts = useMemo(() => getAccountSummaries(), [refreshKey]);

  const now = new Date();
  const nextDaily = formatCountdown(getNextDailyResetDate(dailyResetTime, now), now);
  const nextWeekly = formatCountdown(
    getNextWeeklyResetDate(weeklyResetDay, weeklyResetTime, now),
    now
  );

  const incompleteDailyAccounts = accounts.filter(
    (a) => a.is_active === 1 && a.daily_total > 0 && a.daily_completed < a.daily_total
  );

  return (
    <div className="space-y-6">
      {/* Hero Financial Summary Anchor */}
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>Ringkasan Kekayaan Multi-Akun</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-sky-400">
                Kurs Rp{formatCoins(metrics.financialSummary.coinPricePer1000)} / 1.000 koin
              </span>
            </div>
            <div className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl tabular-nums">
              {formatIDR(metrics.financialSummary.totalWealthIdr)}
            </div>
            <p className="text-xs text-slate-400">
              Total Wealth = Saldo Koin ({formatIDR(metrics.financialSummary.coinBalanceIdr)}) +
              Estimasi Inventory Belum Terjual (
              {formatIDR(metrics.financialSummary.inventoryValueIdr)})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('quests')}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-sky-500/50 hover:text-white whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="h-4 w-4 text-sky-400" />
              <span>Update Quest</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('farming')}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>Catat Farming</span>
            </button>
          </div>
        </div>

        {/* Separated Financial & Coin Strip */}
        <div className="mt-6 grid grid-cols-2 gap-4 border-t border-slate-800/80 pt-5 lg:grid-cols-4">
          <div>
            <div className="text-xs text-slate-400">Saldo Koin Saat Ini</div>
            <div className="mt-1 font-mono text-lg font-semibold text-slate-100 tabular-nums">
              {formatCoins(metrics.coinSummary.currentBalance)}
            </div>
            <div className="text-xs font-mono text-sky-400 tabular-nums">
              {formatIDR(metrics.financialSummary.coinBalanceIdr)}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400">
              Estimasi Inventory (Belum Terjual)
            </div>
            <div className="mt-1 font-mono text-lg font-semibold text-slate-100 tabular-nums">
              {formatCoins(metrics.itemSummary.estimatedInventoryCoins)} koin
            </div>
            <div className="text-xs font-mono text-indigo-400 tabular-nums">
              {formatIDR(metrics.financialSummary.inventoryValueIdr)}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400">
              Pendapatan Aktual (Penjualan Selesai)
            </div>
            <div className="mt-1 font-mono text-lg font-semibold text-emerald-400 tabular-nums">
              {formatCoins(metrics.coinSummary.totalEarned)} koin
            </div>
            <div className="text-xs font-mono text-slate-400 tabular-nums">
              Est. histori {formatIDR(metrics.financialSummary.actualIncomeIdrEstimate)}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400">
              Uang Aktual Penjualan Koin
            </div>
            <div className="mt-1 font-mono text-lg font-semibold text-amber-300 tabular-nums">
              {formatIDR(metrics.financialSummary.actualIdrFromCoinSales)}
            </div>
            <div className="text-xs font-mono text-slate-400 tabular-nums">
              {formatCoins(metrics.coinSummary.totalSold)} koin terjual
            </div>
          </div>
        </div>
      </section>

      {/* Primary Summary Grid: Accounts, Quests, Farming, Items */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {/* Account Summary */}
        <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-200">
              Ringkasan Akun
            </h2>
            <Users className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-white tabular-nums">
              {metrics.activeAccounts}
            </span>
            <span className="text-xs text-slate-400">
              aktif / {metrics.totalAccounts} total akun
            </span>
          </div>
          <div className="mt-4 space-y-2 border-t border-slate-800/80 pt-3 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">Daily Quest selesai penuh</span>
              <span className="font-mono font-medium text-emerald-400 tabular-nums">
                {metrics.dailyCompletedAccounts} akun
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Daily Quest belum selesai</span>
              <span className="font-mono font-medium text-amber-400 tabular-nums">
                {metrics.dailyIncompleteAccounts} akun
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Weekly Quest selesai penuh</span>
              <span className="font-mono font-medium text-sky-400 tabular-nums">
                {metrics.weeklyCompletedAccounts} / {metrics.activeAccounts} akun
              </span>
            </div>
          </div>
        </div>

        {/* Quest Summary */}
        <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-200">
              Progress Quest
            </h2>
            <Clock className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-3 space-y-3 text-xs">
            <div>
              <div className="flex justify-between">
                <span className="text-slate-300">Daily Quest</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {metrics.completedDailyQuestsCount} /{' '}
                  {metrics.totalDailyQuestsCount} selesai
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-sky-500 transition-all"
                  style={{
                    width: `${
                      metrics.totalDailyQuestsCount > 0
                        ? Math.round(
                            (metrics.completedDailyQuestsCount /
                              metrics.totalDailyQuestsCount) *
                              100
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                <span>Belum: {metrics.incompleteDailyQuestsCount}</span>
                <span className="font-mono tabular-nums">
                  Reset: {nextDaily}
                </span>
              </div>
            </div>

            <div className="border-t border-slate-800/80 pt-2.5">
              <div className="flex justify-between">
                <span className="text-slate-300">Weekly Quest</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {metrics.completedWeeklyQuestsCount} /{' '}
                  {metrics.totalWeeklyQuestsCount} selesai
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-indigo-400 transition-all"
                  style={{
                    width: `${
                      metrics.totalWeeklyQuestsCount > 0
                        ? Math.round(
                            (metrics.completedWeeklyQuestsCount /
                              metrics.totalWeeklyQuestsCount) *
                              100
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                <span>Belum: {metrics.incompleteWeeklyQuestsCount}</span>
                <span className="font-mono tabular-nums">
                  Reset: {nextWeekly}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Farming Summary */}
        <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-200">
              Aktivitas Farming
            </h2>
            <Pickaxe className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Dungeon Farming</span>
              <span className="font-mono font-semibold text-slate-100 tabular-nums">
                {metrics.farmingCounts.dungeon} log
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Monster Farming</span>
              <span className="font-mono font-semibold text-slate-100 tabular-nums">
                {metrics.farmingCounts.monster} log
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Agriculture / Bertani</span>
              <span className="font-mono font-semibold text-slate-100 tabular-nums">
                {metrics.farmingCounts.agriculture} log
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Fishing / Memancing</span>
              <span className="font-mono font-semibold text-slate-100 tabular-nums">
                {metrics.farmingCounts.fishing} log
              </span>
            </div>
            {metrics.farmingCounts.other > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Kategori Kustom</span>
                <span className="font-mono font-semibold text-slate-100 tabular-nums">
                  {metrics.farmingCounts.other} log
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Item & Coin Period Summary */}
        <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-200">
              Item & Koin Periode
            </h2>
            <Package className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">Total item diperoleh</span>
              <span className="font-mono text-slate-100 tabular-nums">
                {formatCoins(metrics.itemSummary.totalObtained)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Total item terjual</span>
              <span className="font-mono text-emerald-400 tabular-nums">
                {formatCoins(metrics.itemSummary.totalSold)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Sisa item tersimpan</span>
              <span className="font-mono text-sky-400 tabular-nums">
                {formatCoins(metrics.itemSummary.totalRemaining)}
              </span>
            </div>
            <div className="my-2 border-t border-slate-800/80 pt-2 flex justify-between">
              <span className="text-slate-400">Koin hari ini</span>
              <span className="font-mono font-semibold text-slate-100 tabular-nums">
                +{formatCoins(metrics.coinSummary.todayEarned)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Koin minggu ini</span>
              <span className="font-mono font-semibold text-slate-100 tabular-nums">
                +{formatCoins(metrics.coinSummary.weekEarned)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Koin bulan ini</span>
              <span className="font-mono font-semibold text-slate-100 tabular-nums">
                +{formatCoins(metrics.coinSummary.monthEarned)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Income Chart & Priority Accounts */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5 lg:col-span-2">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Grafik Pendapatan Koin Aktual
              </h2>
              <p className="text-xs text-slate-400">
                Hanya menghitung transaksi penjualan item yang berstatus Completed.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-xl bg-[#0B0F17] p-1 self-start">
              {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setChartPeriod(p)}
                  className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    chartPeriod === p
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {p === 'daily'
                    ? 'Harian'
                    : p === 'weekly'
                    ? 'Mingguan'
                    : 'Bulanan'}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4">
            <IncomeBarChart data={chartData} />
          </div>
        </div>

        {/* Accounts needing Daily Quest */}
        <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Belum Selesai Daily
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('quests')}
                className="flex items-center gap-1 text-xs font-medium text-sky-400 hover:text-sky-300 whitespace-nowrap shrink-0"
              >
                <span>Semua Quest</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Akun aktif yang masih memiliki attempt harian tersisa.
            </p>

            <div className="mt-4 divide-y divide-slate-800/80">
              {incompleteDailyAccounts.length === 0 ? (
                <div className="py-6 text-center text-sm text-emerald-400">
                  Semua akun aktif telah menyelesaikan Daily Quest hari ini.
                </div>
              ) : (
                incompleteDailyAccounts.slice(0, 6).map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => onNavigate('accounts', acc.id)}
                    className="flex min-h-[52px] w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:bg-slate-800/30 rounded-lg px-2 -mx-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                          style={{backgroundColor: acc.color}}
                        />
                        <span className="truncate text-sm font-medium text-slate-100">
                          {acc.name}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400 font-mono tabular-nums">
                        {acc.daily_attempts_used}/{acc.daily_attempts_max} attempt
                        · {acc.daily_completed}/{acc.daily_total} quest
                      </div>
                    </div>
                    <span className="font-mono text-xs font-medium text-sky-400 tabular-nums shrink-0">
                      {formatIDR(
                        coinsToIDR(
                          acc.coin_balance + acc.inventory_value_coins,
                          metrics.financialSummary.coinPricePer1000
                        )
                      )}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-800/80 pt-4">
            <button
              type="button"
              onClick={() => onNavigate('income')}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Coins className="h-3.5 w-3.5 text-amber-400" />
              <span>Penjualan & Kurs</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('statistics')}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
              <span>Profit Farming</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
