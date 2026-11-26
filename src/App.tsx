import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  BarChart3,
  CheckSquare,
  Coins,
  Download,
  History,
  LayoutDashboard,
  Menu,
  Package,
  Pickaxe,
  Settings,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {AccountsView} from './components/AccountsView';
import {DashboardView} from './components/DashboardView';
import {FarmingView} from './components/FarmingView';
import {HistoryView} from './components/HistoryView';
import {IncomeView} from './components/IncomeView';
import {InventoryView} from './components/InventoryView';
import {PWAInstallButton} from './components/PWAInstallButton';
import {QuestsView} from './components/QuestsView';
import {SettingsView} from './components/SettingsView';
import {StatisticsView} from './components/StatisticsView';
import {
  checkAndApplyQuestAutoReset,
  exportJSONBackup,
  getSettings,
  markAutoBackupDone,
} from './db/queries';
import {getDb} from './db/sqlite';
import {useOnlineStatus} from './hooks/useOnlineStatus';
import {NavTab} from './types/game';
import {downloadTextFile} from './utils/format';

const BOTTOM_NAV_ITEMS: {
  id: NavTab;
  label: string;
  icon: React.FC<{className?: string}>;
}[] = [
  {id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard},
  {id: 'accounts', label: 'Accounts', icon: Users},
  {id: 'inventory', label: 'Inventory', icon: Package},
  {id: 'income', label: 'Income', icon: Coins},
  {id: 'statistics', label: 'Statistics', icon: BarChart3},
];

const EXTRA_NAV_ITEMS: {
  id: NavTab;
  label: string;
  icon: React.FC<{className?: string}>;
}[] = [
  {id: 'quests', label: 'Quest Management', icon: CheckSquare},
  {id: 'farming', label: 'Farming Activities', icon: Pickaxe},
  {id: 'history', label: 'Sales & History', icon: History},
  {id: 'settings', label: 'Settings', icon: Settings},
];

const PAGE_TITLES: Record<NavTab, string> = {
  dashboard: 'Dashboard',
  accounts: 'Account Manager',
  inventory: 'Inventory & Item Drops',
  income: 'Penjualan, Koin & Rupiah',
  statistics: 'Analisis Profit & Perbandingan',
  quests: 'Daily & Weekly Quests',
  farming: 'Farming Activities',
  history: 'Riwayat & Log Aktivitas',
  settings: 'Pengaturan & Backup',
};

