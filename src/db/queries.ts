import {Database} from 'sql.js';
import {
  Account,
  AccountSummary,
  ActivityHistoryEntry,
  AppSettings,
  CategoryRecord,
  CoinPriceHistory,
  CoinTransaction,
  CoinTxType,
  DashboardMetrics,
  FarmingActivity,
  FarmingProfitRow,
  GlobalInventoryRow,
  InventoryLot,
  ItemDropRecord,
  ItemMaster,
  ItemPriceHistory,
  ItemSale,
  QuestProgressRow,
  QuestStatus,
  QuestTemplate,
  QuestType,
  SaleStatus,
} from '../types/game';
import {
  coinsToIDR,
  generateId,
  getDailyCycleKey,
  getWeeklyCycleKey,
  parseCSV,
  rowsToCSV,
  toLocalDateString,
} from '../utils/format';
import {
  getDbSync,
  persistDatabase,
  queryAll,
  queryOne,
  runInTransaction,
} from './sqlite';

/* -------------------------------------------------------------------------- */
/* Settings & Auto-Reset                                                      */
/* -------------------------------------------------------------------------- */

export function getSettings(): AppSettings {
  const rows = queryAll<{key: string; value: string}>(
    `SELECT key, value FROM settings`
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    daily_reset_time: map.get('daily_reset_time') || '05:00',
    weekly_reset_day: Number(map.get('weekly_reset_day') ?? '1'),
    weekly_reset_time: map.get('weekly_reset_time') || '05:00',
    coin_price_per_1000: Number(map.get('coin_price_per_1000') ?? '42000'),
    auto_backup_interval_days: Number(
      map.get('auto_backup_interval_days') ?? '7'
    ),
    last_auto_backup_at: map.get('last_auto_backup_at') || '',
    last_daily_cycle_seen: map.get('last_daily_cycle_seen') || '',
    last_weekly_cycle_seen: map.get('last_weekly_cycle_seen') || '',
  };
}

export async function updateSettings(
  partial: Partial<{
    daily_reset_time: string;
    weekly_reset_day: number;
    weekly_reset_time: string;
    auto_backup_interval_days: number;
    last_auto_backup_at: string;
  }>
): Promise<void> {
  await runInTransaction((db) => {
    for (const [k, v] of Object.entries(partial)) {
      if (v !== undefined) {
        db.run(
          `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
          [k, String(v)]
        );
      }
    }
  });
}

export async function checkAndApplyQuestAutoReset(): Promise<{
  dailyResetTriggered: boolean;
  weeklyResetTriggered: boolean;
  dailyCycle: string;
  weeklyCycle: string;
}> {
  const s = getSettings();
  const dailyCycle = getDailyCycleKey(s.daily_reset_time);
  const weeklyCycle = getWeeklyCycleKey(
    s.weekly_reset_day,
    s.weekly_reset_time
  );

  const dailyChanged =
    Boolean(s.last_daily_cycle_seen) && s.last_daily_cycle_seen !== dailyCycle;
  const weeklyChanged =
    Boolean(s.last_weekly_cycle_seen) &&
    s.last_weekly_cycle_seen !== weeklyCycle;

  if (
    dailyChanged ||
    weeklyChanged ||
    !s.last_daily_cycle_seen ||
    !s.last_weekly_cycle_seen
  ) {
    await runInTransaction((db) => {
      const nowIso = new Date().toISOString();
      if (dailyChanged) {
        db.run(
          `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, NULL, 'quest_reset', 'Daily Quest', '', ?, ?, ?)`,
          [
            generateId('hist'),
            `Reset otomatis Daily Quest ke siklus ${dailyCycle}`,
            `Siklus sebelumnya (${s.last_daily_cycle_seen}) tetap tersimpan di riwayat.`,
            nowIso,
          ]
        );
      }
      if (weeklyChanged) {
        db.run(
          `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, NULL, 'quest_reset', 'Weekly Quest', '', ?, ?, ?)`,
          [
            generateId('hist'),
            `Reset otomatis Weekly Quest ke siklus ${weeklyCycle}`,
            `Siklus sebelumnya (${s.last_weekly_cycle_seen}) tetap tersimpan di riwayat.`,
            nowIso,
          ]
        );
      }
      db.run(
        `INSERT INTO settings (key, value) VALUES ('last_daily_cycle_seen', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [dailyCycle]
      );
      db.run(
        `INSERT INTO settings (key, value) VALUES ('last_weekly_cycle_seen', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [weeklyCycle]
      );
    });
  }

  return {
    dailyResetTriggered: dailyChanged,
    weeklyResetTriggered: weeklyChanged,
    dailyCycle,
    weeklyCycle,
  };
}

/* -------------------------------------------------------------------------- */
/* Categories                                                                 */
/* -------------------------------------------------------------------------- */

export function getCategories(kind?: 'activity' | 'item'): CategoryRecord[] {
  if (kind) {
    return queryAll<CategoryRecord>(
      `SELECT * FROM categories WHERE kind = ? ORDER BY is_system DESC, name ASC`,
      [kind]
    );
  }
  return queryAll<CategoryRecord>(
    `SELECT * FROM categories ORDER BY kind ASC, is_system DESC, name ASC`
  );
}

export async function createCategory(
  name: string,
  kind: 'activity' | 'item',
  parentGroup = ''
): Promise<CategoryRecord> {
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Nama kategori wajib diisi.');
  const existing = queryOne<CategoryRecord>(
    `SELECT * FROM categories WHERE LOWER(name) = LOWER(?) AND kind = ?`,
    [cleanName, kind]
  );
  if (existing) return existing;

  const id = generateId('cat');
  await runInTransaction((db) => {
    db.run(
      `INSERT INTO categories (id, name, kind, parent_group, is_system) VALUES (?, ?, ?, ?, 0)`,
      [id, cleanName, kind, parentGroup || cleanName]
    );
  });
  return {
    id,
    name: cleanName,
    kind,
    parent_group: parentGroup || cleanName,
    is_system: 0,
  };
}

/* -------------------------------------------------------------------------- */
/* Accounts                                                                   */
/* -------------------------------------------------------------------------- */

export function getAccounts(): Account[] {
  return queryAll<Account>(`SELECT * FROM accounts ORDER BY created_at ASC`);
}

export function getAccountSummaries(): AccountSummary[] {
  const s = getSettings();
  const dailyCycle = getDailyCycleKey(s.daily_reset_time);
  const weeklyCycle = getWeeklyCycleKey(
    s.weekly_reset_day,
    s.weekly_reset_time
  );

  const accounts = getAccounts();
  const dailyTemplates = queryAll<QuestTemplate>(
    `SELECT * FROM quest_templates WHERE quest_type = 'daily' AND is_active = 1`
  );
  const weeklyTemplates = queryAll<QuestTemplate>(
    `SELECT * FROM quest_templates WHERE quest_type = 'weekly' AND is_active = 1`
  );
  const dailyProg = queryAll<QuestProgressRow>(
    `SELECT * FROM daily_quest_progress WHERE cycle_key = ?`,
    [dailyCycle]
  );
  const weeklyProg = queryAll<QuestProgressRow>(
    `SELECT * FROM weekly_quest_progress WHERE cycle_key = ?`,
    [weeklyCycle]
  );

  const invStats = queryAll<{
    account_id: string;
    total_obtained: number;
    total_remaining: number;
    inv_value: number;
  }>(`
    SELECT
      inv.account_id,
      COALESCE(SUM(inv.total_obtained), 0) AS total_obtained,
      COALESCE(SUM(MAX(0, inv.total_obtained - inv.total_sold - inv.total_used)), 0) AS total_remaining,
      COALESCE(SUM(MAX(0, inv.total_obtained - inv.total_sold - inv.total_used) * i.current_price), 0) AS inv_value
    FROM inventory inv
    JOIN items i ON i.id = inv.item_id
    GROUP BY inv.account_id
  `);

  const earnedStats = queryAll<{account_id: string; earned: number}>(`
    SELECT account_id, COALESCE(SUM(coins_received), 0) AS earned
    FROM item_sales
    WHERE status = 'Completed'
    GROUP BY account_id
  `);

  const farmingStats = queryAll<{account_id: string; cnt: number}>(`
    SELECT account_id, COUNT(*) AS cnt
    FROM farming_activities
    GROUP BY account_id
  `);

  const invMap = new Map(invStats.map((r) => [r.account_id, r]));
  const earnedMap = new Map(earnedStats.map((r) => [r.account_id, r.earned]));
  const farmMap = new Map(farmingStats.map((r) => [r.account_id, r.cnt]));

  const dailyAttemptsMax = dailyTemplates.reduce(
    (sum, q) => sum + q.max_attempts,
    0
  );
  const weeklyAttemptsMax = weeklyTemplates.reduce(
    (sum, q) => sum + q.max_attempts,
    0
  );

  const activeDailyIds = new Set(dailyTemplates.map((q) => q.id));
  const activeWeeklyIds = new Set(weeklyTemplates.map((q) => q.id));

  return accounts.map((acc) => {
    const accDaily = dailyProg.filter(
      (p) => p.account_id === acc.id && activeDailyIds.has(p.quest_id)
    );
    const accWeekly = weeklyProg.filter(
      (p) => p.account_id === acc.id && activeWeeklyIds.has(p.quest_id)
    );
    const inv = invMap.get(acc.id);

    return {
      ...acc,
      daily_total: dailyTemplates.length,
      daily_completed: accDaily.filter((p) => p.status === 'Completed').length,
      daily_attempts_used: accDaily.reduce((s, p) => s + p.attempts_used, 0),
      daily_attempts_max: dailyAttemptsMax,
      weekly_total: weeklyTemplates.length,
      weekly_completed: accWeekly.filter((p) => p.status === 'Completed').length,
      weekly_attempts_used: accWeekly.reduce((s, p) => s + p.attempts_used, 0),
      weekly_attempts_max: weeklyAttemptsMax,
      total_items_obtained: inv?.total_obtained ?? 0,
      total_items_remaining: inv?.total_remaining ?? 0,
      total_coin_earned: earnedMap.get(acc.id) ?? 0,
      inventory_value_coins: inv?.inv_value ?? 0,
      total_farming_count: farmMap.get(acc.id) ?? 0,
    };
  });
}

export async function createAccount(input: {
  name: string;
  account_code: string;
  server?: string;
  notes?: string;
  color?: string;
  label?: string;
  is_active?: boolean;
}): Promise<string> {
  const id = generateId('acc');
  const nowIso = new Date().toISOString();
  await runInTransaction((db) => {
    db.run(
      `INSERT INTO accounts (id, name, account_code, server, notes, color, label, is_active, coin_balance, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [
        id,
        input.name.trim(),
        input.account_code.trim(),
        (input.server || '').trim(),
        (input.notes || '').trim(),
        input.color || '#38BDF8',
        (input.label || '').trim(),
        input.is_active === false ? 0 : 1,
        nowIso,
      ]
    );
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, 'account', 'Account', '', ?, ?, ?)`,
      [
        generateId('hist'),
        id,
        `Akun baru ditambahkan: ${input.name.trim()}`,
        `ID: ${input.account_code.trim()}${input.server ? ` · Server: ${input.server.trim()}` : ''}`,
        nowIso,
      ]
    );
  });
  return id;
}

export async function updateAccount(
  id: string,
  input: {
    name: string;
    account_code: string;
    server?: string;
    notes?: string;
    color?: string;
    label?: string;
    is_active?: boolean;
  }
): Promise<void> {
  const nowIso = new Date().toISOString();
  await runInTransaction((db) => {
    db.run(
      `UPDATE accounts SET name = ?, account_code = ?, server = ?, notes = ?, color = ?, label = ?, is_active = ? WHERE id = ?`,
      [
        input.name.trim(),
        input.account_code.trim(),
        (input.server || '').trim(),
        (input.notes || '').trim(),
        input.color || '#38BDF8',
        (input.label || '').trim(),
        input.is_active === false ? 0 : 1,
        id,
      ]
    );
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, 'account', 'Account', '', ?, ?, ?)`,
      [
        generateId('hist'),
        id,
        `Data akun diperbarui: ${input.name.trim()}`,
        `ID: ${input.account_code.trim()}`,
        nowIso,
      ]
    );
  });
}

