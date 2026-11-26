import React, {useMemo, useState} from 'react';
import {
  Fish,
  Pickaxe,
  Plus,
  Sprout,
  Sword,
  Trash2,
  X,
} from 'lucide-react';
import {
  createCategory,
  deleteFarmingActivity,
  getAccounts,
  getCategories,
  getFarmingActivities,
  getItems,
  logFarmingActivity,
} from '../db/queries';
import {FarmingActivity} from '../types/game';
import {
  formatCoins,
  formatDateTimeShort,
  toLocalDateTimeInput,
} from '../utils/format';
import {ConfirmDialog} from './ConfirmDialog';

interface FarmingViewProps {
  refreshKey: number;
  onDataChange: () => void;
}

const DUNGEON_SUBS = [
  'Time Corridor',
  'Time Echo',
  'Final Mirage',
  'Custom Dungeon',
];

export const FarmingView: React.FC<FarmingViewProps> = ({
  refreshKey,
  onDataChange,
}) => {
  const accounts = useMemo(() => getAccounts(), [refreshKey]);
  const activityCategories = useMemo(
    () => getCategories('activity'),
    [refreshKey]
  );
  const itemCategories = useMemo(() => getCategories('item'), [refreshKey]);
  const masterItems = useMemo(() => getItems(), [refreshKey]);

  const [selectedCategory, setSelectedCategory] =
    useState<string>('Dungeon Farming');
  const [filterAccount, setFilterAccount] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');

  // Form states
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const [dungeonSub, setDungeonSub] = useState('Time Corridor');
  const [targetName, setTargetName] = useState('Time Corridor');
  const [location, setLocation] = useState('');
  const [runsCount, setRunsCount] = useState('3');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [activityAt, setActivityAt] = useState(toLocalDateTimeInput());
  const [notes, setNotes] = useState('');

  // Multi-drop state (Dungeon / Monster / Custom)
  const [drops, setDrops] = useState<
    {itemName: string; itemCategory: string; quantity: string; unitPrice: string}[]
  >([
    {
      itemName: '',
      itemCategory: 'Material',
      quantity: '1',
      unitPrice: '100',
    },
  ]);

  // Agriculture / Fishing harvest-split state
  const [harvestTotal, setHarvestTotal] = useState('50');
  const [harvestStored, setHarvestStored] = useState('20');
  const [harvestSold, setHarvestSold] = useState('30');
  const [harvestPrice, setHarvestPrice] = useState('20');

  // Custom Category Modal
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  // Error & Confirm Delete
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<FarmingActivity | null>(
    null
  );
  const [deleteError, setDeleteError] = useState('');

  const activities = useMemo(
    () =>
      getFarmingActivities({
        accountId: filterAccount,
        category: filterCategory,
      }),
    [filterAccount, filterCategory, refreshKey]
  );

  const effectiveAccountId = accountId || accounts[0]?.id || '';

  const handleCategorySwitch = (cat: string) => {
    setSelectedCategory(cat);
    setFormError('');
    setFormSuccess('');
    if (cat === 'Dungeon Farming') {
      setDungeonSub('Time Corridor');
      setTargetName('Time Corridor');
      setDrops([
        {itemName: '', itemCategory: 'Material', quantity: '1', unitPrice: '100'},
      ]);
    } else if (cat === 'Monster Farming') {
      setTargetName('');
      setDrops([
        {itemName: '', itemCategory: 'Material', quantity: '10', unitPrice: '45'},
      ]);
    } else if (cat === 'Agriculture') {
      setTargetName('');
    } else if (cat === 'Fishing') {
      setTargetName('');
    } else {
      setTargetName('');
    }
  };

  const handleAddDropRow = () => {
    setDrops((prev) => [
      ...prev,
      {itemName: '', itemCategory: 'Material', quantity: '1', unitPrice: '0'},
    ]);
  };

  const handleDropChange = (
    idx: number,
    field: 'itemName' | 'itemCategory' | 'quantity' | 'unitPrice',
    val: string
  ) => {
    setDrops((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = {...row, [field]: val};
        if (field === 'itemName') {
          const matched = masterItems.find(
            (m) => m.name.toLowerCase() === val.trim().toLowerCase()
          );
          if (matched) {
            next.itemCategory = matched.category;
            next.unitPrice = String(matched.current_price);
          }
        }
        return next;
      })
    );
  };

  const handleHarvestStoredChange = (val: string) => {
    const tot = Math.max(0, Number(harvestTotal) || 0);
    const stored = Math.max(0, Math.min(tot, Number(val) || 0));
    setHarvestStored(String(stored));
    setHarvestSold(String(Math.max(0, tot - stored)));
  };

  const handleHarvestSoldChange = (val: string) => {
    const tot = Math.max(0, Number(harvestTotal) || 0);
    const sold = Math.max(0, Math.min(tot, Number(val) || 0));
    setHarvestSold(String(sold));
    setHarvestStored(String(Math.max(0, tot - sold)));
  };

  const handleHarvestTotalChange = (val: string) => {
    setHarvestTotal(val);
    const tot = Math.max(0, Number(val) || 0);
    const curSold = Math.min(tot, Math.max(0, Number(harvestSold) || 0));
    setHarvestSold(String(curSold));
    setHarvestStored(String(Math.max(0, tot - curSold)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    if (!effectiveAccountId) {
      setFormError('Tambahkan akun game terlebih dahulu sebelum mencatat farming.');
      return;
    }
    if (!targetName.trim()) {
      setFormError('Nama target/tanaman/ikan/dungeon wajib diisi.');
      return;
    }

    try {
      if (selectedCategory === 'Agriculture' || selectedCategory === 'Fishing') {
        const stored = Math.max(0, Math.floor(Number(harvestStored) || 0));
        const sold = Math.max(0, Math.floor(Number(harvestSold) || 0));
        const total = stored + sold;
        if (total <= 0) {
          setFormError('Total hasil panen / tangkapan harus lebih dari 0.');
          return;
        }
        const price = Math.max(0, Number(harvestPrice) || 0);
        await logFarmingActivity({
          accountId: effectiveAccountId,
          category: selectedCategory,
          subCategory: selectedCategory,
          targetName: targetName.trim(),
          location,
          runsCount: 1,
          durationMinutes: Number(durationMinutes) || 0,
          notes,
          activityAt,
          drops: [
            {
              itemName: targetName.trim(),
              itemCategory:
                selectedCategory === 'Agriculture' ? 'Crop' : 'Fish',
              quantity: total,
              soldQuantity: sold,
              unitPrice: price,
            },
          ],
        });
      } else {
        const validDrops = drops
          .filter((d) => d.itemName.trim() && Number(d.quantity) > 0)
          .map((d) => ({
            itemName: d.itemName.trim(),
            itemCategory: d.itemCategory,
            quantity: Math.floor(Number(d.quantity) || 0),
            unitPrice: Number(d.unitPrice) || 0,
          }));

        await logFarmingActivity({
          accountId: effectiveAccountId,
          category: selectedCategory,
          subCategory:
            selectedCategory === 'Dungeon Farming'
              ? dungeonSub
              : selectedCategory,
          targetName: targetName.trim(),
          location,
          runsCount: Number(runsCount) || 1,
          durationMinutes: Number(durationMinutes) || 0,
          notes,
          activityAt,
          drops: validDrops,
        });
      }

      setFormSuccess(
        'Aktivitas farming tercatat & otomatis masuk ke Inventory / Income.'
      );
      setNotes('');
      if (selectedCategory !== 'Dungeon Farming') setTargetName('');
      onDataChange();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal menyimpan aktivitas.'
      );
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const created = await createCategory(newCatName.trim(), 'activity');
    setNewCatName('');
    setNewCatOpen(false);
    handleCategorySwitch(created.name);
    onDataChange();
  };

  const harvestIncomePreview =
    (Math.max(0, Number(harvestSold) || 0) *
      Math.max(0, Number(harvestPrice) || 0));

  return (
    <div className="space-y-6">
      {/* Category Selector */}
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {activityCategories.map((cat) => {
              const active = selectedCategory === cat.name;
              const Icon =
                cat.name === 'Dungeon Farming'
                  ? Sword
                  : cat.name === 'Monster Farming'
                  ? Pickaxe
                  : cat.name === 'Agriculture'
                  ? Sprout
                  : Fish;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleCategorySwitch(cat.name)}
                  className={`flex min-h-[42px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'border-sky-500 bg-sky-500 text-slate-950'
                      : 'border-slate-700 bg-[#0B0F17] text-slate-300 hover:border-slate-600 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{cat.name}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setNewCatOpen(true)}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Kategori Baru</span>
          </button>
        </div>

        {/* Farming Entry Form */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4 border-t border-slate-800/80 pt-5">
          {formError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
              {formError}
            </div>
          )}
          {formSuccess && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
              {formSuccess}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Akun Pelaksana *
              </label>
              <select
                value={effectiveAccountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm text-white focus:border-sky-500 focus:outline-none"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.account_code})
                  </option>
                ))}
              </select>
            </div>

            {selectedCategory === 'Dungeon Farming' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Jenis Dungeon
                </label>
                <select
                  value={dungeonSub}
                  onChange={(e) => {
                    setDungeonSub(e.target.value);
                    if (e.target.value !== 'Custom Dungeon') {
                      setTargetName(e.target.value);
                    } else {
                      setTargetName('');
                    }
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm text-white focus:border-sky-500 focus:outline-none"
                >
                  {DUNGEON_SUBS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                {selectedCategory === 'Dungeon Farming'
                  ? 'Nama Dungeon *'
                  : selectedCategory === 'Monster Farming'
                  ? 'Nama Monster *'
                  : selectedCategory === 'Agriculture'
                  ? 'Nama Tanaman *'
                  : selectedCategory === 'Fishing'
                  ? 'Nama Ikan *'
                  : 'Nama Aktivitas / Target *'}
              </label>
              <input
                type="text"
                value={targetName}
                onChange={(e) => setTargetName(e.target.value)}
                placeholder={
                  selectedCategory === 'Agriculture'
                    ? 'Contoh: Moonwheat'
                    : selectedCategory === 'Fishing'
                    ? 'Contoh: Golden Carp'
                    : selectedCategory === 'Monster Farming'
                    ? 'Contoh: Shadow Wolf'
                    : 'Nama dungeon...'
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm text-white focus:border-sky-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Tanggal & Waktu
              </label>
              <input
                type="datetime-local"
                value={activityAt}
                onChange={(e) => setActivityAt(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-sm font-mono text-white focus:border-sky-500 focus:outline-none"
              />
            </div>

            {selectedCategory === 'Dungeon Farming' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Jumlah Run
                </label>
                <input
                  type="number"
                  min={1}
                  value={runsCount}
                  onChange={(e) => setRunsCount(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm font-mono text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
            )}

            {selectedCategory === 'Monster Farming' && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Lokasi Farming (Opsional)
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Contoh: Ashland Valley"
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Durasi Farming (Menit)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm font-mono text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </>
            )}
          </div>

          {/* Agriculture / Fishing Split vs Multi-Drop List */}
          {selectedCategory === 'Agriculture' || selectedCategory === 'Fishing' ? (
            <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-4 space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">
                    {selectedCategory === 'Agriculture'
                      ? 'Total Hasil Panen'
                      : 'Total Tangkapan'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={harvestTotal}
                    onChange={(e) => handleHarvestTotalChange(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#121826] px-3 text-sm font-mono text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">
                    Disimpan ke Inventory
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={harvestStored}
                    onChange={(e) => handleHarvestStoredChange(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#121826] px-3 text-sm font-mono text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">
                    Langsung Dijual
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={harvestSold}
                    onChange={(e) => handleHarvestSoldChange(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#121826] px-3 text-sm font-mono text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">
                    Harga Jual / Item (Koin)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={harvestPrice}
                    onChange={(e) => setHarvestPrice(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#121826] px-3 text-sm font-mono text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3 text-xs">
                <span className="text-slate-400">
                  Otomatis mencatat {harvestStored} item ke Inventory & penjualan{' '}
                  {harvestSold} item ke Income Tracker.
                </span>
                <span className="font-mono text-sm font-semibold text-emerald-400 tabular-nums">
                  Pendapatan Langsung: +{formatCoins(harvestIncomePreview)} koin
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">
                  Item Drop yang Diperoleh
                </span>
                <button
                  type="button"
                  onClick={handleAddDropRow}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-medium text-sky-400 hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah Baris Item</span>
                </button>
              </div>

              <datalist id="farming-items-datalist">
                {masterItems.map((m) => (
                  <option key={m.id} value={m.name} />
                ))}
              </datalist>

              <div className="space-y-2.5">
                {drops.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center"
                  >
                    <input
                      type="text"
                      list="farming-items-datalist"
                      value={row.itemName}
                      onChange={(e) =>
                        handleDropChange(idx, 'itemName', e.target.value)
                      }
                      placeholder="Nama item drop..."
                      className="min-h-[42px] rounded-xl border border-slate-700 bg-[#121826] px-3 text-sm text-white sm:col-span-5 focus:border-sky-500 focus:outline-none"
                    />
                    <select
                      value={row.itemCategory}
                      onChange={(e) =>
                        handleDropChange(idx, 'itemCategory', e.target.value)
                      }
                      className="min-h-[42px] rounded-xl border border-slate-700 bg-[#121826] px-2.5 text-xs text-slate-200 sm:col-span-3 focus:border-sky-500 focus:outline-none"
                    >
                      {itemCategories.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={row.quantity}
                      onChange={(e) =>
                        handleDropChange(idx, 'quantity', e.target.value)
                      }
                      placeholder="Qty"
                      className="min-h-[42px] rounded-xl border border-slate-700 bg-[#121826] px-3 text-sm font-mono text-white sm:col-span-2 focus:border-sky-500 focus:outline-none"
                    />
                    <div className="flex items-center gap-1.5 sm:col-span-2">
                      <input
                        type="number"
                        min={0}
                        value={row.unitPrice}
                        onChange={(e) =>
                          handleDropChange(idx, 'unitPrice', e.target.value)
                        }
                        placeholder="Harga"
                        className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#121826] px-2.5 text-sm font-mono text-white focus:border-sky-500 focus:outline-none"
                      />
                      {drops.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDrops((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="flex min-h-[40px] min-w-[36px] items-center justify-center rounded-lg text-slate-400 hover:text-rose-400"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan tambahan (opsional)..."
              className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm text-white focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-sky-500 px-6 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
            >
              Simpan Aktivitas Farming
            </button>
          </div>
        </form>
      </section>

      {/* Farming Log History */}
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-base font-semibold text-white">
            Riwayat Aktivitas Farming ({activities.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterAccount}
              onChange={(e) => setFilterAccount(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-xs text-slate-200"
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
              className="min-h-[40px] rounded-xl border border-slate-700 bg-[#0B0F17] px-3 text-xs text-slate-200"
            >
              <option value="all">Semua Kategori</option>
              {activityCategories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {deleteError && (
          <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            {deleteError}
          </div>
        )}

        <div className="mt-4 divide-y divide-slate-800/80">
          {activities.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-400">
              Belum ada aktivitas farming yang tercatat.
            </div>
          ) : (
            activities.map((act) => (
              <div
                key={act.id}
                className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                      style={{backgroundColor: act.account_color || '#38BDF8'}}
                    />
                    <span className="font-medium text-white">
                      {act.account_name}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="text-sm text-sky-300">
                      {act.target_name}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span>{act.category}</span>
                    {act.sub_category && act.sub_category !== act.category && (
                      <>
                        <span>·</span>
                        <span>{act.sub_category}</span>
                      </>
                    )}
                    {act.runs_count > 1 && (
                      <>
                        <span>·</span>
                        <span className="font-mono">{act.runs_count} run</span>
                      </>
                    )}
                    {act.location && (
                      <>
                        <span>·</span>
                        <span>{act.location}</span>
                      </>
                    )}
                    {act.duration_minutes > 0 && (
                      <>
                        <span>·</span>
                        <span className="font-mono">
                          {act.duration_minutes} menit
                        </span>
                      </>
                    )}
                  </div>
                  {act.drops && act.drops.length > 0 && (
                    <div className="text-xs text-emerald-400 font-mono">
                      Drop:{' '}
                      {act.drops
                        .map((d) => `${d.quantity}x ${d.item_name}`)
                        .join(', ')}
                    </div>
                  )}
                  {act.notes && (
                    <div className="text-xs text-slate-400">{act.notes}</div>
                  )}
                </div>

                <div className="flex items-center gap-3 self-end sm:self-center shrink-0">
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {formatDateTimeShort(act.activity_at)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError('');
                      setDeleteTarget(act);
                    }}
                    className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                    aria-label="Hapus aktivitas"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Add Category Modal */}
      {newCatOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-[#121826] p-6">
            <h3 className="font-display text-base font-semibold text-white">
              Tambah Kategori Aktivitas Baru
            </h3>
            <form onSubmit={handleCreateCategory} className="mt-4 space-y-4">
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Contoh: Gathering / World Boss"
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3.5 text-sm text-white focus:border-sky-500 focus:outline-none"
                required
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewCatOpen(false)}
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
        open={!!deleteTarget}
        title="Hapus Aktivitas Farming?"
        message={`Catatan aktivitas "${deleteTarget?.target_name}" dan drop terkait akan dihapus dari inventory.`}
        confirmLabel="Ya, Hapus"
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteFarmingActivity(deleteTarget.id);
            setDeleteTarget(null);
            onDataChange();
          } catch (err) {
            setDeleteError(
              err instanceof Error ? err.message : 'Gagal menghapus aktivitas.'
            );
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
