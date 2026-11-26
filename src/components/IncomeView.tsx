import React, {useMemo, useState} from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  History,
  Plus,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import {
  createItemSale,
  getAccounts,
  getCoinPriceHistory,
  getCoinTransactions,
  getDashboardMetrics,
  getIndividualInventory,
  getItemSales,
  getSettings,
  recordCoinTransaction,
  transitionSaleStatus,
  updateCoinPrice,
} from '../db/queries';
import {ItemSale, SaleStatus} from '../types/game';
import {
  coinsToIDR,
  formatCoins,
  formatDateTimeShort,
  formatIDR,
  toLocalDateTimeInput,
} from '../utils/format';
import {ConfirmDialog} from './ConfirmDialog';

interface IncomeViewProps {
  refreshKey: number;
  onDataChange: () => void;
}

export const IncomeView: React.FC<IncomeViewProps> = ({
  refreshKey,
  onDataChange,
}) => {
  const [subTab, setSubTab] = useState<'sales' | 'coins' | 'converter'>(
    'sales'
  );
  const [filterAccount, setFilterAccount] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  // New Sale Modal
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [selectedLotId, setSelectedLotId] = useState('');
  const [saleQty, setSaleQty] = useState('1');
  const [saleUnitPrice, setSaleUnitPrice] = useState('0');
  const [saleBuyer, setSaleBuyer] = useState('');
  const [saleStatus, setSaleStatus] = useState<SaleStatus>('Completed');
  const [saleAt, setSaleAt] = useState(toLocalDateTimeInput());
  const [saleNotes, setSaleNotes] = useState('');
  const [saleError, setSaleError] = useState('');

  // Reversal / Transition confirm
  const [reversalTarget, setReversalTarget] = useState<ItemSale | null>(null);

  // Coin In / Out / Sold Modal
  const [coinModalOpen, setCoinModalOpen] = useState(false);
  const [coinTxType, setCoinTxType] = useState<
    'coin_sold' | 'coin_in' | 'coin_out'
  >('coin_sold');
  const [coinAccountId, setCoinAccountId] = useState('');
  const [coinAmount, setCoinAmount] = useState('1000');
  const [coinActualIdr, setCoinActualIdr] = useState('42000');
  const [coinCounterparty, setCoinCounterparty] = useState('');
  const [coinNotes, setCoinNotes] = useState('');
  const [coinAt, setCoinAt] = useState(toLocalDateTimeInput());
  const [coinError, setCoinError] = useState('');

  // Converter & Price Update
  const settings = useMemo(() => getSettings(), [refreshKey]);
  const [calcCoins, setCalcCoins] = useState('10000');
  const [newCoinRate, setNewCoinRate] = useState(
    String(settings.coin_price_per_1000)
  );
  const [rateNote, setRateNote] = useState('');
  const [rateSavedMsg, setRateSavedMsg] = useState('');

  const accounts = useMemo(() => getAccounts(), [refreshKey]);
  const metrics = useMemo(() => getDashboardMetrics(), [refreshKey]);
  const availableLots = useMemo(
    () => getIndividualInventory().filter((l) => l.remaining_stock > 0),
    [refreshKey]
  );
  const sales = useMemo(
    () => getItemSales({accountId: filterAccount, status: filterStatus}),
    [filterAccount, filterStatus, refreshKey]
  );
  const coinTxs = useMemo(
    () => getCoinTransactions({accountId: filterAccount}),
    [filterAccount, refreshKey]
  );
  const coinPriceHistory = useMemo(() => getCoinPriceHistory(), [refreshKey]);

  // Income breakdown by source & account & item (Completed sales only)
  const completedSales = useMemo(
    () => getItemSales({status: 'Completed'}),
    [refreshKey]
  );

  const incomeBySource = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of completedSales) {
      map.set(
        s.source_category,
        (map.get(s.source_category) || 0) + s.coins_received
      );
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [completedSales]);

  const incomeByItem = useMemo(() => {
    const map = new Map<string, {qty: number; coins: number}>();
    for (const s of completedSales) {
      const cur = map.get(s.item_name) || {qty: 0, coins: 0};
      cur.qty += s.quantity;
      cur.coins += s.coins_received;
      map.set(s.item_name, cur);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].coins - a[1].coins);
  }, [completedSales]);

  const openNewSale = () => {
    const first = availableLots[0];
    setSelectedLotId(first?.id || '');
    setSaleQty('1');
    setSaleUnitPrice(String(first?.current_price || 0));
    setSaleBuyer('');
    setSaleStatus('Completed');
    setSaleAt(toLocalDateTimeInput());
    setSaleNotes('');
    setSaleError('');
    setSaleModalOpen(true);
  };

  const handleLotChange = (lotId: string) => {
    setSelectedLotId(lotId);
    const found = availableLots.find((l) => l.id === lotId);
    if (found) {
      setSaleUnitPrice(String(found.current_price));
    }
  };

  const handleSaleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaleError('');
    if (!selectedLotId) {
      setSaleError('Tidak ada stok item tersisa untuk dijual.');
      return;
    }
    try {
      await createItemSale({
        inventoryId: selectedLotId,
        quantity: Number(saleQty) || 1,
        unitPrice: Number(saleUnitPrice) || 0,
        buyerName: saleBuyer,
        status: saleStatus,
        soldAt: saleAt,
        notes: saleNotes,
      });
      setSaleModalOpen(false);
      onDataChange();
    } catch (err) {
      setSaleError(err instanceof Error ? err.message : 'Gagal mencatat penjualan.');
    }
  };

  const openCoinModal = (type: 'coin_sold' | 'coin_in' | 'coin_out') => {
    setCoinTxType(type);
    setCoinAccountId(accounts[0]?.id || '');
    setCoinAmount('1000');
    setCoinActualIdr(String(settings.coin_price_per_1000));
    setCoinCounterparty('');
    setCoinNotes('');
    setCoinAt(toLocalDateTimeInput());
    setCoinError('');
    setCoinModalOpen(true);
  };

  const handleCoinTxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCoinError('');
    try {
      await recordCoinTransaction({
        accountId: coinAccountId || accounts[0]?.id,
        txType: coinTxType,
        amountCoins: Number(coinAmount) || 0,
        actualIdrReceived:
          coinTxType === 'coin_sold' ? Number(coinActualIdr) || 0 : 0,
        counterparty: coinCounterparty,
        notes: coinNotes,
        txAt: coinAt,
      });
      setCoinModalOpen(false);
      onDataChange();
    } catch (err) {
      setCoinError(
        err instanceof Error ? err.message : 'Gagal menyimpan transaksi koin.'
      );
    }
  };

  const handleSaveCoinRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Math.max(0, Number(newCoinRate) || 0);
    await updateCoinPrice(rate, rateNote);
    setRateNote('');
    setRateSavedMsg(`Kurs koin diperbarui ke ${formatIDR(rate)} / 1.000 koin.`);
    onDataChange();
  };

  return (
    <div className="space-y-5">
      {/* Separated 3-Pillar Valuation Banner (Section K) */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
          <div className="text-xs text-slate-400">
            1. Estimasi Nilai Item (Belum Terjual)
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-indigo-300 tabular-nums">
            {formatCoins(metrics.itemSummary.estimatedInventoryCoins)} koin
          </div>
          <div className="mt-1 text-xs font-mono text-slate-400 tabular-nums">
            {formatIDR(metrics.financialSummary.inventoryValueIdr)} · Tidak
            dihitung sbg pendapatan aktual
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
          <div className="text-xs text-slate-400">
            2. Pendapatan Aktual (Penjualan Completed)
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {formatCoins(metrics.coinSummary.totalEarned)} koin
          </div>
          <div className="mt-1 text-xs font-mono text-slate-400 tabular-nums">
            Histori kurs: {formatIDR(metrics.financialSummary.actualIncomeIdrEstimate)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
          <div className="text-xs text-slate-400">
            3. Total Wealth (Saldo Koin + Item Tersisa)
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-sky-400 tabular-nums">
            {formatIDR(metrics.financialSummary.totalWealthIdr)}
          </div>
          <div className="mt-1 text-xs font-mono text-slate-400 tabular-nums">
            Saldo {formatCoins(metrics.coinSummary.currentBalance)} koin +{' '}
            {formatCoins(metrics.itemSummary.estimatedInventoryCoins)} koin item
          </div>
        </div>
      </section>

      {/* Sub-navigation & Quick Actions */}
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-[#121826] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 rounded-xl bg-[#0B0F17] p-1 overflow-x-auto self-start">
          {(
            [
              ['sales', 'Penjualan Item'],
              ['coins', 'Mutasi & Income Koin'],
              ['converter', 'Konverter & Kurs IDR'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubTab(k)}
              className={`min-h-[40px] rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                subTab === k
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openNewSale}
            className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Catat Penjualan Item</span>
          </button>
          <button
            type="button"
            onClick={() => openCoinModal('coin_sold')}
            className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 whitespace-nowrap"
          >
            <ArrowUpRight className="h-4 w-4" />
            <span>Jual Koin ke IDR</span>
          </button>
        </div>
      </section>

      {/* TAB 1: ITEM SALES MANAGEMENT */}
      {subTab === 'sales' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterAccount}
              onChange={(e) => setFilterAccount(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-700 bg-[#121826] px-3 text-xs text-slate-200"
            >
              <option value="all">Semua Akun</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#121826] p-1">
              {(['all', 'Completed', 'Pending', 'Cancelled'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFilterStatus(st)}
                    className={`min-h-[34px] rounded-lg px-3 text-xs font-medium whitespace-nowrap ${
                      filterStatus === st
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {st === 'all' ? 'Semua Status' : st}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#121826] overflow-hidden">
            {sales.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-400">
                Belum ada transaksi penjualan item.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-xs text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Item & Akun</th>
                      <th className="px-4 py-3 font-medium">Sumber</th>
                      <th className="px-4 py-3 text-right font-medium">Qty</th>
                      <th className="px-4 py-3 text-right font-medium">Total</th>
                      <th className="px-4 py-3 font-medium">Pembeli</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {sales.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3">
                          <div className="font-medium text-white">
                            {s.item_name}
                          </div>
                          <div className="text-xs text-slate-400">
                            {s.account_name} ·{' '}
                            <span className="font-mono">
                              {formatDateTimeShort(s.sold_at)}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-300">
                          {s.source_category}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-200 tabular-nums">
                          {s.quantity}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          <div
                            className={
                              s.status === 'Completed'
                                ? 'font-semibold text-emerald-400'
                                : 'text-slate-300'
                            }
                          >
                            {formatCoins(
                              s.status === 'Completed'
                                ? s.coins_received
                                : s.total_price
                            )}{' '}
                            koin
                          </div>
                          <div className="text-[11px] text-slate-500">
                            @{formatCoins(s.unit_price)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-300">
                          {s.buyer_name || '-'}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium">
                          <span
                            className={
                              s.status === 'Completed'
                                ? 'text-emerald-400'
                                : s.status === 'Pending'
                                ? 'text-amber-400'
                                : 'text-rose-400'
                            }
                          >
                            {s.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {s.status === 'Pending' && (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void transitionSaleStatus(
                                    s.id,
                                    'Completed'
                                  ).then(onDataChange)
                                }
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Selesaikan</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void transitionSaleStatus(
                                    s.id,
                                    'Cancelled'
                                  ).then(onDataChange)
                                }
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700 px-2.5 text-xs text-slate-300 hover:bg-slate-800"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span>Batal</span>
                              </button>
                            </div>
                          )}
                          {s.status === 'Completed' && (
                            <button
                              type="button"
                              onClick={() => setReversalTarget(s)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 text-xs text-rose-300 hover:bg-rose-500/15 whitespace-nowrap"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Reversal</span>
                            </button>
                          )}
                          {s.status === 'Cancelled' && (
                            <span className="text-xs text-slate-500">-</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: COIN INCOME TRACKER & MUTATIONS */}
      {subTab === 'coins' && (
        <div className="space-y-5">
          {/* 3 Coin Metrics Separated */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-800 bg-[#121826] p-4">
              <div className="text-xs text-slate-400">
                Total Coin Earned (Penjualan Item)
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-emerald-400 tabular-nums">
                {formatCoins(metrics.coinSummary.totalEarned)} koin
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-[#121826] p-4">
              <div className="text-xs text-slate-400">
                Total Coin Sold (Dijual ke Pembeli)
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-amber-300 tabular-nums">
                {formatCoins(metrics.coinSummary.totalSold)} koin
              </div>
              <div className="text-xs font-mono text-slate-400 tabular-nums">
                Uang diterima:{' '}
                {formatIDR(metrics.financialSummary.actualIdrFromCoinSales)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-[#121826] p-4">
              <div className="text-xs text-slate-400">
                Current Coin Balance (Saldo Saat Ini)
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-sky-400 tabular-nums">
                {formatCoins(metrics.coinSummary.currentBalance)} koin
              </div>
              <div className="text-xs font-mono text-slate-400 tabular-nums">
                Nilai saat ini:{' '}
                {formatIDR(metrics.financialSummary.coinBalanceIdr)}
              </div>
            </div>
          </div>

          {/* Breakdown by Activity & Item */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
              <h3 className="font-display text-sm font-semibold text-white">
                Pendapatan Berdasarkan Aktivitas Asal
              </h3>
              <div className="mt-3 divide-y divide-slate-800/80">
                {incomeBySource.map(([src, coins]) => (
                  <div
                    key={src}
                    className="flex items-center justify-between py-2.5 text-xs"
                  >
                    <span className="text-slate-200">{src}</span>
                    <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                      +{formatCoins(coins)} koin
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
              <h3 className="font-display text-sm font-semibold text-white">
                Pendapatan Berdasarkan Item
              </h3>
              <div className="mt-3 divide-y divide-slate-800/80">
                {incomeByItem.slice(0, 6).map(([name, info]) => (
                  <div
                    key={name}
                    className="flex items-center justify-between py-2.5 text-xs"
                  >
                    <span className="text-slate-200">
                      {name}{' '}
                      <span className="text-slate-400 font-mono">
                        ({info.qty} terjual)
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-sky-400 tabular-nums">
                      +{formatCoins(info.coins)} koin
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Coin In / Out Buttons & Ledger */}
          <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-base font-semibold text-white">
                Riwayat Transaksi Koin Masuk & Keluar
              </h3>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openCoinModal('coin_in')}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-500/40 px-3 text-xs font-medium text-emerald-300 hover:bg-emerald-500/10"
                >
                  <ArrowDownLeft className="h-3.5 w-3.5" />
                  <span>Koin Masuk</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCoinModal('coin_out')}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-500/40 px-3 text-xs font-medium text-rose-300 hover:bg-rose-500/10"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  <span>Koin Keluar</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCoinModal('coin_sold')}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-amber-400 px-3 text-xs font-semibold text-slate-950 hover:bg-amber-300"
                >
                  <span>Catat Jual Koin (IDR)</span>
                </button>
              </div>
            </div>

            <div className="mt-4 divide-y divide-slate-800/80">
              {coinTxs.map((tx) => (
                <div
                  key={tx.id}
                  className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium text-white">
                        {tx.account_name}
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className="text-slate-300">
                        {tx.notes || tx.tx_type}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400 font-mono tabular-nums">
                      {formatDateTimeShort(tx.tx_at)} · Snapshot kurs: Rp
                      {formatCoins(tx.idr_rate_per_1000)}/1k (Est.{' '}
                      {formatIDR(
                        coinsToIDR(tx.amount_coins, tx.idr_rate_per_1000)
                      )}
                      )
                      {tx.tx_type === 'coin_sold' &&
                        ` · Aktual diterima: ${formatIDR(
                          tx.actual_idr_received
                        )}`}
                    </div>
                  </div>
                  <div
                    className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
                      tx.direction === 'in'
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {tx.direction === 'in' ? '+' : '-'}
                    {formatCoins(tx.amount_coins)} koin
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: COIN TO RUPIAH CONVERTER & HISTORICAL RATES */}
      {subTab === 'converter' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5 space-y-5">
            <div className="flex items-center gap-2">
              <Calculator className="h-5 w-5 text-sky-400" />
              <h3 className="font-display text-base font-semibold text-white">
                Kalkulator Konversi Koin ke Rupiah
              </h3>
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-slate-300">
                Jumlah Koin Game
              </label>
              <input
                type="number"
                min={0}
                value={calcCoins}
                onChange={(e) => setCalcCoins(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-4 text-lg font-mono text-white focus:border-sky-500 focus:outline-none"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                {[1000, 5000, 10000, 50000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCalcCoins(String(preset))}
                    className="rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-xs font-mono text-slate-300 hover:border-sky-500/60 hover:text-white"
                  >
                    {formatCoins(preset)}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-4">
              <div className="text-xs text-slate-400">
                Nilai Rupiah (Kurs aktif Rp
                {formatCoins(settings.coin_price_per_1000)} / 1.000 koin)
              </div>
              <div className="mt-1 font-display text-3xl font-bold text-sky-400 tabular-nums">
                {formatIDR(
                  coinsToIDR(Number(calcCoins) || 0, settings.coin_price_per_1000)
                )}
              </div>
            </div>

            <form
              onSubmit={handleSaveCoinRate}
              className="space-y-3 border-t border-slate-800 pt-4"
            >
              <h4 className="text-sm font-semibold text-slate-200">
                Perbarui Harga Koin (per 1.000 Koin)
              </h4>
              {rateSavedMsg && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                  {rateSavedMsg}
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="number"
                  min={1}
                  value={newCoinRate}
                  onChange={(e) => setNewCoinRate(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm font-mono text-white"
                  required
                />
                <input
                  type="text"
                  value={rateNote}
                  onChange={(e) => setRateNote(e.target.value)}
                  placeholder="Catatan perubahan kurs..."
                  className="min-h-[44px] rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm text-white"
                />
              </div>
              <p className="text-xs text-slate-400">
                Transaksi lama tetap menggunakan kurs historis pada saat
                transaksi dicatat.
              </p>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-sky-500 px-5 text-sm font-semibold text-slate-950 hover:bg-sky-400"
              >
                Simpan Kurs Baru
              </button>
            </form>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5 space-y-5">
            <div>
              <div className="flex items-center gap-2">
                <History className="h-5 w-5 text-indigo-400" />
                <h3 className="font-display text-base font-semibold text-white">
                  Riwayat Perubahan Harga Koin
                </h3>
              </div>
              <div className="mt-3 divide-y divide-slate-800/80 max-h-60 overflow-y-auto">
                {coinPriceHistory.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between py-2.5 text-xs"
                  >
                    <div>
                      <div className="text-slate-200">{h.note || 'Update kurs'}</div>
                      <div className="text-slate-500 font-mono">
                        {formatDateTimeShort(h.effective_at)}
                      </div>
                    </div>
                    <div className="font-mono font-semibold text-sky-400 tabular-nums">
                      {formatIDR(h.price_per_1000_idr)} / 1k
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4">
              <h4 className="font-display text-sm font-semibold text-white">
                Nilai Saldo Koin per Akun
              </h4>
              <div className="mt-3 divide-y divide-slate-800/80 max-h-60 overflow-y-auto">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex items-center justify-between py-2 text-xs"
                  >
                    <span className="text-slate-200">{acc.name}</span>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {formatCoins(acc.coin_balance)} koin ·{' '}
                      <span className="text-sky-400 font-semibold">
                        {formatIDR(
                          coinsToIDR(
                            acc.coin_balance,
                            settings.coin_price_per_1000
                          )
                        )}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Sale Modal */}
      {saleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">
                Catat Penjualan Item
              </h3>
              <button
                type="button"
                onClick={() => setSaleModalOpen(false)}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaleSubmit} className="mt-4 space-y-3.5">
              {saleError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {saleError}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  Pilih Akun & Item dari Inventory *
                </label>
                <select
                  value={selectedLotId}
                  onChange={(e) => handleLotChange(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-xs text-white"
                >
                  {availableLots.length === 0 && (
                    <option value="">Tidak ada stok tersisa</option>
                  )}
                  {availableLots.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.account_name} — {l.item_name} ({l.source_category}) · Sisa{' '}
                      {l.remaining_stock}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Jumlah Dijual
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={saleQty}
                    onChange={(e) => setSaleQty(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm font-mono text-white"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Harga / Unit (Koin)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={saleUnitPrice}
                    onChange={(e) => setSaleUnitPrice(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm font-mono text-white"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Status
                  </label>
                  <select
                    value={saleStatus}
                    onChange={(e) => setSaleStatus(e.target.value as SaleStatus)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm text-white"
                  >
                    <option value="Completed">Completed</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Pembeli (Opsional)
                  </label>
                  <input
                    type="text"
                    value={saleBuyer}
                    onChange={(e) => setSaleBuyer(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm text-white"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  Tanggal Transaksi
                </label>
                <input
                  type="datetime-local"
                  value={saleAt}
                  onChange={(e) => setSaleAt(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm font-mono text-white"
                />
              </div>
              <div className="flex justify-between rounded-xl border border-slate-800 bg-[#0B0F17] px-3.5 py-2.5 text-xs">
                <span className="text-slate-400">Total Pendapatan</span>
                <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                  {formatCoins(
                    (Number(saleQty) || 0) * (Number(saleUnitPrice) || 0)
                  )}{' '}
                  koin
                </span>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSaleModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-700 px-4 text-sm text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-emerald-500 px-5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  Simpan Penjualan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Coin In/Out/Sold Modal */}
      {coinModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#121826] p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">
                {coinTxType === 'coin_sold'
                  ? 'Catat Penjualan Koin ke IDR'
                  : coinTxType === 'coin_in'
                  ? 'Catat Koin Masuk'
                  : 'Catat Koin Keluar'}
              </h3>
              <button
                type="button"
                onClick={() => setCoinModalOpen(false)}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCoinTxSubmit} className="mt-4 space-y-3.5">
              {coinError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {coinError}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs text-slate-300">Akun</label>
                <select
                  value={coinAccountId}
                  onChange={(e) => setCoinAccountId(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm text-white"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} (Saldo: {formatCoins(a.coin_balance)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  Jumlah Koin
                </label>
                <input
                  type="number"
                  min={1}
                  value={coinAmount}
                  onChange={(e) => {
                    setCoinAmount(e.target.value);
                    if (coinTxType === 'coin_sold') {
                      setCoinActualIdr(
                        String(
                          Math.round(
                            coinsToIDR(
                              Number(e.target.value) || 0,
                              settings.coin_price_per_1000
                            )
                          )
                        )
                      );
                    }
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm font-mono text-white"
                  required
                />
              </div>
              {coinTxType === 'coin_sold' && (
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Uang Aktual Diterima (IDR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={coinActualIdr}
                    onChange={(e) => setCoinActualIdr(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm font-mono text-white"
                    required
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  {coinTxType === 'coin_sold' ? 'Pembeli' : 'Pihak / Keperluan'}
                </label>
                <input
                  type="text"
                  value={coinCounterparty}
                  onChange={(e) => setCoinCounterparty(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  Tanggal
                </label>
                <input
                  type="datetime-local"
                  value={coinAt}
                  onChange={(e) => setCoinAt(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm font-mono text-white"
                />
              </div>
              <input
                type="text"
                value={coinNotes}
                onChange={(e) => setCoinNotes(e.target.value)}
                placeholder="Catatan tambahan..."
                className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-xs text-white"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCoinModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-700 px-4 text-sm text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-sky-500 px-5 text-sm font-semibold text-slate-950 hover:bg-sky-400"
                >
                  Simpan Transaksi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!reversalTarget}
        title="Batalkan & Reversal Penjualan?"
        message={`Transaksi penjualan ${reversalTarget?.quantity}x ${reversalTarget?.item_name} (${formatCoins(
          reversalTarget?.coins_received || 0
        )} koin) akan dibatalkan. Stok item dikembalikan ke inventory dan saldo koin akun dikurangi sesuai nominal transaksi.`}
        confirmLabel="Ya, Lakukan Reversal"
        onConfirm={async () => {
          if (reversalTarget) {
            await transitionSaleStatus(reversalTarget.id, 'Cancelled');
            setReversalTarget(null);
            onDataChange();
          }
        }}
        onCancel={() => setReversalTarget(null)}
      />
    </div>
  );
};