export async function toggleAccountActive(id: string): Promise<void> {
  const acc = queryOne<Account>(`SELECT * FROM accounts WHERE id = ?`, [id]);
  if (!acc) return;
  const nextActive = acc.is_active === 1 ? 0 : 1;
  const nowIso = new Date().toISOString();
  await runInTransaction((db) => {
    db.run(`UPDATE accounts SET is_active = ? WHERE id = ?`, [nextActive, id]);
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, 'account', 'Account', '', ?, ?, ?)`,
      [
        generateId('hist'),
        id,
        `${acc.name} diubah menjadi ${nextActive === 1 ? 'Aktif' : 'Nonaktif'}`,
        '',
        nowIso,
      ]
    );
  });
}

export async function deleteAccount(id: string): Promise<void> {
  const acc = queryOne<Account>(`SELECT * FROM accounts WHERE id = ?`, [id]);
  if (!acc) return;
  const nowIso = new Date().toISOString();
  await runInTransaction((db) => {
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, NULL, 'account', 'Account', '', ?, ?, ?)`,
      [
        generateId('hist'),
        `Akun dihapus: ${acc.name} (${acc.account_code})`,
        '',
        nowIso,
      ]
    );
    db.run(`DELETE FROM accounts WHERE id = ?`, [id]);
  });
}

/* -------------------------------------------------------------------------- */
/* Quests (Daily & Weekly + Bulk Update)                                      */
/* -------------------------------------------------------------------------- */

export function getQuestTemplates(questType?: QuestType): QuestTemplate[] {
  if (questType) {
    return queryAll<QuestTemplate>(
      `SELECT * FROM quest_templates WHERE quest_type = ? ORDER BY created_at ASC`,
      [questType]
    );
  }
  return queryAll<QuestTemplate>(
    `SELECT * FROM quest_templates ORDER BY quest_type ASC, created_at ASC`
  );
}

export function getQuestProgressForCycle(
  questType: QuestType,
  cycleKey: string
): QuestProgressRow[] {
  const table =
    questType === 'daily' ? 'daily_quest_progress' : 'weekly_quest_progress';
  return queryAll<QuestProgressRow>(
    `SELECT * FROM ${table} WHERE cycle_key = ?`,
    [cycleKey]
  );
}

export async function createQuestTemplate(input: {
  title: string;
  quest_type: QuestType;
  max_attempts: number;
  description?: string;
}): Promise<string> {
  const id = generateId('qt');
  const nowIso = new Date().toISOString();
  await runInTransaction((db) => {
    db.run(
      `INSERT INTO quest_templates (id, title, quest_type, max_attempts, description, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)`,
      [
        id,
        input.title.trim(),
        input.quest_type,
        Math.max(1, Math.floor(input.max_attempts || 1)),
        (input.description || '').trim(),
        nowIso,
      ]
    );
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, NULL, 'quest', ?, '', ?, ?, ?)`,
      [
        generateId('hist'),
        input.quest_type === 'daily' ? 'Daily Quest' : 'Weekly Quest',
        `Template quest baru: ${input.title.trim()} (${input.max_attempts} attempt)`,
        '',
        nowIso,
      ]
    );
  });
  return id;
}

export async function updateQuestTemplate(
  id: string,
  input: {
    title: string;
    max_attempts: number;
    description?: string;
    is_active?: boolean;
  }
): Promise<void> {
  await runInTransaction((db) => {
    db.run(
      `UPDATE quest_templates SET title = ?, max_attempts = ?, description = ?, is_active = ? WHERE id = ?`,
      [
        input.title.trim(),
        Math.max(1, Math.floor(input.max_attempts || 1)),
        (input.description || '').trim(),
        input.is_active === false ? 0 : 1,
        id,
      ]
    );
  });
}

export async function deleteQuestTemplate(id: string): Promise<void> {
  await runInTransaction((db) => {
    db.run(`DELETE FROM quest_templates WHERE id = ?`, [id]);
  });
}

function computeQuestStatus(attempts: number, max: number): QuestStatus {
  if (attempts <= 0) return 'Not Started';
  if (attempts >= max) return 'Completed';
  return 'In Progress';
}

function upsertQuestProgressInDb(
  db: Database,
  table: string,
  accountId: string,
  questId: string,
  cycleKey: string,
  attemptsUsed: number,
  maxAttempts: number,
  nowIso: string
): QuestStatus {
  const clamped = Math.max(0, Math.min(maxAttempts, attemptsUsed));
  const status = computeQuestStatus(clamped, maxAttempts);
  db.run(
    `INSERT INTO ${table} (id, account_id, quest_id, cycle_key, attempts_used, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(account_id, quest_id, cycle_key) DO UPDATE SET
       attempts_used = excluded.attempts_used,
       status = excluded.status,
       updated_at = excluded.updated_at`,
    [generateId('qp'), accountId, questId, cycleKey, clamped, status, nowIso]
  );
  return status;
}

export async function updateSingleQuestProgress(input: {
  accountId: string;
  questId: string;
  questType: QuestType;
  cycleKey: string;
  mode: 'increment' | 'decrement' | 'complete' | 'reset';
}): Promise<void> {
  const quest = queryOne<QuestTemplate>(
    `SELECT * FROM quest_templates WHERE id = ?`,
    [input.questId]
  );
  const acc = queryOne<Account>(`SELECT * FROM accounts WHERE id = ?`, [
    input.accountId,
  ]);
  if (!quest || !acc) return;

  const table =
    input.questType === 'daily'
      ? 'daily_quest_progress'
      : 'weekly_quest_progress';
  const existing = queryOne<QuestProgressRow>(
    `SELECT * FROM ${table} WHERE account_id = ? AND quest_id = ? AND cycle_key = ?`,
    [input.accountId, input.questId, input.cycleKey]
  );
  const current = existing?.attempts_used ?? 0;

  let next = current;
  if (input.mode === 'increment') next = current + 1;
  else if (input.mode === 'decrement') next = current - 1;
  else if (input.mode === 'complete') next = quest.max_attempts;
  else if (input.mode === 'reset') next = 0;

  const nowIso = new Date().toISOString();
  await runInTransaction((db) => {
    const status = upsertQuestProgressInDb(
      db,
      table,
      input.accountId,
      input.questId,
      input.cycleKey,
      next,
      quest.max_attempts,
      nowIso
    );
    const clamped = Math.max(0, Math.min(quest.max_attempts, next));
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, 'quest', ?, '', ?, ?, ?)`,
      [
        generateId('hist'),
        input.accountId,
        input.questType === 'daily' ? 'Daily Quest' : 'Weekly Quest',
        `${acc.name} · ${quest.title}: ${clamped}/${quest.max_attempts} (${status})`,
        `Siklus ${input.cycleKey}`,
        nowIso,
      ]
    );
  });
}

export async function bulkUpdateQuestProgress(input: {
  accountIds: string[];
  questIds: string[];
  questType: QuestType;
  cycleKey: string;
  mode: 'complete' | 'increment' | 'reset';
}): Promise<void> {
  if (input.accountIds.length === 0 || input.questIds.length === 0) return;

  const table =
    input.questType === 'daily'
      ? 'daily_quest_progress'
      : 'weekly_quest_progress';
  const quests = queryAll<QuestTemplate>(
    `SELECT * FROM quest_templates WHERE quest_type = ?`,
    [input.questType]
  );
  const questMap = new Map(quests.map((q) => [q.id, q]));
  const currentRows = queryAll<QuestProgressRow>(
    `SELECT * FROM ${table} WHERE cycle_key = ?`,
    [input.cycleKey]
  );
  const currentMap = new Map(
    currentRows.map((r) => [`${r.account_id}::${r.quest_id}`, r.attempts_used])
  );

  const nowIso = new Date().toISOString();
  await runInTransaction((db) => {
    for (const accId of input.accountIds) {
      for (const qId of input.questIds) {
        const q = questMap.get(qId);
        if (!q) continue;
        const cur = currentMap.get(`${accId}::${qId}`) ?? 0;
        let next = cur;
        if (input.mode === 'complete') next = q.max_attempts;
        else if (input.mode === 'increment') next = cur + 1;
        else if (input.mode === 'reset') next = 0;

        upsertQuestProgressInDb(
          db,
          table,
          accId,
          qId,
          input.cycleKey,
          next,
          q.max_attempts,
          nowIso
        );
      }
    }

    const modeLabel =
      input.mode === 'complete'
        ? 'tandai selesai'
        : input.mode === 'increment'
        ? '+1 attempt'
        : 'reset progress';
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, NULL, 'quest', ?, '', ?, ?, ?)`,
      [
        generateId('hist'),
        input.questType === 'daily' ? 'Daily Quest' : 'Weekly Quest',
        `Bulk update (${modeLabel}) untuk ${input.accountIds.length} akun · ${input.questIds.length} quest`,
        `Siklus ${input.cycleKey}`,
        nowIso,
      ]
    );
  });
}

export async function manualResetCycleProgress(
  questType: QuestType,
  cycleKey: string,
  accountIds?: string[]
): Promise<void> {
  const table =
    questType === 'daily' ? 'daily_quest_progress' : 'weekly_quest_progress';
  const nowIso = new Date().toISOString();
  await runInTransaction((db) => {
    if (accountIds && accountIds.length > 0) {
      const placeholders = accountIds.map(() => '?').join(',');
      db.run(
        `UPDATE ${table} SET attempts_used = 0, status = 'Not Started', updated_at = ? WHERE cycle_key = ? AND account_id IN (${placeholders})`,
        [nowIso, cycleKey, ...accountIds]
      );
    } else {
      db.run(
        `UPDATE ${table} SET attempts_used = 0, status = 'Not Started', updated_at = ? WHERE cycle_key = ?`,
        [nowIso, cycleKey]
      );
    }
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, NULL, 'quest_reset', ?, '', ?, ?, ?)`,
      [
        generateId('hist'),
        questType === 'daily' ? 'Daily Quest' : 'Weekly Quest',
        `Reset manual ${questType === 'daily' ? 'Daily' : 'Weekly'} Quest (${cycleKey})`,
        accountIds?.length
          ? `Untuk ${accountIds.length} akun terpilih. Riwayat siklus sebelumnya tetap aman.`
          : 'Semua akun pada siklus aktif. Riwayat siklus sebelumnya tetap aman.',
        nowIso,
      ]
    );
  });
}

