import React, {useMemo, useState} from 'react';
import {Download, Search} from 'lucide-react';
import {
  exportDatasetCSV,
  getAccounts,
  getActivityHistory,
} from '../db/queries';
import {downloadTextFile, formatDateTimeShort} from '../utils/format';

export const HistoryView: React.FC<{refreshKey: number}> = ({refreshKey}) => {
  const [search, setSearch] = useState('');
  const [filterAccount, setFilterAccount] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const accounts = useMemo(() => getAccounts(), [refreshKey]);
  const logs = useMemo(
    () =>
      getActivityHistory({
        accountId: filterAccount,
        actionType: filterType,
        search,
        startDate,
        endDate,
      }),
    [filterAccount, filterType, search, startDate, endDate, refreshKey]
  );

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-4 sm:p-5 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Riwayat & Log Aktivitas Lengkap
            </h2>
            <p className="text-xs text-slate-400">
              Semua riwayat quest, reset siklus, farming, drop, penjualan, mutasi
              koin, harga, dan stok tetap tersimpan permanen.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `game-tracker-history-${new Date()
                  .toISOString()
                  .slice(0, 10)}.csv`,
                exportDatasetCSV('history'),
                'text/csv;charset=utf-8'
              )
            }
            className="flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-700 px-3.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap self-start sm:self-center"
          >
            <Download className="h-4 w-4 text-sky-400" />
            <span>Export CSV</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 border-t border-slate-800/80 pt-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari item, ringkasan, atau akun..."
              className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] pl-10 pr-3 text-sm text-white focus:border-sky-500 focus:outline-none"
            />
          </div>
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
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="min-h-[42px] rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-xs text-slate-200"
          >
            <option value="all">Semua Jenis Aktivitas</option>
            <option value="quest">Progress Quest</option>
            <option value="quest_reset">Reset Quest</option>
            <option value="farming">Farming</option>
            <option value="drop">Item Drop</option>
            <option value="sale">Penjualan Item</option>
            <option value="coin_in">Koin Masuk</option>
            <option value="coin_out">Koin Keluar</option>
            <option value="coin_sold">Penjualan Koin</option>
            <option value="price_change">Perubahan Harga</option>
            <option value="inventory_adjust">Perubahan Stok</option>
            <option value="account">Akun</option>
            <option value="backup">Backup / Import</option>
          </select>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="min-h-[42px] rounded-xl border border-slate-700 bg-[#0B0F17] px-2 text-xs font-mono text-white"
              aria-label="Tanggal mulai"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="min-h-[42px] rounded-xl border border-slate-700 bg-[#0B0F17] px-2 text-xs font-mono text-white"
              aria-label="Tanggal selesai"
            />
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
        {logs.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">
            Tidak ada log aktivitas yang sesuai filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {logs.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-100">
                    {entry.summary}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="text-sky-400">{entry.account_name}</span>
                    {entry.category && (
                      <>
                        <span>·</span>
                        <span>{entry.category}</span>
                      </>
                    )}
                    {entry.details && (
                      <>
                        <span>·</span>
                        <span>{entry.details}</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                  {formatDateTimeShort(entry.created_at)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
