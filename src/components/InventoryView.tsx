import React, {useMemo, useState} from 'react';
import {
  DollarSign,
  Edit3,
  History,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import {
  addItemDrop,
  adjustInventoryUsage,
  createCategory,
  createItemSale,
  deleteItemDrop,
  getAccounts,
  getCategories,
  getGlobalInventory,
  getIndividualInventory,
  getItemDrops,
  getItemPriceHistory,
  getItems,
  getSettings,
  updateItemDropQuantity,
  updateItemPrice,
} from '../db/queries';
import {InventoryLot, ItemDropRecord, SaleStatus} from '../types/game';
import {
  coinsToIDR,
  formatCoins,
  formatDateTimeShort,
  formatIDR,
  toLocalDateTimeInput,
} from '../utils/format';
import {ConfirmDialog} from './ConfirmDialog';

interface InventoryViewProps {
  refreshKey: number;
  onDataChange: () => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  refreshKey,
  onDataChange,
}) => {
  const [subView, setSubView] = useState<'global' | 'individual' | 'drops'>(
    'global'
  );
  const [search, setSearch] = useState('');
  const [filterAccount, setFilterAccount] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterSource, setFilterSource] = useState('all');
  const [sortBy, setSortBy] = useState<'value' | 'stock' | 'name'>('value');

  // Add Drop Modal
  const [dropModalOpen, setDropModalOpen] = useState(false);
  const [dropAccountId, setDropAccountId] = useState('');
  const [dropItemName, setDropItemName] = useState('');
  const [dropItemCategory, setDropItemCategory] = useState('Material');
  const [dropSource, setDropSource] = useState('Time Corridor');
  const [dropQty, setDropQty] = useState('1');
  const [dropPrice, setDropPrice] = useState('100');
  const [dropNotes, setDropNotes] = useState('');
  const [dropDate, setDropDate] = useState(toLocalDateTimeInput());

  // Quick Sell Modal from Inventory Lot
  const [sellLot, setSellLot] = useState<InventoryLot | null>(null);
  const [sellQty, setSellQty] = useState('1');
  const [sellPrice, setSellPrice] = useState('0');
  const [sellBuyer, setSellBuyer] = useState('');
  const [sellStatus, setSellStatus] = useState<SaleStatus>('Completed');
  const [sellNotes, setSellNotes] = useState('');
  const [sellError, setSellError] = useState('');

  // Item Price Update & History Modal
  const [priceModalItem, setPriceModalItem] = useState<{
    id: string;
    name: string;
    currentPrice: number;
  } | null>(null);
  const [newItemPrice, setNewItemPrice] = useState('');
  const [priceNote, setPriceNote] = useState('');

  // Adjust Usage Modal
  const [usageLot, setUsageLot] = useState<InventoryLot | null>(null);
  const [usageDelta, setUsageDelta] = useState('1');
  const [usageReason, setUsageReason] = useState('Digunakan untuk crafting / quest');

  // Edit Drop Modal
  const [editingDrop, setEditingDrop] = useState<ItemDropRecord | null>(null);
  const [editDropQty, setEditDropQty] = useState('1');
  const [editDropNotes, setEditDropNotes] = useState('');
  const [deleteDropTarget, setDeleteDropTarget] =
    useState<ItemDropRecord | null>(null);
  const [actionError, setActionError] = useState('');

  const settings = useMemo(() => getSettings(), [refreshKey]);
  const accounts = useMemo(() => getAccounts(), [refreshKey]);
  const itemCategories = useMemo(() => getCategories('item'), [refreshKey]);
  const masterItems = useMemo(() => getItems(), [refreshKey]);
  const globalInv = useMemo(() => getGlobalInventory(), [refreshKey]);
  const individualInv = useMemo(() => getIndividualInventory(), [refreshKey]);
  const dropRecords = useMemo(
    () =>
      getItemDrops({
        accountId: filterAccount,
        category: filterCategory,
        source: filterSource,
      }),
    [filterAccount, filterCategory, filterSource, refreshKey]
  );

  const filteredGlobal = useMemo(() => {
    const q = search.trim().toLowerCase();
    return globalInv
      .filter((r) => {
        if (filterCategory !== 'all' && r.item_category !== filterCategory)
          return false;
        if (!q) return true;
        return (
          r.item_name.toLowerCase().includes(q) ||
          r.item_category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'value') return b.estimated_value - a.estimated_value;
        if (sortBy === 'stock') return b.remaining_stock - a.remaining_stock;
        return a.item_name.localeCompare(b.item_name);
      });
  }, [globalInv, filterCategory, search, sortBy]);

  const filteredIndividual = useMemo(() => {
    const q = search.trim().toLowerCase();
    return individualInv
      .filter((r) => {
        if (filterAccount !== 'all' && r.account_id !== filterAccount)
          return false;
        if (filterCategory !== 'all' && r.item_category !== filterCategory)
          return false;
        if (filterSource !== 'all' && r.source_category !== filterSource)
          return false;
        if (!q) return true;
        return (
          r.item_name.toLowerCase().includes(q) ||
          r.account_name.toLowerCase().includes(q) ||
          r.source_category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'value') return b.estimated_value - a.estimated_value;
        if (sortBy === 'stock') return b.remaining_stock - a.remaining_stock;
        return a.item_name.localeCompare(b.item_name);
      });
  }, [
    individualInv,
    filterAccount,
    filterCategory,
    filterSource,
    search,
    sortBy,
  ]);

  const filteredDrops = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return dropRecords;
    return dropRecords.filter(
      (d) =>
        d.item_name.toLowerCase().includes(q) ||
        (d.account_name || '').toLowerCase().includes(q) ||
        d.source.toLowerCase().includes(q)
    );
  }, [dropRecords, search]);

  const totalInventoryCoins = filteredGlobal.reduce(
    (s, r) => s + r.estimated_value,
    0
  );

  const mapSourceToCategory = (src: string) => {
    if (
      src === 'Time Corridor' ||
      src === 'Time Echo' ||
      src === 'Final Mirage' ||
      src === 'Custom Dungeon'
    ) {
      return 'Dungeon Farming';
    }
    return src;
  };

  const handleAddDropSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError('');
    const accId = dropAccountId || accounts[0]?.id;
    if (!accId || !dropItemName.trim()) return;
    await createCategory(dropItemCategory, 'item');
    await addItemDrop({
      accountId: accId,
      itemName: dropItemName.trim(),
      itemCategory: dropItemCategory,
      source: dropSource,
      sourceCategory: mapSourceToCategory(dropSource),
      quantity: Math.max(1, Number(dropQty) || 1),
      unitPrice: Math.max(0, Number(dropPrice) || 0),
      notes: dropNotes,
      obtainedAt: dropDate,
    });
    setDropModalOpen(false);
    setDropItemName('');
    setDropNotes('');
    onDataChange();
  };

  const handleOpenSell = (lot: InventoryLot) => {
    setSellLot(lot);
    setSellQty(String(Math.min(1, lot.remaining_stock) || 1));
    setSellPrice(String(lot.current_price));
    setSellBuyer('');
    setSellStatus('Completed');
    setSellNotes('');
    setSellError('');
  };

  const handleSellSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellLot) return;
    setSellError('');
    try {
      await createItemSale({
        inventoryId: sellLot.id,
        quantity: Number(sellQty) || 1,
        unitPrice: Number(sellPrice) || 0,
        buyerName: sellBuyer,
        status: sellStatus,
        notes: sellNotes,
      });
      setSellLot(null);
      onDataChange();
    } catch (err) {
      setSellError(err instanceof Error ? err.message : 'Gagal menjual item.');
    }
  };

  const priceHistoryList = useMemo(
    () =>
      priceModalItem ? getItemPriceHistory(priceModalItem.id) : [],
    [priceModalItem, refreshKey]
  );

  return (
    <div className="space-y-5">
      {/* Top Switcher & Summary */}
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-1 rounded-xl bg-[#0B0F17] p-1 self-start overflow-x-auto">
            {(
              [
                ['global', 'Global Inventory'],
                ['individual', 'Per Akun'],
                ['drops', 'Riwayat Drop'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSubView(k)}
                className={`min-h-[40px] rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  subView === k
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="text-left lg:text-right">
              <div className="text-xs text-slate-400">
                Estimasi Nilai Inventory Tersisa
              </div>
              <div className="font-mono text-sm font-semibold text-indigo-300 tabular-nums">
                {formatCoins(totalInventoryCoins)} koin ·{' '}
                {formatIDR(
                  coinsToIDR(totalInventoryCoins, settings.coin_price_per_1000)
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDropAccountId(accounts[0]?.id || '');
                setDropDate(toLocalDateTimeInput());
                setDropModalOpen(true);
              }}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Catat Item Drop</span>
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-slate-800/80 pt-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama item, akun, atau sumber..."
              className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] pl-10 pr-3 text-sm text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          {subView !== 'global' && (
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
          )}

          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="min-h-[42px] rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-xs text-slate-200"
          >
            <option value="all">Semua Kategori Item</option>
            {itemCategories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          {subView === 'drops' ? (
            <select
              value={filterSource}
              onChange={(e) => setFilterSource(e.target.value)}
              className="min-h-[42px] rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-xs text-slate-200"
            >
              <option value="all">Semua Sumber Drop</option>
              {[
                'Time Corridor',
                'Time Echo',
                'Final Mirage',
                'Monster Farming',
                'Agriculture',
                'Fishing',
                'Other',
              ].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          ) : (
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'value' | 'stock' | 'name')
              }
              className="min-h-[42px] rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-xs text-slate-200"
            >
              <option value="value">Urut: Estimasi Nilai</option>
              <option value="stock">Urut: Sisa Stok</option>
              <option value="name">Urut: Nama Item</option>
            </select>
          )}
        </div>
      </section>

      {actionError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {actionError}
        </div>
      )}

      {/* Global Inventory Table */}
      {subView === 'global' && (
        <div className="rounded-2xl border border-slate-800 bg-[#121826] overflow-hidden">
          {filteredGlobal.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              Belum ada item di inventory global.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Item</th>
                    <th className="px-4 py-3 text-right font-medium">Diperoleh</th>
                    <th className="px-4 py-3 text-right font-medium">Terjual</th>
                    <th className="px-4 py-3 text-right font-medium">Dipakai</th>
                    <th className="px-4 py-3 text-right font-medium">Sisa Stok</th>
                    <th className="px-4 py-3 text-right font-medium">Harga / Unit</th>
                    <th className="px-4 py-3 text-right font-medium">Est. Nilai</th>
                    <th className="px-4 py-3 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredGlobal.map((row) => (
                    <tr key={row.item_id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <div className="font-medium text-white">
                          {row.item_name}
                        </div>
                        <div className="text-xs text-slate-400">
                          {row.item_category} · {row.account_count} akun
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums">
                        {formatCoins(row.total_obtained)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-400 tabular-nums">
                        {formatCoins(row.total_sold)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-400 tabular-nums">
                        {formatCoins(row.total_used)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-white tabular-nums">
                        {formatCoins(row.remaining_stock)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-200 tabular-nums">
                        {formatCoins(row.current_price)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-sky-400 tabular-nums">
                        {formatCoins(row.estimated_value)} koin
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setPriceModalItem({
                              id: row.item_id,
                              name: row.item_name,
                              currentPrice: row.current_price,
                            });
                            setNewItemPrice(String(row.current_price));
                            setPriceNote('');
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 px-2.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                        >
                          <DollarSign className="h-3.5 w-3.5 text-amber-400" />
                          <span>Ubah Harga</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Individual Inventory Table */}
      {subView === 'individual' && (
        <div className="rounded-2xl border border-slate-800 bg-[#121826] overflow-hidden">
          {filteredIndividual.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              Tidak ada item untuk filter akun ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Akun & Item</th>
                    <th className="px-4 py-3 font-medium">Sumber</th>
                    <th className="px-4 py-3 text-right font-medium">Diperoleh</th>
                    <th className="px-4 py-3 text-right font-medium">Terjual</th>
                    <th className="px-4 py-3 text-right font-medium">Dipakai</th>
                    <th className="px-4 py-3 text-right font-medium">Sisa</th>
                    <th className="px-4 py-3 text-right font-medium">Est. Nilai</th>
                    <th className="px-4 py-3 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredIndividual.map((lot) => (
                    <tr key={lot.id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <div className="font-medium text-white">
                          {lot.item_name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
                          <span
                            className="inline-block h-2 w-2 rounded-sm"
                            style={{backgroundColor: lot.account_color}}
                          />
                          <span>{lot.account_name}</span>
                          <span>·</span>
                          <span>{lot.item_category}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-300">
                        {lot.source_category}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums">
                        {lot.total_obtained}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-400 tabular-nums">
                        {lot.total_sold}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-400 tabular-nums">
                        {lot.total_used}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-white tabular-nums">
                        {lot.remaining_stock}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-sky-400 tabular-nums">
                        {formatCoins(lot.estimated_value)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={lot.remaining_stock <= 0}
                            onClick={() => handleOpenSell(lot)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40 whitespace-nowrap"
                          >
                            <ShoppingCart className="h-3.5 w-3.5" />
                            <span>Jual</span>
                          </button>
                          <button
                            type="button"
                            disabled={lot.remaining_stock <= 0}
                            onClick={() => {
                              setUsageLot(lot);
                              setUsageDelta('1');
                              setUsageReason('Digunakan untuk crafting / quest');
                            }}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 px-2.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                          >
                            <Minus className="h-3.5 w-3.5" />
                            <span>Pakai</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Drop History Table */}
      {subView === 'drops' && (
        <div className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
          {filteredDrops.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-400">
              Belum ada catatan drop item.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {filteredDrops.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-sky-400 tabular-nums">
                        +{d.quantity}x
                      </span>
                      <span className="font-medium text-white">
                        {d.item_name}
                      </span>
                      <span className="text-xs text-slate-400">
                        ({d.item_category})
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="text-slate-200">{d.account_name}</span>
                      <span>·</span>
                      <span>{d.source}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        Est. @{formatCoins(d.unit_price)} koin
                      </span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {formatDateTimeShort(d.obtained_at)}
                      </span>
                    </div>
                    {d.notes && (
                      <div className="mt-0.5 text-xs text-slate-400">
                        {d.notes}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingDrop(d);
                        setEditDropQty(String(d.quantity));
                        setEditDropNotes(d.notes);
                      }}
                      className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800"
                      aria-label="Edit jumlah drop"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteDropTarget(d)}
                      className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-700 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                      aria-label="Hapus drop"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add Drop Modal */}
      {dropModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">
                Catat Perolehan Item Drop
              </h3>
              <button
                type="button"
                onClick={() => setDropModalOpen(false)}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddDropSubmit} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  Akun Pemilik *
                </label>
                <select
                  value={dropAccountId}
                  onChange={(e) => setDropAccountId(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm text-white"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <datalist id="drop-item-names">
                {masterItems.map((m) => (
                  <option key={m.id} value={m.name} />
                ))}
              </datalist>
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  Nama Item *
                </label>
                <input
                  type="text"
                  list="drop-item-names"
                  value={dropItemName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDropItemName(val);
                    const match = masterItems.find(
                      (m) => m.name.toLowerCase() === val.trim().toLowerCase()
                    );
                    if (match) {
                      setDropItemCategory(match.category);
                      setDropPrice(String(match.current_price));
                    }
                  }}
                  placeholder="Contoh: Chrono Shard"
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm text-white"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Kategori Item
                  </label>
                  <select
                    value={dropItemCategory}
                    onChange={(e) => setDropItemCategory(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm text-white"
                  >
                    {itemCategories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Sumber Item
                  </label>
                  <select
                    value={dropSource}
                    onChange={(e) => setDropSource(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm text-white"
                  >
                    {[
                      'Time Corridor',
                      'Time Echo',
                      'Final Mirage',
                      'Monster Farming',
                      'Agriculture',
                      'Fishing',
                      'Other',
                    ].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Jumlah *
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={dropQty}
                    onChange={(e) => setDropQty(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm font-mono text-white"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Harga Jual / Unit (Koin)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={dropPrice}
                    onChange={(e) => setDropPrice(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm font-mono text-white"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  Tanggal Diperoleh
                </label>
                <input
                  type="datetime-local"
                  value={dropDate}
                  onChange={(e) => setDropDate(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  Catatan
                </label>
                <input
                  type="text"
                  value={dropNotes}
                  onChange={(e) => setDropNotes(e.target.value)}
                  placeholder="Catatan tambahan..."
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDropModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-700 px-4 text-sm text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-sky-500 px-5 text-sm font-semibold text-slate-950 hover:bg-sky-400"
                >
                  Simpan Drop
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sell Item Modal */}
      {sellLot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#121826] p-6">
            <h3 className="font-display text-lg font-semibold text-white">
              Jual {sellLot.item_name}
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Akun: {sellLot.account_name} · Sumber: {sellLot.source_category} ·
              Sisa stok: {sellLot.remaining_stock}
            </p>
            <form onSubmit={handleSellSubmit} className="mt-4 space-y-3.5">
              {sellError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {sellError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Jumlah Dijual
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={sellLot.remaining_stock}
                    value={sellQty}
                    onChange={(e) => setSellQty(e.target.value)}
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
                    value={sellPrice}
                    onChange={(e) => setSellPrice(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm font-mono text-white"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Status Transaksi
                  </label>
                  <select
                    value={sellStatus}
                    onChange={(e) => setSellStatus(e.target.value as SaleStatus)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm text-white"
                  >
                    <option value="Completed">Completed (Selesai)</option>
                    <option value="Pending">Pending (Menunggu)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Nama Pembeli (Opsional)
                  </label>
                  <input
                    type="text"
                    value={sellBuyer}
                    onChange={(e) => setSellBuyer(e.target.value)}
                    placeholder="Nick pembeli"
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm text-white"
                  />
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0B0F17] px-3.5 py-2.5 text-xs flex justify-between">
                <span className="text-slate-400">Total Pendapatan Koin</span>
                <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                  {formatCoins(
                    (Number(sellQty) || 0) * (Number(sellPrice) || 0)
                  )}{' '}
                  koin
                </span>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSellLot(null)}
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

      {/* Item Price Update & History Modal */}
      {priceModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">
                Harga {priceModalItem.name}
              </h3>
              <button
                type="button"
                onClick={() => setPriceModalItem(null)}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await updateItemPrice(
                  priceModalItem.id,
                  Number(newItemPrice) || 0,
                  priceNote
                );
                setPriceModalItem(null);
                onDataChange();
              }}
              className="mt-4 space-y-3"
            >
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  Harga Jual Terbaru (Koin / Unit)
                </label>
                <input
                  type="number"
                  min={0}
                  value={newItemPrice}
                  onChange={(e) => setNewItemPrice(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm font-mono text-white"
                  required
                />
              </div>
              <input
                type="text"
                value={priceNote}
                onChange={(e) => setPriceNote(e.target.value)}
                placeholder="Catatan perubahan harga (opsional)"
                className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-xs text-white"
              />
              <button
                type="submit"
                className="min-h-[42px] w-full rounded-xl bg-sky-500 text-sm font-semibold text-slate-950 hover:bg-sky-400"
              >
                Simpan Harga Baru
              </button>
            </form>

            <div className="mt-5 border-t border-slate-800 pt-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <History className="h-3.5 w-3.5 text-sky-400" />
                <span>Riwayat Perubahan Harga</span>
              </div>
              <div className="mt-2.5 max-h-44 divide-y divide-slate-800/80 overflow-y-auto">
                {priceHistoryList.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between py-2 text-xs"
                  >
                    <div>
                      <div className="text-slate-300">{h.note || 'Update'}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {formatDateTimeShort(h.changed_at)}
                      </div>
                    </div>
                    <span className="font-mono font-semibold text-amber-300 tabular-nums">
                      {formatCoins(h.price)} koin
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Usage Adjustment Modal */}
      {usageLot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-[#121826] p-6">
            <h3 className="font-display text-base font-semibold text-white">
              Gunakan Item: {usageLot.item_name}
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Sisa stok saat ini: {usageLot.remaining_stock}
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await adjustInventoryUsage(
                    usageLot.id,
                    Number(usageDelta) || 1,
                    usageReason
                  );
                  setUsageLot(null);
                  onDataChange();
                } catch (err) {
                  setActionError(
                    err instanceof Error ? err.message : 'Gagal update stok.'
                  );
                  setUsageLot(null);
                }
              }}
              className="mt-4 space-y-3"
            >
              <input
                type="number"
                min={1}
                max={usageLot.remaining_stock}
                value={usageDelta}
                onChange={(e) => setUsageDelta(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm font-mono text-white"
              />
              <input
                type="text"
                value={usageReason}
                onChange={(e) => setUsageReason(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-xs text-white"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUsageLot(null)}
                  className="min-h-[40px] rounded-xl border border-slate-700 px-4 text-xs text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-sky-500 px-4 text-xs font-semibold text-slate-950"
                >
                  Kurangi Stok
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Drop Qty Modal */}
      {editingDrop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-[#121826] p-6">
            <h3 className="font-display text-base font-semibold text-white">
              Edit Catatan Drop: {editingDrop.item_name}
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await updateItemDropQuantity(
                    editingDrop.id,
                    Number(editDropQty) || 1,
                    editDropNotes
                  );
                  setEditingDrop(null);
                  onDataChange();
                } catch (err) {
                  setActionError(
                    err instanceof Error ? err.message : 'Gagal update drop.'
                  );
                  setEditingDrop(null);
                }
              }}
              className="mt-4 space-y-3"
            >
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  Jumlah Item
                </label>
                <input
                  type="number"
                  min={1}
                  value={editDropQty}
                  onChange={(e) => setEditDropQty(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  Catatan
                </label>
                <input
                  type="text"
                  value={editDropNotes}
                  onChange={(e) => setEditDropNotes(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-xs text-white"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingDrop(null)}
                  className="min-h-[40px] rounded-xl border border-slate-700 px-4 text-xs text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-sky-500 px-4 text-xs font-semibold text-slate-950"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteDropTarget}
        title="Hapus Catatan Drop?"
        message={`Hapus catatan ${deleteDropTarget?.quantity}x ${deleteDropTarget?.item_name}? Stok inventory akan otomatis berkurang.`}
        confirmLabel="Hapus Drop"
        onConfirm={async () => {
          if (!deleteDropTarget) return;
          try {
            await deleteItemDrop(deleteDropTarget.id);
            setDeleteDropTarget(null);
            onDataChange();
          } catch (err) {
            setActionError(
              err instanceof Error ? err.message : 'Gagal menghapus drop.'
            );
            setDeleteDropTarget(null);
          }
        }}
        onCancel={() => setDeleteDropTarget(null)}
      />
    </div>
  );
};