/* -------------------------------------------------------------------------- */
/* Items, Drops & Inventory                                                   */
/* -------------------------------------------------------------------------- */

export function getItems(): ItemMaster[] {
  return queryAll<ItemMaster>(`SELECT * FROM items ORDER BY name ASC`);
}

export function getItemPriceHistory(itemId?: string): ItemPriceHistory[] {
  if (itemId) {
    return queryAll<ItemPriceHistory>(
      `SELECT iph.*, i.name AS item_name FROM item_price_history iph JOIN items i ON i.id = iph.item_id WHERE iph.item_id = ? ORDER BY iph.changed_at DESC`,
      [itemId]
    );
  }
  return queryAll<ItemPriceHistory>(
    `SELECT iph.*, i.name AS item_name FROM item_price_history iph JOIN items i ON i.id = iph.item_id ORDER BY iph.changed_at DESC`
  );
}

function getOrCreateItemInDb(
  db: Database,
  name: string,
  category: string,
  unitPrice: number,
  nowIso: string
): {id: string; name: string; category: string; current_price: number} {
  const cleanName = name.trim();
  const cleanCat = category.trim() || 'Other';

  const stmt = db.prepare(
    `SELECT id, name, category, current_price FROM items WHERE LOWER(name) = LOWER(?) AND LOWER(category) = LOWER(?)`
  );
  stmt.bind([cleanName, cleanCat]);
  let found: {id: string; name: string; category: string; current_price: number} | null = null;
  if (stmt.step()) {
    found = stmt.getAsObject() as unknown as {
      id: string;
      name: string;
      category: string;
      current_price: number;
    };
  }
  stmt.free();

  if (found) {
    if (unitPrice > 0 && unitPrice !== found.current_price) {
      db.run(`UPDATE items SET current_price = ?, updated_at = ? WHERE id = ?`, [
        unitPrice,
        nowIso,
        found.id,
      ]);
      db.run(
        `INSERT INTO item_price_history (id, item_id, price, changed_at, note) VALUES (?, ?, ?, ?, ?)`,
        [generateId('iph'), found.id, unitPrice, nowIso, 'Diperbarui saat pencatatan']
      );
      found.current_price = unitPrice;
    }
    return found;
  }

  const newId = generateId('itm');
  const price = Math.max(0, Number(unitPrice) || 0);
  db.run(
    `INSERT INTO items (id, name, category, current_price, updated_at) VALUES (?, ?, ?, ?, ?)`,
    [newId, cleanName, cleanCat, price, nowIso]
  );
  db.run(
    `INSERT INTO item_price_history (id, item_id, price, changed_at, note) VALUES (?, ?, ?, ?, ?)`,
    [generateId('iph'), newId, price, nowIso, 'Harga awal item']
  );
  return {id: newId, name: cleanName, category: cleanCat, current_price: price};
}

function upsertInventoryDropInDb(
  db: Database,
  accountId: string,
  itemId: string,
  sourceCategory: string,
  deltaObtained: number,
  deltaSold: number,
  nowIso: string
): void {
  db.run(
    `INSERT INTO inventory (id, account_id, item_id, source_category, total_obtained, total_sold, total_used, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)
     ON CONFLICT(account_id, item_id, source_category) DO UPDATE SET
       total_obtained = MAX(0, inventory.total_obtained + excluded.total_obtained),
       total_sold = MAX(0, inventory.total_sold + excluded.total_sold),
       updated_at = excluded.updated_at`,
    [
      generateId('inv'),
      accountId,
      itemId,
      sourceCategory,
      deltaObtained,
      deltaSold,
      nowIso,
    ]
  );
}

export function getCoinRateAtTimestamp(txAtIso: string): number {
  const row = queryOne<{price_per_1000_idr: number}>(
    `SELECT price_per_1000_idr FROM coin_price_history WHERE effective_at <= ? ORDER BY effective_at DESC LIMIT 1`,
    [txAtIso]
  );
  if (row) return row.price_per_1000_idr;
  const fallback = queryOne<{price_per_1000_idr: number}>(
    `SELECT price_per_1000_idr FROM coin_price_history ORDER BY effective_at ASC LIMIT 1`
  );
  if (fallback) return fallback.price_per_1000_idr;
  return getSettings().coin_price_per_1000;
}

export async function updateItemPrice(
  itemId: string,
  newPrice: number,
  note = ''
): Promise<void> {
  const item = queryOne<ItemMaster>(`SELECT * FROM items WHERE id = ?`, [
    itemId,
  ]);
  if (!item) return;
  const cleanPrice = Math.max(0, Number(newPrice) || 0);
  const nowIso = new Date().toISOString();

  await runInTransaction((db) => {
    db.run(`UPDATE items SET current_price = ?, updated_at = ? WHERE id = ?`, [
      cleanPrice,
      nowIso,
      itemId,
    ]);
    db.run(
      `INSERT INTO item_price_history (id, item_id, price, changed_at, note) VALUES (?, ?, ?, ?, ?)`,
      [
        generateId('iph'),
        itemId,
        cleanPrice,
        nowIso,
        note.trim() || `Harga diperbarui dari ${item.current_price} ke ${cleanPrice}`,
      ]
    );
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, NULL, 'price_change', ?, ?, ?, ?, ?)`,
      [
        generateId('hist'),
        item.category,
        item.name,
        `Harga ${item.name} diperbarui: ${item.current_price} -> ${cleanPrice} koin`,
        note.trim(),
        nowIso,
      ]
    );
  });
}

export function getItemDrops(filters?: {
  accountId?: string;
  category?: string;
  source?: string;
}): ItemDropRecord[] {
  let sql = `
    SELECT
      d.*,
      a.name AS account_name,
      a.color AS account_color,
      i.name AS item_name,
      i.category AS item_category
    FROM item_drop_records d
    JOIN accounts a ON a.id = d.account_id
    JOIN items i ON i.id = d.item_id
    WHERE 1=1
  `;
  const params: string[] = [];
  if (filters?.accountId && filters.accountId !== 'all') {
    sql += ` AND d.account_id = ?`;
    params.push(filters.accountId);
  }
  if (filters?.category && filters.category !== 'all') {
    sql += ` AND i.category = ?`;
    params.push(filters.category);
  }
  if (filters?.source && filters.source !== 'all') {
    sql += ` AND d.source = ?`;
    params.push(filters.source);
  }
  sql += ` ORDER BY d.obtained_at DESC`;
  return queryAll<ItemDropRecord>(sql, params);
}

export async function addItemDrop(input: {
  accountId: string;
  itemName: string;
  itemCategory: string;
  source: string;
  sourceCategory: string;
  quantity: number;
  unitPrice: number;
  notes?: string;
  obtainedAt?: string;
}): Promise<string> {
  const acc = queryOne<Account>(`SELECT * FROM accounts WHERE id = ?`, [
    input.accountId,
  ]);
  if (!acc) throw new Error('Akun tidak ditemukan.');
  const qty = Math.max(1, Math.floor(input.quantity));
  const price = Math.max(0, Number(input.unitPrice) || 0);
  const obtainedAt = input.obtainedAt
    ? new Date(input.obtainedAt).toISOString()
    : new Date().toISOString();
  const nowIso = new Date().toISOString();
  const dropId = generateId('drp');

  await runInTransaction((db) => {
    const item = getOrCreateItemInDb(
      db,
      input.itemName,
      input.itemCategory,
      price,
      nowIso
    );
    db.run(
      `INSERT INTO item_drop_records (id, account_id, item_id, farming_activity_id, source, source_category, quantity, unit_price, notes, obtained_at) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
      [
        dropId,
        input.accountId,
        item.id,
        input.source,
        input.sourceCategory,
        qty,
        price || item.current_price,
        (input.notes || '').trim(),
        obtainedAt,
      ]
    );
    upsertInventoryDropInDb(
      db,
      input.accountId,
      item.id,
      input.sourceCategory,
      qty,
      0,
      nowIso
    );
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, 'drop', ?, ?, ?, ?, ?)`,
      [
        generateId('hist'),
        input.accountId,
        input.source,
        item.name,
        `${acc.name} memperoleh ${qty}x ${item.name} (${input.source})`,
        (input.notes || '').trim(),
        obtainedAt,
      ]
    );
  });

  return dropId;
}

export async function updateItemDropQuantity(
  dropId: string,
  newQuantity: number,
  newNotes?: string
): Promise<void> {
  const drop = queryOne<ItemDropRecord>(
    `SELECT d.*, i.name AS item_name FROM item_drop_records d JOIN items i ON i.id = d.item_id WHERE d.id = ?`,
    [dropId]
  );
  if (!drop) return;
  const cleanQty = Math.max(1, Math.floor(newQuantity));
  const delta = cleanQty - drop.quantity;
  const nowIso = new Date().toISOString();

  await runInTransaction((db) => {
    if (delta < 0) {
      const invStmt = db.prepare(
        `SELECT total_obtained, total_sold, total_used FROM inventory WHERE account_id = ? AND item_id = ? AND source_category = ?`
      );
      invStmt.bind([drop.account_id, drop.item_id, drop.source_category]);
      if (invStmt.step()) {
        const inv = invStmt.getAsObject() as {
          total_obtained: number;
          total_sold: number;
          total_used: number;
        };
        const remaining =
          inv.total_obtained - inv.total_sold - inv.total_used;
        if (remaining + delta < 0) {
          invStmt.free();
          throw new Error(
            'Tidak bisa mengurangi jumlah drop di bawah jumlah item yang sudah terjual atau digunakan.'
          );
        }
      }
      invStmt.free();
    }

    db.run(
      `UPDATE item_drop_records SET quantity = ?, notes = COALESCE(?, notes) WHERE id = ?`,
      [cleanQty, newNotes !== undefined ? newNotes : null, dropId]
    );
    if (delta !== 0) {
      upsertInventoryDropInDb(
        db,
        drop.account_id,
        drop.item_id,
        drop.source_category,
        delta,
        0,
        nowIso
      );
    }
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, 'drop', ?, ?, ?, ?, ?)`,
      [
        generateId('hist'),
        drop.account_id,
        drop.source,
        drop.item_name,
        `Catatan drop ${drop.item_name} diperbarui: ${drop.quantity} -> ${cleanQty}`,
        '',
        nowIso,
      ]
    );
  });
}

