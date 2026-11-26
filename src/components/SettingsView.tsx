import React, {useMemo, useRef, useState} from 'react';
import {
  Database,
  Download,
  FileSpreadsheet,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  exportDatasetCSV,
  exportJSONBackup,
  getSettings,
  importAccountsFromCSV,
  importJSONBackup,
  markAutoBackupDone,
  updateCoinPrice,
  updateSettings,
} from '../db/queries';
import {
  exportSQLiteBytes,
  importSQLiteBytes,
  resetToFreshEmptyDatabase,
  resetToSampleDatabase,
} from '../db/sqlite';
import {
  DAY_NAMES_ID,
  downloadBinaryFile,
  downloadTextFile,
  formatDateTimeShort,
} from '../utils/format';
import {ConfirmDialog} from './ConfirmDialog';
import {PWAInstallButton} from './PWAInstallButton';

interface SettingsViewProps {
  refreshKey: number;
  onDataChange: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  refreshKey,
  onDataChange,
}) => {
  const settings = useMemo(() => getSettings(), [refreshKey]);

  const [dailyTime, setDailyTime] = useState(settings.daily_reset_time);
  const [weeklyDay, setWeeklyDay] = useState(String(settings.weekly_reset_day));
  const [weeklyTime, setWeeklyTime] = useState(settings.weekly_reset_time);
  const [coinPrice, setCoinPrice] = useState(
    String(settings.coin_price_per_1000)
  );
  const [backupInterval, setBackupInterval] = useState(
    String(settings.auto_backup_interval_days)
  );

  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmMode, setConfirmMode] = useState<'empty' | 'sample' | null>(
    null
  );

  const jsonInputRef = useRef<HTMLInputElement>(null);
  const sqliteInputRef = useRef<HTMLInputElement>(null);
  const csvAccountsRef = useRef<HTMLInputElement>(null);

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    await updateSettings({
      daily_reset_time: dailyTime,
      weekly_reset_day: Number(weeklyDay),
      weekly_reset_time: weeklyTime,
      auto_backup_interval_days: Number(backupInterval),
    });
    if (Number(coinPrice) !== settings.coin_price_per_1000) {
      await updateCoinPrice(
        Number(coinPrice) || 42000,
        'Diperbarui dari Pengaturan'
      );
    }
    setStatusMsg('Pengaturan jadwal reset, kurs koin, dan backup disimpan.');
    onDataChange();
  };

  const handleDownloadJSON = async () => {
    const json = exportJSONBackup();
    downloadTextFile(
      `game-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`,
      json,
      'application/json'
    );
    await markAutoBackupDone();
    setStatusMsg('Backup JSON berhasil diunduh.');
    onDataChange();
  };

  const handleDownloadSQLite = async () => {
    const bytes = await exportSQLiteBytes();
    downloadBinaryFile(
      `game-tracker-${new Date().toISOString().slice(0, 10)}.sqlite`,
      bytes
    );
    await markAutoBackupDone();
    setStatusMsg('Database SQLite (.sqlite) berhasil diekspor.');
    onDataChange();
  };

  const handleImportJSON = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setStatusMsg('');
    try {
      const text = await file.text();
      await importJSONBackup(text);
      setStatusMsg('Backup JSON berhasil dipulihkan.');
      onDataChange();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memulihkan file JSON.'
      );
    }
    e.target.value = '';
  };

  const handleImportSQLite = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setStatusMsg('');
    try {
      const buf = await file.arrayBuffer();
      await importSQLiteBytes(new Uint8Array(buf));
      setStatusMsg('Database SQLite (.sqlite) berhasil dipulihkan.');
      onDataChange();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'File SQLite tidak valid atau rusak.'
      );
    }
    e.target.value = '';
  };

  const handleImportAccountsCSV = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setStatusMsg('');
    try {
      const text = await file.text();
      const count = await importAccountsFromCSV(text);
      setStatusMsg(`Berhasil mengimpor ${count} akun dari CSV.`);
      onDataChange();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengimpor CSV akun.'
      );
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Reset Schedule & Coin Rate Settings */}
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Jadwal Reset Quest & Kurs Koin
            </h2>
            <p className="text-xs text-slate-400">
              Reset otomatis menggunakan waktu lokal perangkat dan tidak pernah
              menghapus riwayat sebelumnya.
            </p>
          </div>
          <PWAInstallButton />
        </div>

        <form onSubmit={handleSaveSchedule} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Jam Reset Daily Quest
              </label>
              <input
                type="time"
                value={dailyTime}
                onChange={(e) => setDailyTime(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm font-mono text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Hari Reset Weekly Quest
              </label>
              <select
                value={weeklyDay}
                onChange={(e) => setWeeklyDay(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm text-white"
              >
                {DAY_NAMES_ID.map((day, idx) => (
                  <option key={day} value={idx}>
                    {day}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Jam Reset Weekly Quest
              </label>
              <input
                type="time"
                value={weeklyTime}
                onChange={(e) => setWeeklyTime(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm font-mono text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Harga per 1.000 Koin (IDR)
              </label>
              <input
                type="number"
                min={1}
                value={coinPrice}
                onChange={(e) => setCoinPrice(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm font-mono text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 items-end">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Jadwal Pengingat Backup Berkala
              </label>
              <select
                value={backupInterval}
                onChange={(e) => setBackupInterval(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm text-white"
              >
                <option value="0">Nonaktif</option>
                <option value="1">Setiap Hari (1 Hari)</option>
                <option value="7">Setiap Minggu (7 Hari)</option>
                <option value="30">Setiap Bulan (30 Hari)</option>
              </select>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs text-slate-400">
                Backup terakhir:{' '}
                <span className="font-mono text-slate-200">
                  {settings.last_auto_backup_at
                    ? formatDateTimeShort(settings.last_auto_backup_at)
                    : 'Belum pernah'}
                </span>
              </div>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-sky-500 px-5 text-sm font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
              >
                Simpan Pengaturan
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Backup, Restore & CSV Export/Import */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-sky-400" />
            <h3 className="font-display text-base font-semibold text-white">
              Backup & Restore Database Lokal (SQLite / JSON)
            </h3>
          </div>
          <p className="text-xs text-slate-400">
            Seluruh data tersimpan offline di SQLite WASM + IndexedDB perangkat.
            Unduh salinan berkala agar aman saat berpindah perangkat.
          </p>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => void handleDownloadSQLite()}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              <Download className="h-4 w-4" />
              <span>Backup .SQLITE</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadJSON()}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <Download className="h-4 w-4 text-emerald-400" />
              <span>Backup .JSON</span>
            </button>
            <button
              type="button"
              onClick={() => sqliteInputRef.current?.click()}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <Upload className="h-4 w-4 text-sky-400" />
              <span>Restore .SQLITE</span>
            </button>
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <Upload className="h-4 w-4 text-emerald-400" />
              <span>Restore .JSON</span>
            </button>
          </div>

          <input
            ref={sqliteInputRef}
            type="file"
            accept=".sqlite,.db"
            onChange={(e) => void handleImportSQLite(e)}
            className="hidden"
          />
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json"
            onChange={(e) => void handleImportJSON(e)}
            className="hidden"
          />
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-emerald-400" />
            <h3 className="font-display text-base font-semibold text-white">
              Export / Import CSV (Excel Ready)
            </h3>
          </div>
          <p className="text-xs text-slate-400">
            Ekspor tabel ke CSV yang dapat dibuka langsung di Microsoft Excel atau
            Google Sheets, serta impor daftar akun secara massal.
          </p>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {(
              [
                ['accounts', 'CSV Akun'],
                ['inventory', 'CSV Inventory'],
                ['sales', 'CSV Penjualan'],
                ['drops', 'CSV Item Drop'],
                ['coins', 'CSV Mutasi Koin'],
                ['history', 'CSV Riwayat'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() =>
                  downloadTextFile(
                    `game-tracker-${key}-${new Date()
                      .toISOString()
                      .slice(0, 10)}.csv`,
                    exportDatasetCSV(key),
                    'text/csv;charset=utf-8'
                  )
                }
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 px-3 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5 text-sky-400" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={() => csvAccountsRef.current?.click()}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 text-xs font-semibold text-sky-300 hover:bg-sky-500/20"
            >
              <Upload className="h-4 w-4" />
              <span>Import Banyak Akun dari CSV</span>
            </button>
            <input
              ref={csvAccountsRef}
              type="file"
              accept=".csv"
              onChange={(e) => void handleImportAccountsCSV(e)}
              className="hidden"
            />
          </div>
        </div>
      </section>

      {/* Workspace Reset */}
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-slate-400" />
              <h3 className="font-display text-sm font-semibold text-white">
                Manajemen Data Awal
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Mulai dengan database kosong untuk akun Anda sendiri atau muat
              ulang data contoh.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setConfirmMode('sample')}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Muat Data Contoh</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmMode('empty')}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-500/40 px-3.5 text-xs font-medium text-rose-300 hover:bg-rose-500/15"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Mulai dari Kosong</span>
            </button>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={confirmMode !== null}
        title={
          confirmMode === 'empty'
            ? 'Kosongkan Semua Data?'
            : 'Muat Ulang Data Contoh?'
        }
        message={
          confirmMode === 'empty'
            ? 'Semua akun, quest, farming, inventory, dan transaksi saat ini akan dihapus dan diganti dengan database SQLite kosong.'
            : 'Database saat ini akan diganti dengan data simulasi awal (8 akun, quest, farming, inventory, dan penjualan).'
        }
        confirmLabel={confirmMode === 'empty' ? 'Ya, Kosongkan' : 'Ya, Muat Contoh'}
        danger={confirmMode === 'empty'}
        onConfirm={async () => {
          if (confirmMode === 'empty') {
            await resetToFreshEmptyDatabase();
            setStatusMsg('Database telah dikosongkan. Siap diisi akun Anda.');
          } else {
            await resetToSampleDatabase();
            setStatusMsg('Data contoh berhasil dimuat ulang.');
          }
          setConfirmMode(null);
          onDataChange();
        }}
        onCancel={() => setConfirmMode(null)}
      />
    </div>
  );
};