export default function App() {
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState('');
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(
    null
  );
  const [refreshKey, setRefreshKey] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [resetToast, setResetToast] = useState('');
  const [dismissBackupBanner, setDismissBackupBanner] = useState(false);

  const isOnline = useOnlineStatus();

  const triggerRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await getDb();
        const resetRes = await checkAndApplyQuestAutoReset();
        if (!mounted) return;
        if (resetRes.dailyResetTriggered || resetRes.weeklyResetTriggered) {
          const msgs: string[] = [];
          if (resetRes.dailyResetTriggered) msgs.push('Daily Quest');
          if (resetRes.weeklyResetTriggered) msgs.push('Weekly Quest');
          setResetToast(
            `${msgs.join(' & ')} otomatis di-reset ke siklus baru.`
          );
        }
        setReady(true);
      } catch (err) {
        if (!mounted) return;
        setInitError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat database SQLite lokal.'
        );
      }
    })();

    const interval = window.setInterval(async () => {
      if (!mounted) return;
      try {
        const res = await checkAndApplyQuestAutoReset();
        if (res.dailyResetTriggered || res.weeklyResetTriggered) {
          setResetToast('Siklus quest baru dimulai. Progress otomatis di-reset.');
          setRefreshKey((k) => k + 1);
        }
      } catch {
        // ignore if db not ready
      }
    }, 60000);

    return () => {
      mounted = false;
      window.clearInterval(interval);
    };
  }, []);

  const settings = useMemo(() => {
    if (!ready) {
      return {
        daily_reset_time: '05:00',
        weekly_reset_day: 1,
        weekly_reset_time: '05:00',
        coin_price_per_1000: 42000,
        auto_backup_interval_days: 7,
        last_auto_backup_at: '',
        last_daily_cycle_seen: '',
        last_weekly_cycle_seen: '',
      };
    }
    return getSettings();
  }, [ready, refreshKey]);

  const isBackupDue = useMemo(() => {
    if (!ready || dismissBackupBanner) return false;
    if (settings.auto_backup_interval_days <= 0) return false;
    if (!settings.last_auto_backup_at) return false;
    const last = new Date(settings.last_auto_backup_at).getTime();
    if (Number.isNaN(last)) return false;
    const diffDays = (Date.now() - last) / (1000 * 60 * 60 * 24);
    return diffDays >= settings.auto_backup_interval_days;
  }, [ready, settings, dismissBackupBanner]);

  const handleNavigate = (tab: NavTab, accountId?: string) => {
    setActiveTab(tab);
    if (accountId !== undefined) {
      setSelectedAccountId(accountId);
    } else if (tab !== 'accounts') {
      setSelectedAccountId(null);
    }
    setMobileMenuOpen(false);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  if (initError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0F17] p-6 text-center">
        <div className="max-w-md rounded-2xl border border-rose-500/40 bg-[#121826] p-6">
          <h1 className="font-display text-lg font-bold text-white">
            Database Gagal Dimuat
          </h1>
          <p className="mt-2 text-sm text-rose-300">{initError}</p>
        </div>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0F17] p-6">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-slate-700 border-t-sky-400" />
          <div className="font-display text-sm font-semibold text-slate-300">
            Menyiapkan Database SQLite Lokal...
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:border-r lg:border-slate-800 lg:bg-[#0E1420]">
        <div className="flex h-16 items-center px-6 border-b border-slate-800/80">
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            Game Tracker
          </span>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
          <div>
            <div className="px-3 mb-2 text-xs font-medium text-slate-500">
              Menu Utama
            </div>
            <div className="space-y-1">
              {BOTTOM_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-sky-500/15 text-sky-400 font-semibold'
                        : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="px-3 mb-2 text-xs font-medium text-slate-500">
              Operasional & Data
            </div>
            <div className="space-y-1">
              {EXTRA_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-sky-500/15 text-sky-400 font-semibold'
                        : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="border-t border-slate-800/80 p-4">
          <PWAInstallButton />
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex flex-1 flex-col lg:pl-64">
        {/* Compact Top Bar (Mobile <= 52px, Desktop 64px) */}
        <header className="sticky top-0 z-30 flex h-[52px] lg:h-16 items-center justify-between gap-4 border-b border-slate-800/90 bg-[#0B0F17]/90 px-4 sm:px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-base font-bold text-white lg:hidden whitespace-nowrap shrink-0">
              Game Tracker
            </span>
            <span className="hidden text-slate-600 lg:inline">/</span>
            <h1 className="truncate font-display text-sm sm:text-base font-semibold text-slate-100">
              {PAGE_TITLES[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && (
              <span className="flex items-center gap-1.5 text-xs text-amber-400 whitespace-nowrap">
                <WifiOff className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Mode Offline</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => handleNavigate('quests')}
              className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-700 px-3 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <CheckSquare className="h-3.5 w-3.5 text-sky-400" />
              <span>Quests</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('farming')}
              className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
            >
              <Pickaxe className="h-3.5 w-3.5" />
              <span>Farming</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-200 hover:bg-slate-800 lg:hidden"
              aria-label="Menu lainnya"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Notifications (Auto-Reset / Backup Due) */}
        {(resetToast || isBackupDue) && (
          <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6 space-y-2">
            {resetToast && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200">
                <span>{resetToast}</span>
                <button
                  type="button"
                  onClick={() => setResetToast('')}
                  className="text-sky-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            {isBackupDue && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
                <span>
                  Jadwal backup berkala Anda sudah tiba. Simpan cadangan data
                  SQLite/JSON.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      downloadTextFile(
                        `game-tracker-backup-${new Date()
                          .toISOString()
                          .slice(0, 10)}.json`,
                        exportJSONBackup(),
                        'application/json'
                      );
                      await markAutoBackupDone();
                      triggerRefresh();
                    }}
                    className="flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1 font-semibold text-slate-950"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Backup Sekarang</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDismissBackupBanner(true)}
                    className="text-amber-300 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Active View Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 pb-24 sm:px-6 lg:pb-8">
          {activeTab === 'dashboard' && (
            <DashboardView
              refreshKey={refreshKey}
              dailyResetTime={settings.daily_reset_time}
              weeklyResetDay={settings.weekly_reset_day}
              weeklyResetTime={settings.weekly_reset_time}
              onNavigate={handleNavigate}
            />
          )}
          {activeTab === 'accounts' && (
            <AccountsView
              refreshKey={refreshKey}
              selectedAccountId={selectedAccountId}
              onSelectAccount={setSelectedAccountId}
              onDataChange={triggerRefresh}
            />
          )}
          {activeTab === 'quests' && (
            <QuestsView
              refreshKey={refreshKey}
              onDataChange={triggerRefresh}
              onOpenSettings={() => handleNavigate('settings')}
            />
          )}
          {activeTab === 'farming' && (
            <FarmingView
              refreshKey={refreshKey}
              onDataChange={triggerRefresh}
            />
          )}
          {activeTab === 'inventory' && (
            <InventoryView
              refreshKey={refreshKey}
              onDataChange={triggerRefresh}
            />
          )}
          {activeTab === 'income' && (
            <IncomeView
              refreshKey={refreshKey}
              onDataChange={triggerRefresh}
            />
          )}
          {activeTab === 'statistics' && (
            <StatisticsView
              refreshKey={refreshKey}
              onOpenAccount={(id) => handleNavigate('accounts', id)}
            />
          )}
          {activeTab === 'history' && <HistoryView refreshKey={refreshKey} />}
          {activeTab === 'settings' && (
            <SettingsView
              refreshKey={refreshKey}
              onDataChange={triggerRefresh}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed 5-Tab Bottom Navigation */}
      <nav
        aria-label="Navigasi utama"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-800 bg-[#0E1420]/95 backdrop-blur-md lg:hidden pb-safe"
      >
        <div className="grid h-14 grid-cols-5 items-center">
          {BOTTOM_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`flex h-full flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-sky-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[10px] font-medium tracking-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Extra Access Bottom Sheet */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/70 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl border-t border-slate-800 bg-[#121826] p-5 pb-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-700" />
            <div className="flex items-center justify-between mb-3">
              <span className="font-display text-base font-semibold text-white">
                Menu Operasional & Data
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-1.5">
              {EXTRA_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl px-4 text-sm font-medium ${
                      active
                        ? 'bg-sky-500/15 text-sky-400 font-semibold'
                        : 'bg-[#0B0F17] text-slate-200'
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 pt-3 border-t border-slate-800">
              <PWAInstallButton />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