export async function deleteItemDrop(dropId: string): Promise<void> {
  const drop = queryOne<ItemDropRecord>(
    `SELECT d.*, i.name AS item_name FROM item_drop_records d JOIN items i ON i.id = d.item_id WHERE d.id = ?`,
    [dropId]
  );
  if (!drop) return;
  const nowIso = new Date().toISOString();

  await runInTransaction((db) => {
    const invStmt = db.prepare(
      `SELECT total_obtained, total_sold, total_used FROM inventory WHERE account_id = ? AND item_id = ? AND source_category = ?`
    );
    invStmt.bind([drop.account_id, drop.item_id, drop.source_category]);
    if (invStmt.step()) {
      const inv = invStmt.getAsObject() as {
        total_obtained: number;
        total_sold: number;
        total_used: number;
      };
      const remaining = inv.total_obtained - inv.total_sold - inv.total_used;
      if (remaining - drop.quantity < 0) {
        invStmt.free();
        throw new Error(
          'Item dari catatan drop ini sudah sebagian terjual/digunakan. Batalkan penjualan terkait terlebih dahulu.'
        );
      }
    }
    invStmt.free();

    db.run(`DELETE FROM item_drop_records WHERE id = ?`, [dropId]);
    upsertInventoryDropInDb(
      db,
      drop.account_id,
      drop.item_id,
      drop.source_category,
      -drop.quantity,
      0,
      nowIso
    );
    db.run(
      `DELETE FROM inventory WHERE total_obtained <= 0 AND total_sold <= 0 AND total_used <= 0`
    );
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, 'drop', ?, ?, ?, ?, ?)`,
      [
        generateId('hist'),
        drop.account_id,
        drop.source,
        drop.item_name,
        `Catatan drop dihapus: ${drop.quantity}x ${drop.item_name}`,
        '',
        nowIso,
      ]
    );
  });
}

export function getIndividualInventory(): InventoryLot[] {
  return queryAll<InventoryLot>(`
    SELECT
      inv.id,
      inv.account_id,
      a.name AS account_name,
      a.color AS account_color,
      inv.item_id,
      i.name AS item_name,
      i.category AS item_category,
      i.current_price,
      inv.source_category,
      inv.total_obtained,
      inv.total_sold,
      inv.total_used,
      MAX(0, inv.total_obtained - inv.total_sold - inv.total_used) AS remaining_stock,
      MAX(0, inv.total_obtained - inv.total_sold - inv.total_used) * i.current_price AS estimated_value,
      inv.updated_at
    FROM inventory inv
    JOIN accounts a ON a.id = inv.account_id
    JOIN items i ON i.id = inv.item_id
    ORDER BY estimated_value DESC, i.name ASC
  `);
}

export function getGlobalInventory(): GlobalInventoryRow[] {
  return queryAll<GlobalInventoryRow>(`
    SELECT
      inv.item_id,
      i.name AS item_name,
      i.category AS item_category,
      i.current_price,
      SUM(inv.total_obtained) AS total_obtained,
      SUM(inv.total_sold) AS total_sold,
      SUM(inv.total_used) AS total_used,
      SUM(MAX(0, inv.total_obtained - inv.total_sold - inv.total_used)) AS remaining_stock,
      SUM(MAX(0, inv.total_obtained - inv.total_sold - inv.total_used)) * i.current_price AS estimated_value,
      COUNT(DISTINCT inv.account_id) AS account_count
    FROM inventory inv
    JOIN items i ON i.id = inv.item_id
    GROUP BY inv.item_id
    ORDER BY estimated_value DESC, i.name ASC
  `);
}

export async function adjustInventoryUsage(
  inventoryId: string,
  deltaUsed: number,
  reason = 'Digunakan / crafting'
): Promise<void> {
  const lot = queryOne<InventoryLot>(
    `SELECT inv.*, i.name AS item_name, a.name AS account_name FROM inventory inv JOIN items i ON i.id = inv.item_id JOIN accounts a ON a.id = inv.account_id WHERE inv.id = ?`,
    [inventoryId]
  );
  if (!lot) throw new Error('Data inventory tidak ditemukan.');

  const remaining = lot.total_obtained - lot.total_sold - lot.total_used;
  if (deltaUsed > 0 && deltaUsed > remaining) {
    throw new Error(`Stok tersisa hanya ${remaining}.`);
  }
  if (lot.total_used + deltaUsed < 0) {
    throw new Error('Jumlah digunakan tidak boleh kurang dari 0.');
  }

  const nowIso = new Date().toISOString();
  await runInTransaction((db) => {
    db.run(
      `UPDATE inventory SET total_used = total_used + ?, updated_at = ? WHERE id = ?`,
      [deltaUsed, nowIso, inventoryId]
    );
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, 'inventory_adjust', ?, ?, ?, ?, ?)`,
      [
        generateId('hist'),
        lot.account_id,
        lot.source_category,
        lot.item_name,
        `${lot.account_name} · ${deltaUsed > 0 ? 'Menggunakan' : 'Mengembalikan'} ${Math.abs(deltaUsed)}x ${lot.item_name}`,
        reason,
        nowIso,
      ]
    );
  });
}

/* -------------------------------------------------------------------------- */
/* Farming Activities                                                         */
/* -------------------------------------------------------------------------- */

export function getFarmingActivities(filters?: {
  accountId?: string;
  category?: string;
}): FarmingActivity[] {
  let sql = `
    SELECT fa.*, a.name AS account_name, a.color AS account_color
    FROM farming_activities fa
    JOIN accounts a ON a.id = fa.account_id
    WHERE 1=1
  `;
  const params: string[] = [];
  if (filters?.accountId && filters.accountId !== 'all') {
    sql += ` AND fa.account_id = ?`;
    params.push(filters.accountId);
  }
  if (filters?.category && filters.category !== 'all') {
    sql += ` AND fa.category = ?`;
    params.push(filters.category);
  }
  sql += ` ORDER BY fa.activity_at DESC`;
  const activities = queryAll<FarmingActivity>(sql, params);

  const allDrops = queryAll<ItemDropRecord>(`
    SELECT d.*, i.name AS item_name, i.category AS item_category
    FROM item_drop_records d
    JOIN items i ON i.id = d.item_id
    WHERE d.farming_activity_id IS NOT NULL
  `);
  const dropMap = new Map<string, ItemDropRecord[]>();
  for (const d of allDrops) {
    if (!d.farming_activity_id) continue;
    const arr = dropMap.get(d.farming_activity_id) || [];
    arr.push(d);
    dropMap.set(d.farming_activity_id, arr);
  }
  return activities.map((act) => ({
    ...act,
    drops: dropMap.get(act.id) || [],
  }));
}

export async function logFarmingActivity(input: {
  accountId: string;
  category: string;
  subCategory: string;
  targetName: string;
  location?: string;
  runsCount?: number;
  durationMinutes?: number;
  notes?: string;
  activityAt?: string;
  drops: {
    itemName: string;
    itemCategory: string;
    quantity: number;
    soldQuantity?: number;
    unitPrice: number;
  }[];
}): Promise<string> {
  const acc = queryOne<Account>(`SELECT * FROM accounts WHERE id = ?`, [
    input.accountId,
  ]);
  if (!acc) throw new Error('Akun tidak ditemukan.');

  const actId = generateId('fa');
  const activityAt = input.activityAt
    ? new Date(input.activityAt).toISOString()
    : new Date().toISOString();
  const nowIso = new Date().toISOString();
  const idrRate = getCoinRateAtTimestamp(activityAt);

  await runInTransaction((db) => {
    db.run(
      `INSERT INTO farming_activities (id, account_id, category, sub_category, target_name, location, runs_count, duration_minutes, notes, activity_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        actId,
        input.accountId,
        input.category,
        input.subCategory || input.category,
        input.targetName.trim(),
        (input.location || '').trim(),
        Math.max(1, Math.floor(input.runsCount || 1)),
        Math.max(0, Math.floor(input.durationMinutes || 0)),
        (input.notes || '').trim(),
        activityAt,
        nowIso,
      ]
    );

    const summaryItems: string[] = [];
    let totalAutoIncome = 0;

    for (const d of input.drops) {
      if (!d.itemName.trim() || d.quantity <= 0) continue;
      const qty = Math.floor(d.quantity);
      const soldQty = Math.min(qty, Math.max(0, Math.floor(d.soldQuantity || 0)));
      const price = Math.max(0, Number(d.unitPrice) || 0);
      const item = getOrCreateItemInDb(
        db,
        d.itemName,
        d.itemCategory,
        price,
        nowIso
      );
      const dropSource =
        input.category === 'Dungeon Farming'
          ? input.subCategory || 'Custom Dungeon'
          : input.category;

      db.run(
        `INSERT INTO item_drop_records (id, account_id, item_id, farming_activity_id, source, source_category, quantity, unit_price, notes, obtained_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          generateId('drp'),
          input.accountId,
          item.id,
          actId,
          dropSource,
          input.category,
          qty,
          price || item.current_price,
          soldQty > 0
            ? `${qty - soldQty} disimpan, ${soldQty} langsung dijual`
            : (input.notes || '').trim(),
          activityAt,
        ]
      );

      upsertInventoryDropInDb(
        db,
        input.accountId,
        item.id,
        input.category,
        qty,
        soldQty,
        nowIso
      );

      if (soldQty > 0) {
        const unitSell = price || item.current_price;
        const saleTotal = soldQty * unitSell;
        const saleId = generateId('sal');
        db.run(
          `INSERT INTO item_sales (id, account_id, item_id, source_category, quantity, unit_price, total_price, coins_received, buyer_name, status, notes, sold_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completed', ?, ?, ?)`,
          [
            saleId,
            input.accountId,
            item.id,
            input.category,
            soldQty,
            unitSell,
            saleTotal,
            saleTotal,
            'Direct Sale',
            `Penjualan langsung dari ${input.category}`,
            activityAt,
            nowIso,
          ]
        );
        db.run(
          `UPDATE accounts SET coin_balance = coin_balance + ? WHERE id = ?`,
          [saleTotal, input.accountId]
        );
        db.run(
          `INSERT INTO coin_transactions (id, account_id, tx_type, source_category, related_sale_id, amount_coins, direction, idr_rate_per_1000, actual_idr_received, counterparty, notes, tx_at) VALUES (?, ?, 'sale_income', ?, ?, ?, 'in', ?, 0, 'Direct Sale', ?, ?)`,
          [
            generateId('ctx'),
            input.accountId,
            input.category,
            saleId,
            saleTotal,
            idrRate,
            `Penjualan ${soldQty}x ${item.name} (${input.category})`,
            activityAt,
          ]
        );
        totalAutoIncome += saleTotal;
      }

      summaryItems.push(`${qty}x ${item.name}`);
    }

    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, 'farming', ?, ?, ?, ?, ?)`,
      [
        generateId('hist'),
        input.accountId,
        input.category,
        summaryItems.join(', '),
        `${acc.name} · ${input.subCategory || input.category}: ${input.targetName.trim()}`,
        [
          summaryItems.length > 0 ? `Drop: ${summaryItems.join(', ')}` : '',
          totalAutoIncome > 0 ? `Penjualan langsung: +${totalAutoIncome} koin` : '',
          input.notes?.trim() || '',
        ]
          .filter(Boolean)
          .join(' · '),
        activityAt,
      ]
    );
  });

  return actId;
}

export async function deleteFarmingActivity(activityId: string): Promise<void> {
  const act = queryOne<FarmingActivity>(
    `SELECT * FROM farming_activities WHERE id = ?`,
    [activityId]
  );
  if (!act) return;
  const nowIso = new Date().toISOString();

  await runInTransaction((db) => {
    const drops = db.prepare(
      `SELECT * FROM item_drop_records WHERE farming_activity_id = ?`
    );
    drops.bind([activityId]);
    const dropRows: ItemDropRecord[] = [];
    while (drops.step()) {
      dropRows.push(drops.getAsObject() as unknown as ItemDropRecord);
    }
    drops.free();

    for (const d of dropRows) {
      const invStmt = db.prepare(
        `SELECT total_obtained, total_sold, total_used FROM inventory WHERE account_id = ? AND item_id = ? AND source_category = ?`
      );
      invStmt.bind([d.account_id, d.item_id, d.source_category]);
      if (invStmt.step()) {
        const inv = invStmt.getAsObject() as {
          total_obtained: number;
          total_sold: number;
          total_used: number;
        };
        const remaining = inv.total_obtained - inv.total_sold - inv.total_used;
        if (remaining - d.quantity < 0) {
          invStmt.free();
          throw new Error(
            'Item dari aktivitas farming ini sudah terjual/digunakan. Batalkan penjualan terkait terlebih dahulu.'
          );
        }
      }
      invStmt.free();

      upsertInventoryDropInDb(
        db,
        d.account_id,
        d.item_id,
        d.source_category,
        -d.quantity,
        0,
        nowIso
      );
    }

    db.run(`DELETE FROM item_drop_records WHERE farming_activity_id = ?`, [
      activityId,
    ]);
    db.run(`DELETE FROM farming_activities WHERE id = ?`, [activityId]);
    db.run(
      `DELETE FROM inventory WHERE total_obtained <= 0 AND total_sold <= 0 AND total_used <= 0`
    );
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, 'farming', ?, '', ?, '', ?)`,
      [
        generateId('hist'),
        act.account_id,
        act.category,
        `Aktivitas farming dihapus: ${act.target_name}`,
        nowIso,
      ]
    );
  });
}

/* -------------------------------------------------------------------------- */
/* Item Sales Management (Pending / Completed / Cancelled + Reversal)         */
/* -------------------------------------------------------------------------- */

export function getItemSales(filters?: {
  accountId?: string;
  status?: string;
}): ItemSale[] {
  let sql = `
    SELECT
      s.*,
      a.name AS account_name,
      a.color AS account_color,
      i.name AS item_name,
      i.category AS item_category
    FROM item_sales s
    JOIN accounts a ON a.id = s.account_id
    JOIN items i ON i.id = s.item_id
    WHERE 1=1
  `;
  const params: string[] = [];
  if (filters?.accountId && filters.accountId !== 'all') {
    sql += ` AND s.account_id = ?`;
    params.push(filters.accountId);
  }
  if (filters?.status && filters.status !== 'all') {
    sql += ` AND s.status = ?`;
    params.push(filters.status);
  }
  sql += ` ORDER BY s.sold_at DESC`;
  return queryAll<ItemSale>(sql, params);
}

export async function createItemSale(input: {
  inventoryId: string;
  quantity: number;
  unitPrice: number;
  coinsReceived?: number;
  buyerName?: string;
  status: SaleStatus;
  notes?: string;
  soldAt?: string;
}): Promise<string> {
  const lot = queryOne<InventoryLot>(
    `SELECT inv.*, i.name AS item_name, i.category AS item_category, a.name AS account_name
     FROM inventory inv
     JOIN items i ON i.id = inv.item_id
     JOIN accounts a ON a.id = inv.account_id
     WHERE inv.id = ?`,
    [input.inventoryId]
  );
  if (!lot) throw new Error('Stok item tidak ditemukan.');

  const qty = Math.max(1, Math.floor(input.quantity));
  const remaining = lot.total_obtained - lot.total_sold - lot.total_used;
  if (input.status === 'Completed' && qty > remaining) {
    throw new Error(
      `Stok ${lot.item_name} tidak cukup (tersisa ${remaining}).`
    );
  }

  const unitPrice = Math.max(0, Number(input.unitPrice) || 0);
  const totalPrice = qty * unitPrice;
  const coinsReceived =
    input.status === 'Completed'
      ? Math.max(
          0,
          input.coinsReceived !== undefined ? Number(input.coinsReceived) : totalPrice
        )
      : 0;

  const saleId = generateId('sal');
  const soldAt = input.soldAt
    ? new Date(input.soldAt).toISOString()
    : new Date().toISOString();
  const nowIso = new Date().toISOString();
  const idrRate = getCoinRateAtTimestamp(soldAt);

  await runInTransaction((db) => {
    db.run(
      `INSERT INTO item_sales (id, account_id, item_id, source_category, quantity, unit_price, total_price, coins_received, buyer_name, status, notes, sold_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        saleId,
        lot.account_id,
        lot.item_id,
        lot.source_category,
        qty,
        unitPrice,
        totalPrice,
        coinsReceived,
        (input.buyerName || '').trim(),
        input.status,
        (input.notes || '').trim(),
        soldAt,
        nowIso,
      ]
    );

    if (input.status === 'Completed') {
      db.run(
        `UPDATE inventory SET total_sold = total_sold + ?, updated_at = ? WHERE id = ?`,
        [qty, nowIso, lot.id]
      );
      db.run(
        `UPDATE accounts SET coin_balance = coin_balance + ? WHERE id = ?`,
        [coinsReceived, lot.account_id]
      );
      db.run(
        `INSERT INTO coin_transactions (id, account_id, tx_type, source_category, related_sale_id, amount_coins, direction, idr_rate_per_1000, actual_idr_received, counterparty, notes, tx_at) VALUES (?, ?, 'sale_income', ?, ?, ?, 'in', ?, 0, ?, ?, ?)`,
        [
          generateId('ctx'),
          lot.account_id,
          lot.source_category,
          saleId,
          coinsReceived,
          idrRate,
          (input.buyerName || '').trim(),
          `Penjualan ${qty}x ${lot.item_name}`,
          soldAt,
        ]
      );
    }

    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, 'sale', ?, ?, ?, ?, ?)`,
      [
        generateId('hist'),
        lot.account_id,
        lot.source_category,
        lot.item_name,
        `${lot.account_name} · Penjualan ${qty}x ${lot.item_name} [${input.status}]`,
        input.status === 'Completed'
          ? `+${coinsReceived} koin · Buyer: ${input.buyerName || '-'}`
          : `Estimasi: ${totalPrice} koin · Buyer: ${input.buyerName || '-'}`,
        soldAt,
      ]
    );
  });

  return saleId;
}

export async function transitionSaleStatus(
  saleId: string,
  newStatus: SaleStatus
): Promise<void> {
  const sale = queryOne<ItemSale>(
    `SELECT s.*, i.name AS item_name, a.name AS account_name
     FROM item_sales s
     JOIN items i ON i.id = s.item_id
     JOIN accounts a ON a.id = s.account_id
     WHERE s.id = ?`,
    [saleId]
  );
  if (!sale || sale.status === newStatus) return;

  const nowIso = new Date().toISOString();
  const idrRate = getCoinRateAtTimestamp(sale.sold_at);

  await runInTransaction((db) => {
    // Pending -> Completed
    if (sale.status === 'Pending' && newStatus === 'Completed') {
      const invStmt = db.prepare(
        `SELECT id, total_obtained, total_sold, total_used FROM inventory WHERE account_id = ? AND item_id = ? AND source_category = ?`
      );
      invStmt.bind([sale.account_id, sale.item_id, sale.source_category]);
      let invId = '';
      let remaining = 0;
      if (invStmt.step()) {
        const row = invStmt.getAsObject() as {
          id: string;
          total_obtained: number;
          total_sold: number;
          total_used: number;
        };
        invId = row.id;
        remaining = row.total_obtained - row.total_sold - row.total_used;
      }
      invStmt.free();

      if (!invId || remaining < sale.quantity) {
        throw new Error(
          `Stok ${sale.item_name} tidak cukup untuk menyelesaikan penjualan (tersisa ${remaining}).`
        );
      }

      const coins = sale.total_price;
      db.run(
        `UPDATE item_sales SET status = 'Completed', coins_received = ? WHERE id = ?`,
        [coins, saleId]
      );
      db.run(
        `UPDATE inventory SET total_sold = total_sold + ?, updated_at = ? WHERE id = ?`,
        [sale.quantity, nowIso, invId]
      );
      db.run(
        `UPDATE accounts SET coin_balance = coin_balance + ? WHERE id = ?`,
        [coins, sale.account_id]
      );
      db.run(
        `INSERT INTO coin_transactions (id, account_id, tx_type, source_category, related_sale_id, amount_coins, direction, idr_rate_per_1000, actual_idr_received, counterparty, notes, tx_at) VALUES (?, ?, 'sale_income', ?, ?, ?, 'in', ?, 0, ?, ?, ?)`,
        [
          generateId('ctx'),
          sale.account_id,
          sale.source_category,
          saleId,
          coins,
          idrRate,
          sale.buyer_name,
          `Penyelesaian penjualan ${sale.quantity}x ${sale.item_name}`,
          nowIso,
        ]
      );
      db.run(
        `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, 'sale', ?, ?, ?, ?, ?)`,
        [
          generateId('hist'),
          sale.account_id,
          sale.source_category,
          sale.item_name,
          `${sale.account_name} menyelesaikan penjualan ${sale.quantity}x ${sale.item_name} (+${coins} koin)`,
          '',
          nowIso,
        ]
      );
      return;
    }

    // Pending -> Cancelled
    if (sale.status === 'Pending' && newStatus === 'Cancelled') {
      db.run(`UPDATE item_sales SET status = 'Cancelled' WHERE id = ?`, [
        saleId,
      ]);
      db.run(
        `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, 'sale', ?, ?, ?, '', ?)`,
        [
          generateId('hist'),
          sale.account_id,
          sale.source_category,
          sale.item_name,
          `Transaksi pending dibatalkan: ${sale.quantity}x ${sale.item_name}`,
          nowIso,
        ]
      );
      return;
    }

    // Completed -> Cancelled (Reversal!)
    if (sale.status === 'Completed' && newStatus === 'Cancelled') {
      db.run(
        `UPDATE item_sales SET status = 'Cancelled', coins_received = 0 WHERE id = ?`,
        [saleId]
      );
      db.run(
        `UPDATE inventory SET total_sold = MAX(0, total_sold - ?), updated_at = ? WHERE account_id = ? AND item_id = ? AND source_category = ?`,
        [
          sale.quantity,
          nowIso,
          sale.account_id,
          sale.item_id,
          sale.source_category,
        ]
      );
      db.run(
        `UPDATE accounts SET coin_balance = MAX(0, coin_balance - ?) WHERE id = ?`,
        [sale.coins_received, sale.account_id]
      );
      db.run(
        `INSERT INTO coin_transactions (id, account_id, tx_type, source_category, related_sale_id, amount_coins, direction, idr_rate_per_1000, actual_idr_received, counterparty, notes, tx_at) VALUES (?, ?, 'sale_reversal', ?, ?, ?, 'out', ?, 0, ?, ?, ?)`,
        [
          generateId('ctx'),
          sale.account_id,
          sale.source_category,
          saleId,
          sale.coins_received,
          idrRate,
          sale.buyer_name,
          `Reversal pembatalan penjualan ${sale.quantity}x ${sale.item_name}`,
          nowIso,
        ]
      );
      db.run(
        `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, 'sale', ?, ?, ?, ?, ?)`,
        [
          generateId('hist'),
          sale.account_id,
          sale.source_category,
          sale.item_name,
          `Reversal penjualan ${sale.quantity}x ${sale.item_name}: stok dikembalikan, saldo -${sale.coins_received} koin`,
          'Pembatalan transaksi selesai',
          nowIso,
        ]
      );
      return;
    }

    throw new Error(
      `Transisi status dari ${sale.status} ke ${newStatus} tidak didukung.`
    );
  });
}

/* -------------------------------------------------------------------------- */
/* Coin Transactions & Coin-to-IDR Price History                              */
/* -------------------------------------------------------------------------- */

export function getCoinTransactions(filters?: {
  accountId?: string;
  txType?: string;
}): CoinTransaction[] {
  let sql = `
    SELECT ct.*, a.name AS account_name, a.color AS account_color
    FROM coin_transactions ct
    JOIN accounts a ON a.id = ct.account_id
    WHERE 1=1
  `;
  const params: string[] = [];
  if (filters?.accountId && filters.accountId !== 'all') {
    sql += ` AND ct.account_id = ?`;
    params.push(filters.accountId);
  }
  if (filters?.txType && filters.txType !== 'all') {
    sql += ` AND ct.tx_type = ?`;
    params.push(filters.txType);
  }
  sql += ` ORDER BY ct.tx_at DESC`;
  return queryAll<CoinTransaction>(sql, params);
}

export function getCoinPriceHistory(): CoinPriceHistory[] {
  return queryAll<CoinPriceHistory>(
    `SELECT * FROM coin_price_history ORDER BY effective_at DESC`
  );
}

export async function updateCoinPrice(
  pricePer1000: number,
  note = ''
): Promise<void> {
  const cleanPrice = Math.max(0, Number(pricePer1000) || 0);
  const current = getSettings().coin_price_per_1000;
  const nowIso = new Date().toISOString();
  await runInTransaction((db) => {
    db.run(
      `INSERT INTO settings (key, value) VALUES ('coin_price_per_1000', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [String(cleanPrice)]
    );
    db.run(
      `INSERT INTO coin_price_history (id, price_per_1000_idr, effective_at, note) VALUES (?, ?, ?, ?)`,
      [
        generateId('cph'),
        cleanPrice,
        nowIso,
        note.trim() || `Update kurs koin`,
      ]
    );
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, NULL, 'price_change', 'Coin Rate', '', ?, ?, ?)`,
      [
        generateId('hist'),
        `Harga koin diperbarui: Rp${current.toLocaleString('id-ID')} -> Rp${cleanPrice.toLocaleString('id-ID')} / 1.000 koin`,
        note.trim(),
        nowIso,
      ]
    );
  });
}

export async function recordCoinTransaction(input: {
  accountId: string;
  txType: Extract<CoinTxType, 'coin_in' | 'coin_out' | 'coin_sold'>;
  amountCoins: number;
  actualIdrReceived?: number;
  counterparty?: string;
  notes?: string;
  txAt?: string;
}): Promise<string> {
  const acc = queryOne<Account>(`SELECT * FROM accounts WHERE id = ?`, [
    input.accountId,
  ]);
  if (!acc) throw new Error('Akun tidak ditemukan.');

  const amount = Math.max(1, Number(input.amountCoins) || 0);
  const direction: 'in' | 'out' = input.txType === 'coin_in' ? 'in' : 'out';
  if (direction === 'out' && acc.coin_balance < amount) {
    throw new Error(
      `Saldo koin ${acc.name} tidak mencukupi (tersisa ${acc.coin_balance}).`
    );
  }

  const txAt = input.txAt
    ? new Date(input.txAt).toISOString()
    : new Date().toISOString();
  const rateSnapshot = getCoinRateAtTimestamp(txAt);
  const actualIdr =
    input.txType === 'coin_sold'
      ? Math.max(
          0,
          input.actualIdrReceived !== undefined
            ? Number(input.actualIdrReceived)
            : coinsToIDR(amount, rateSnapshot)
        )
      : 0;

  const txId = generateId('ctx');
  await runInTransaction((db) => {
    db.run(
      `INSERT INTO coin_transactions (id, account_id, tx_type, source_category, related_sale_id, amount_coins, direction, idr_rate_per_1000, actual_idr_received, counterparty, notes, tx_at) VALUES (?, ?, ?, 'Other', NULL, ?, ?, ?, ?, ?, ?, ?)`,
      [
        txId,
        input.accountId,
        input.txType,
        amount,
        direction,
        rateSnapshot,
        actualIdr,
        (input.counterparty || '').trim(),
        (input.notes || '').trim(),
        txAt,
      ]
    );
    db.run(
      `UPDATE accounts SET coin_balance = coin_balance + ? WHERE id = ?`,
      [direction === 'in' ? amount : -amount, input.accountId]
    );

    const summary =
      input.txType === 'coin_sold'
        ? `${acc.name} menjual ${amount.toLocaleString('id-ID')} koin -> Rp${actualIdr.toLocaleString('id-ID')}`
        : input.txType === 'coin_in'
        ? `${acc.name} menerima +${amount.toLocaleString('id-ID')} koin`
        : `${acc.name} mengeluarkan -${amount.toLocaleString('id-ID')} koin`;

    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, ?, 'Other', '', ?, ?, ?)`,
      [
        generateId('hist'),
        input.accountId,
        input.txType,
        summary,
        input.notes?.trim() || `Rate snapshot Rp${rateSnapshot.toLocaleString('id-ID')}/1k`,
        txAt,
      ]
    );
  });

  return txId;
}

/* -------------------------------------------------------------------------- */
/* Dashboard, Profit Analysis & History                                       */
/* -------------------------------------------------------------------------- */

export function getDashboardMetrics(): DashboardMetrics {
  const settings = getSettings();
  const dailyCycle = getDailyCycleKey(settings.daily_reset_time);
  const weeklyCycle = getWeeklyCycleKey(
    settings.weekly_reset_day,
    settings.weekly_reset_time
  );

  const accounts = getAccounts();
  const activeAccounts = accounts.filter((a) => a.is_active === 1);
  const dailyTemplates = queryAll<QuestTemplate>(
    `SELECT * FROM quest_templates WHERE quest_type = 'daily' AND is_active = 1`
  );
  const weeklyTemplates = queryAll<QuestTemplate>(
    `SELECT * FROM quest_templates WHERE quest_type = 'weekly' AND is_active = 1`
  );
  const dailyProg = queryAll<QuestProgressRow>(
    `SELECT * FROM daily_quest_progress WHERE cycle_key = ?`,
    [dailyCycle]
  );
  const weeklyProg = queryAll<QuestProgressRow>(
    `SELECT * FROM weekly_quest_progress WHERE cycle_key = ?`,
    [weeklyCycle]
  );

  const activeDailyIds = new Set(dailyTemplates.map((q) => q.id));
  const activeWeeklyIds = new Set(weeklyTemplates.map((q) => q.id));

  let dailyCompletedAccounts = 0;
  let weeklyCompletedAccounts = 0;
  let completedDailyQuestsCount = 0;
  let completedWeeklyQuestsCount = 0;

  for (const acc of activeAccounts) {
    const dDone = dailyProg.filter(
      (p) =>
        p.account_id === acc.id &&
        activeDailyIds.has(p.quest_id) &&
        p.status === 'Completed'
    ).length;
    const wDone = weeklyProg.filter(
      (p) =>
        p.account_id === acc.id &&
        activeWeeklyIds.has(p.quest_id) &&
        p.status === 'Completed'
    ).length;
    completedDailyQuestsCount += dDone;
    completedWeeklyQuestsCount += wDone;
    if (dailyTemplates.length > 0 && dDone >= dailyTemplates.length) {
      dailyCompletedAccounts++;
    }
    if (weeklyTemplates.length > 0 && wDone >= weeklyTemplates.length) {
      weeklyCompletedAccounts++;
    }
  }

  const totalDailyQuestsCount = activeAccounts.length * dailyTemplates.length;
  const totalWeeklyQuestsCount = activeAccounts.length * weeklyTemplates.length;

  const farmRows = queryAll<{category: string; cnt: number}>(
    `SELECT category, COUNT(*) AS cnt FROM farming_activities GROUP BY category`
  );
  const farmMap = new Map(farmRows.map((r) => [r.category, r.cnt]));
  const knownCats = new Set([
    'Dungeon Farming',
    'Monster Farming',
    'Agriculture',
    'Fishing',
  ]);
  const otherFarmCount = farmRows
    .filter((r) => !knownCats.has(r.category))
    .reduce((s, r) => s + r.cnt, 0);

  const invAgg = queryOne<{
    total_obtained: number;
    total_sold: number;
    total_used: number;
    total_remaining: number;
    inv_value: number;
  }>(`
    SELECT
      COALESCE(SUM(inv.total_obtained), 0) AS total_obtained,
      COALESCE(SUM(inv.total_sold), 0) AS total_sold,
      COALESCE(SUM(inv.total_used), 0) AS total_used,
      COALESCE(SUM(MAX(0, inv.total_obtained - inv.total_sold - inv.total_used)), 0) AS total_remaining,
      COALESCE(SUM(MAX(0, inv.total_obtained - inv.total_sold - inv.total_used) * i.current_price), 0) AS inv_value
    FROM inventory inv
    JOIN items i ON i.id = inv.item_id
  `);

  const now = new Date();
  const startOfDay = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).toISOString();
  const weekStartDate = new Date(now);
  weekStartDate.setDate(now.getDate() - 6);
  const startOfWeek = new Date(
    weekStartDate.getFullYear(),
    weekStartDate.getMonth(),
    weekStartDate.getDate()
  ).toISOString();
  const startOfMonth = new Date(
    now.getFullYear(),
    now.getMonth(),
    1
  ).toISOString();

  const salesCompleted = queryAll<ItemSale>(
    `SELECT * FROM item_sales WHERE status = 'Completed'`
  );
  const todayEarned = salesCompleted
    .filter((s) => s.sold_at >= startOfDay)
    .reduce((sum, s) => sum + s.coins_received, 0);
  const weekEarned = salesCompleted
    .filter((s) => s.sold_at >= startOfWeek)
    .reduce((sum, s) => sum + s.coins_received, 0);
  const monthEarned = salesCompleted
    .filter((s) => s.sold_at >= startOfMonth)
    .reduce((sum, s) => sum + s.coins_received, 0);
  const totalEarned = salesCompleted.reduce(
    (sum, s) => sum + s.coins_received,
    0
  );

  // Historical IDR value of actual completed sales using each transaction's snapshot rate
  const actualIncomeIdrRow = queryOne<{idr_val: number}>(`
    SELECT COALESCE(SUM((amount_coins / 1000.0) * idr_rate_per_1000), 0) AS idr_val
    FROM coin_transactions
    WHERE tx_type = 'sale_income'
  `);
  const reversalIdrRow = queryOne<{idr_val: number}>(`
    SELECT COALESCE(SUM((amount_coins / 1000.0) * idr_rate_per_1000), 0) AS idr_val
    FROM coin_transactions
    WHERE tx_type = 'sale_reversal'
  `);

  const coinSoldRow = queryOne<{sold_coins: number; actual_idr: number}>(`
    SELECT
      COALESCE(SUM(amount_coins), 0) AS sold_coins,
      COALESCE(SUM(actual_idr_received), 0) AS actual_idr
    FROM coin_transactions
    WHERE tx_type = 'coin_sold'
  `);

  const currentBalance = accounts.reduce((sum, a) => sum + a.coin_balance, 0);
  const estimatedInventoryCoins = invAgg?.inv_value ?? 0;
  const coinBalanceIdr = coinsToIDR(
    currentBalance,
    settings.coin_price_per_1000
  );
  const inventoryValueIdr = coinsToIDR(
    estimatedInventoryCoins,
    settings.coin_price_per_1000
  );

  return {
    totalAccounts: accounts.length,
    activeAccounts: activeAccounts.length,
    dailyCompletedAccounts,
    dailyIncompleteAccounts: Math.max(
      0,
      activeAccounts.length - dailyCompletedAccounts
    ),
    weeklyCompletedAccounts,
    totalDailyQuestsCount,
    completedDailyQuestsCount,
    incompleteDailyQuestsCount: Math.max(
      0,
      totalDailyQuestsCount - completedDailyQuestsCount
    ),
    totalWeeklyQuestsCount,
    completedWeeklyQuestsCount,
    incompleteWeeklyQuestsCount: Math.max(
      0,
      totalWeeklyQuestsCount - completedWeeklyQuestsCount
    ),
    farmingCounts: {
      dungeon: farmMap.get('Dungeon Farming') ?? 0,
      monster: farmMap.get('Monster Farming') ?? 0,
      agriculture: farmMap.get('Agriculture') ?? 0,
      fishing: farmMap.get('Fishing') ?? 0,
      other: otherFarmCount,
    },
    itemSummary: {
      totalObtained: invAgg?.total_obtained ?? 0,
      totalSold: invAgg?.total_sold ?? 0,
      totalUsed: invAgg?.total_used ?? 0,
      totalRemaining: invAgg?.total_remaining ?? 0,
      estimatedInventoryCoins,
    },
    coinSummary: {
      todayEarned,
      weekEarned,
      monthEarned,
      totalEarned,
      totalSold: coinSoldRow?.sold_coins ?? 0,
      currentBalance,
    },
    financialSummary: {
      coinPricePer1000: settings.coin_price_per_1000,
      coinBalanceIdr,
      inventoryValueIdr,
      totalWealthIdr: coinBalanceIdr + inventoryValueIdr,
      actualIncomeIdrEstimate: Math.max(
        0,
        (actualIncomeIdrRow?.idr_val ?? 0) - (reversalIdrRow?.idr_val ?? 0)
      ),
      actualIdrFromCoinSales: coinSoldRow?.actual_idr ?? 0,
    },
  };
}

export function getIncomeSeries(
  period: 'daily' | 'weekly' | 'monthly'
): {label: string; coins: number; idr: number}[] {
  const sales = queryAll<ItemSale>(
    `SELECT * FROM item_sales WHERE status = 'Completed' ORDER BY sold_at ASC`
  );
  const txs = queryAll<CoinTransaction>(
    `SELECT * FROM coin_transactions WHERE tx_type = 'sale_income'`
  );
  const rateBySale = new Map(
    txs.map((t) => [t.related_sale_id, t.idr_rate_per_1000])
  );
  const defaultRate = getSettings().coin_price_per_1000;

  const now = new Date();
  const buckets: {key: string; label: string; coins: number; idr: number}[] =
    [];

  if (period === 'daily') {
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = toLocalDateString(d);
      const label = new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
      }).format(d);
      buckets.push({key, label, coins: 0, idr: 0});
    }
    for (const s of sales) {
      const k = toLocalDateString(new Date(s.sold_at));
      const b = buckets.find((x) => x.key === k);
      if (b) {
        b.coins += s.coins_received;
        const rate = rateBySale.get(s.id) ?? defaultRate;
        b.idr += coinsToIDR(s.coins_received, rate);
      }
    }
  } else if (period === 'weekly') {
    for (let i = 5; i >= 0; i--) {
      const end = new Date(now);
      end.setDate(now.getDate() - i * 7);
      const start = new Date(end);
      start.setDate(end.getDate() - 6);
      const label = `${start.getDate()}/${start.getMonth() + 1}`;
      buckets.push({
        key: `${toLocalDateString(start)}_${toLocalDateString(end)}`,
        label,
        coins: 0,
        idr: 0,
      });
    }
    for (const s of sales) {
      const sd = toLocalDateString(new Date(s.sold_at));
      const b = buckets.find((x) => {
        const [st, en] = x.key.split('_');
        return sd >= st && sd <= en;
      });
      if (b) {
        b.coins += s.coins_received;
        const rate = rateBySale.get(s.id) ?? defaultRate;
        b.idr += coinsToIDR(s.coins_received, rate);
      }
    }
  } else {
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        '0'
      )}`;
      const label = new Intl.DateTimeFormat('id-ID', {
        month: 'short',
        year: '2-digit',
      }).format(d);
      buckets.push({key, label, coins: 0, idr: 0});
    }
    for (const s of sales) {
      const d = new Date(s.sold_at);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        '0'
      )}`;
      const b = buckets.find((x) => x.key === key);
      if (b) {
        b.coins += s.coins_received;
        const rate = rateBySale.get(s.id) ?? defaultRate;
        b.idr += coinsToIDR(s.coins_received, rate);
      }
    }
  }

  return buckets.map(({label, coins, idr}) => ({label, coins, idr}));
}

export function getFarmingProfitAnalysis(filters: {
  startDate?: string;
  endDate?: string;
  accountId?: string;
  category?: string;
}): FarmingProfitRow[] {
  const startIso = filters.startDate
    ? new Date(`${filters.startDate}T00:00:00`).toISOString()
    : '';
  const endIso = filters.endDate
    ? new Date(`${filters.endDate}T23:59:59`).toISOString()
    : '';

  const actCats = new Set<string>([
    'Dungeon Farming',
    'Monster Farming',
    'Agriculture',
    'Fishing',
  ]);
  const activities = getFarmingActivities({
    accountId: filters.accountId,
    category: filters.category,
  }).filter((a) => {
    if (startIso && a.activity_at < startIso) return false;
    if (endIso && a.activity_at > endIso) return false;
    return true;
  });

  const drops = getItemDrops({accountId: filters.accountId}).filter((d) => {
    if (filters.category && filters.category !== 'all' && d.source_category !== filters.category)
      return false;
    if (startIso && d.obtained_at < startIso) return false;
    if (endIso && d.obtained_at > endIso) return false;
    return true;
  });

  const sales = getItemSales({
    accountId: filters.accountId,
    status: 'Completed',
  }).filter((s) => {
    if (filters.category && filters.category !== 'all' && s.source_category !== filters.category)
      return false;
    if (startIso && s.sold_at < startIso) return false;
    if (endIso && s.sold_at > endIso) return false;
    return true;
  });

  const invLots = getIndividualInventory().filter((l) => {
    if (filters.accountId && filters.accountId !== 'all' && l.account_id !== filters.accountId)
      return false;
    if (filters.category && filters.category !== 'all' && l.source_category !== filters.category)
      return false;
    return true;
  });

  for (const a of activities) actCats.add(a.category);
  for (const d of drops) actCats.add(d.source_category);
  for (const s of sales) actCats.add(s.source_category);

  const cats =
    filters.category && filters.category !== 'all'
      ? [filters.category]
      : Array.from(actCats);

  return cats.map((cat) => {
    const catActs = activities.filter((a) => a.category === cat);
    const catDrops = drops.filter((d) => d.source_category === cat);
    const catSales = sales.filter((s) => s.source_category === cat);
    const catInv = invLots.filter((l) => l.source_category === cat);

    return {
      category: cat,
      activityCount: catActs.length,
      itemsObtained: catDrops.reduce((s, d) => s + d.quantity, 0),
      itemsSold: catSales.reduce((s, x) => s + x.quantity, 0),
      itemsRemaining: catInv.reduce((s, l) => s + l.remaining_stock, 0),
      coinsEarned: catSales.reduce((s, x) => s + x.coins_received, 0),
      unsoldItemValueCoins: catInv.reduce((s, l) => s + l.estimated_value, 0),
    };
  });
}

export function getActivityHistory(filters?: {
  accountId?: string;
  actionType?: string;
  category?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
}): ActivityHistoryEntry[] {
  let sql = `
    SELECT
      h.*,
      COALESCE(a.name, 'Global / Sistem') AS account_name
    FROM activity_history h
    LEFT JOIN accounts a ON a.id = h.account_id
    WHERE 1=1
  `;
  const params: string[] = [];
  if (filters?.accountId && filters.accountId !== 'all') {
    sql += ` AND h.account_id = ?`;
    params.push(filters.accountId);
  }
  if (filters?.actionType && filters.actionType !== 'all') {
    sql += ` AND h.action_type = ?`;
    params.push(filters.actionType);
  }
  if (filters?.category && filters.category !== 'all') {
    sql += ` AND h.category = ?`;
    params.push(filters.category);
  }
  if (filters?.startDate) {
    sql += ` AND h.created_at >= ?`;
    params.push(new Date(`${filters.startDate}T00:00:00`).toISOString());
  }
  if (filters?.endDate) {
    sql += ` AND h.created_at <= ?`;
    params.push(new Date(`${filters.endDate}T23:59:59`).toISOString());
  }
  sql += ` ORDER BY h.created_at DESC LIMIT 500`;
  const rows = queryAll<ActivityHistoryEntry>(sql, params);
  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        r.summary.toLowerCase().includes(q) ||
        r.details.toLowerCase().includes(q) ||
        r.item_name.toLowerCase().includes(q) ||
        r.account_name.toLowerCase().includes(q)
    );
  }
  return rows;
}

/* -------------------------------------------------------------------------- */
/* Backup, Restore, CSV Export & Import                                       */
/* -------------------------------------------------------------------------- */

const TABLE_NAMES_ORDERED = [
  'settings',
  'categories',
  'accounts',
  'quest_templates',
  'daily_quest_progress',
  'weekly_quest_progress',
  'farming_activities',
  'items',
  'item_price_history',
  'item_drop_records',
  'inventory',
  'item_sales',
  'coin_transactions',
  'coin_price_history',
  'activity_history',
] as const;

export function exportJSONBackup(): string {
  const payload: Record<string, unknown> = {
    app: 'Game Tracker',
    version: 1,
    exportedAt: new Date().toISOString(),
    tables: {} as Record<string, Record<string, unknown>[]>,
  };
  const tablesObj = payload.tables as Record<string, Record<string, unknown>[]>;
  for (const tbl of TABLE_NAMES_ORDERED) {
    tablesObj[tbl] = queryAll<Record<string, unknown>>(`SELECT * FROM ${tbl}`);
  }
  return JSON.stringify(payload, null, 2);
}

export async function importJSONBackup(jsonString: string): Promise<void> {
  const parsed = JSON.parse(jsonString);
  if (!parsed || !parsed.tables || !Array.isArray(parsed.tables.accounts)) {
    throw new Error('Format file backup JSON tidak valid.');
  }

  await runInTransaction((db) => {
    db.run('PRAGMA foreign_keys = OFF;');
    for (const tbl of [...TABLE_NAMES_ORDERED].reverse()) {
      db.run(`DELETE FROM ${tbl}`);
    }
    for (const tbl of TABLE_NAMES_ORDERED) {
      const rows = parsed.tables[tbl];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      for (const row of rows) {
        const cols = Object.keys(row);
        const placeholders = cols.map(() => '?').join(',');
        db.run(
          `INSERT INTO ${tbl} (${cols.join(',')}) VALUES (${placeholders})`,
          cols.map((c) => row[c] ?? null)
        );
      }
    }
    db.run('PRAGMA foreign_keys = ON;');
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, NULL, 'backup', 'Backup', '', 'Data dipulihkan dari backup JSON', '', ?)`,
      [generateId('hist'), new Date().toISOString()]
    );
  });
}

export function exportDatasetCSV(
  dataset: 'accounts' | 'inventory' | 'sales' | 'drops' | 'coins' | 'history'
): string {
  if (dataset === 'accounts') {
    const rows = getAccountSummaries();
    return rowsToCSV(
      [
        'ID',
        'Nama Akun',
        'ID Akun',
        'Server',
        'Label',
        'Status',
        'Saldo Koin',
        'Total Koin Diperoleh',
        'Estimasi Inventory (Koin)',
        'Daily Selesai',
        'Weekly Selesai',
        'Catatan',
      ],
      rows.map((a) => [
        a.id,
        a.name,
        a.account_code,
        a.server,
        a.label,
        a.is_active === 1 ? 'Aktif' : 'Nonaktif',
        a.coin_balance,
        a.total_coin_earned,
        a.inventory_value_coins,
        `${a.daily_completed}/${a.daily_total}`,
        `${a.weekly_completed}/${a.weekly_total}`,
        a.notes,
      ])
    );
  }
  if (dataset === 'inventory') {
    const rows = getIndividualInventory();
    return rowsToCSV(
      [
        'Akun',
        'Item',
        'Kategori',
        'Sumber',
        'Diperoleh',
        'Terjual',
        'Digunakan',
        'Sisa Stok',
        'Harga Satuan',
        'Estimasi Nilai (Koin)',
      ],
      rows.map((r) => [
        r.account_name,
        r.item_name,
        r.item_category,
        r.source_category,
        r.total_obtained,
        r.total_sold,
        r.total_used,
        r.remaining_stock,
        r.current_price,
        r.estimated_value,
      ])
    );
  }
  if (dataset === 'sales') {
    const rows = getItemSales();
    return rowsToCSV(
      [
        'ID',
        'Tanggal',
        'Akun',
        'Item',
        'Kategori',
        'Sumber',
        'Jumlah',
        'Harga Satuan',
        'Total Harga',
        'Koin Diterima',
        'Pembeli',
        'Status',
        'Catatan',
      ],
      rows.map((s) => [
        s.id,
        s.sold_at,
        s.account_name,
        s.item_name,
        s.item_category,
        s.source_category,
        s.quantity,
        s.unit_price,
        s.total_price,
        s.coins_received,
        s.buyer_name,
        s.status,
        s.notes,
      ])
    );
  }
  if (dataset === 'drops') {
    const rows = getItemDrops();
    return rowsToCSV(
      [
        'ID',
        'Tanggal',
        'Akun',
        'Item',
        'Kategori',
        'Sumber',
        'Kategori Sumber',
        'Jumlah',
        'Harga Satuan',
        'Catatan',
      ],
      rows.map((d) => [
        d.id,
        d.obtained_at,
        d.account_name,
        d.item_name,
        d.item_category,
        d.source,
        d.source_category,
        d.quantity,
        d.unit_price,
        d.notes,
      ])
    );
  }
  if (dataset === 'coins') {
    const rows = getCoinTransactions();
    return rowsToCSV(
      [
        'ID',
        'Tanggal',
        'Akun',
        'Jenis',
        'Arah',
        'Sumber',
        'Jumlah Koin',
        'Kurs/1000 (IDR)',
        'Uang Aktual (IDR)',
        'Pihak Terkait',
        'Catatan',
      ],
      rows.map((c) => [
        c.id,
        c.tx_at,
        c.account_name,
        c.tx_type,
        c.direction,
        c.source_category,
        c.amount_coins,
        c.idr_rate_per_1000,
        c.actual_idr_received,
        c.counterparty,
        c.notes,
      ])
    );
  }
  const hist = getActivityHistory();
  return rowsToCSV(
    ['ID', 'Waktu', 'Akun', 'Tipe', 'Kategori', 'Item', 'Ringkasan', 'Detail'],
    hist.map((h) => [
      h.id,
      h.created_at,
      h.account_name,
      h.action_type,
      h.category,
      h.item_name,
      h.summary,
      h.details,
    ])
  );
}

export async function importAccountsFromCSV(csvText: string): Promise<number> {
  const rows = parseCSV(csvText).filter((r) => r.some((c) => c.trim() !== ''));
  if (rows.length < 2) {
    throw new Error('CSV akun harus berisi header dan minimal 1 baris data.');
  }
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const nameIdx = headers.findIndex((h) => h.includes('nama'));
  const codeIdx = headers.findIndex((h) => h.includes('id akun') || h === 'uid' || h === 'code');
  const serverIdx = headers.findIndex((h) => h.includes('server'));
  const labelIdx = headers.findIndex((h) => h.includes('label'));
  const noteIdx = headers.findIndex((h) => h.includes('catatan') || h.includes('note'));

  if (nameIdx === -1) {
    throw new Error('Kolom "Nama Akun" tidak ditemukan pada header CSV.');
  }

  let count = 0;
  const palette = [
    '#38BDF8',
    '#818CF8',
    '#34D399',
    '#FBBF24',
    '#F472B6',
    '#A78BFA',
  ];
  const nowIso = new Date().toISOString();

  await runInTransaction((db) => {
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const name = (r[nameIdx] || '').trim();
      if (!name) continue;
      const code =
        codeIdx >= 0 && r[codeIdx]?.trim()
          ? r[codeIdx].trim()
          : `UID-${Math.floor(10000 + Math.random() * 90000)}`;
      const server = serverIdx >= 0 ? (r[serverIdx] || '').trim() : '';
      const label = labelIdx >= 0 ? (r[labelIdx] || '').trim() : '';
      const notes = noteIdx >= 0 ? (r[noteIdx] || '').trim() : '';
      const color = palette[count % palette.length];
      db.run(
        `INSERT INTO accounts (id, name, account_code, server, notes, color, label, is_active, coin_balance, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?)`,
        [generateId('acc'), name, code, server, notes, color, label, nowIso]
      );
      count++;
    }
    if (count > 0) {
      db.run(
        `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, NULL, 'backup', 'Import CSV', '', ?, '', ?)`,
        [generateId('hist'), `Import ${count} akun dari CSV`, nowIso]
      );
    }
  });
  return count;
}

export async function markAutoBackupDone(): Promise<void> {
  const nowIso = new Date().toISOString();
  await runInTransaction((db) => {
    db.run(
      `INSERT INTO settings (key, value) VALUES ('last_auto_backup_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [nowIso]
    );
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, NULL, 'backup', 'Backup', '', 'Backup data dilakukan', '', ?)`,
      [generateId('hist'), nowIso]
    );
  });
}

export function touchDbSync(): void {
  getDbSync();
  void persistDatabase();
}
