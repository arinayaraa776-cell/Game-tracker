import initSqlJs, {Database, SqlJsStatic, SqlValue} from 'sql.js';
import {
  getDailyCycleKey,
  getWeeklyCycleKey,
  toLocalDateString,
} from '../utils/format';

const IDB_NAME = 'GameTrackerSQLiteStore';
const IDB_STORE = 'databases';
const IDB_KEY = 'main_sqlite_binary';

let SQL: SqlJsStatic | null = null;
let dbInstance: Database | null = null;
let initPromise: Promise<Database> | null = null;

function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadBinaryFromIDB(): Promise<Uint8Array | null> {
  try {
    const idb = await openIDB();
    return await new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        const res = req.result;
        resolve(res instanceof Uint8Array ? res : null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function saveBinaryToIDB(bytes: Uint8Array): Promise<void> {
  try {
    const idb = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.put(bytes, IDB_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error('Failed to persist SQLite database to IndexedDB:', err);
  }
}

export async function persistDatabase(): Promise<void> {
  if (!dbInstance) return;
  const binary = dbInstance.export();
  await saveBinaryToIDB(binary);
}

const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  account_code TEXT NOT NULL,
  server TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  color TEXT NOT NULL DEFAULT '#38BDF8',
  label TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  coin_balance REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quest_templates (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  quest_type TEXT NOT NULL CHECK(quest_type IN ('daily', 'weekly')),
  max_attempts INTEGER NOT NULL DEFAULT 1,
  description TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_quest_progress (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  quest_id TEXT NOT NULL REFERENCES quest_templates(id) ON DELETE CASCADE,
  cycle_key TEXT NOT NULL,
  attempts_used INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Not Started' CHECK(status IN ('Not Started', 'In Progress', 'Completed')),
  updated_at TEXT NOT NULL,
  UNIQUE(account_id, quest_id, cycle_key)
);

CREATE TABLE IF NOT EXISTS weekly_quest_progress (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  quest_id TEXT NOT NULL REFERENCES quest_templates(id) ON DELETE CASCADE,
  cycle_key TEXT NOT NULL,
  attempts_used INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Not Started' CHECK(status IN ('Not Started', 'In Progress', 'Completed')),
  updated_at TEXT NOT NULL,
  UNIQUE(account_id, quest_id, cycle_key)
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('activity', 'item')),
  parent_group TEXT DEFAULT '',
  is_system INTEGER NOT NULL DEFAULT 0,
  UNIQUE(name, kind)
);

CREATE TABLE IF NOT EXISTS farming_activities (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  sub_category TEXT DEFAULT '',
  target_name TEXT NOT NULL,
  location TEXT DEFAULT '',
  runs_count INTEGER NOT NULL DEFAULT 1,
  duration_minutes INTEGER NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  activity_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  current_price REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  UNIQUE(name, category)
);

CREATE TABLE IF NOT EXISTS item_price_history (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  price REAL NOT NULL,
  changed_at TEXT NOT NULL,
  note TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS item_drop_records (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  farming_activity_id TEXT REFERENCES farming_activities(id) ON DELETE SET NULL,
  source TEXT NOT NULL,
  source_category TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  unit_price REAL NOT NULL,
  notes TEXT DEFAULT '',
  obtained_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  source_category TEXT NOT NULL,
  total_obtained INTEGER NOT NULL DEFAULT 0,
  total_sold INTEGER NOT NULL DEFAULT 0,
  total_used INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  UNIQUE(account_id, item_id, source_category)
);

CREATE TABLE IF NOT EXISTS item_sales (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  source_category TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  unit_price REAL NOT NULL,
  total_price REAL NOT NULL,
  coins_received REAL NOT NULL,
  buyer_name TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'Completed', 'Cancelled')),
  notes TEXT DEFAULT '',
  sold_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS coin_transactions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  tx_type TEXT NOT NULL CHECK(tx_type IN ('sale_income', 'sale_reversal', 'coin_in', 'coin_out', 'coin_sold')),
  source_category TEXT DEFAULT 'Other',
  related_sale_id TEXT REFERENCES item_sales(id) ON DELETE SET NULL,
  amount_coins REAL NOT NULL,
  direction TEXT NOT NULL CHECK(direction IN ('in', 'out')),
  idr_rate_per_1000 REAL NOT NULL,
  actual_idr_received REAL NOT NULL DEFAULT 0,
  counterparty TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  tx_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS coin_price_history (
  id TEXT PRIMARY KEY,
  price_per_1000_idr REAL NOT NULL,
  effective_at TEXT NOT NULL,
  note TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS activity_history (
  id TEXT PRIMARY KEY,
  account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  action_type TEXT NOT NULL,
  category TEXT DEFAULT '',
  item_name TEXT DEFAULT '',
  summary TEXT NOT NULL,
  details TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_daily_prog_cycle ON daily_quest_progress(cycle_key, account_id);
CREATE INDEX IF NOT EXISTS idx_weekly_prog_cycle ON weekly_quest_progress(cycle_key, account_id);
CREATE INDEX IF NOT EXISTS idx_farming_account ON farming_activities(account_id, activity_at);
CREATE INDEX IF NOT EXISTS idx_drops_account ON item_drop_records(account_id, obtained_at);
CREATE INDEX IF NOT EXISTS idx_inventory_account ON inventory(account_id, item_id);
CREATE INDEX IF NOT EXISTS idx_sales_account ON item_sales(account_id, status, sold_at);
CREATE INDEX IF NOT EXISTS idx_cointx_account ON coin_transactions(account_id, tx_at);
CREATE INDEX IF NOT EXISTS idx_history_created ON activity_history(created_at);
`;

function seedDefaultSettingsAndCategories(db: Database, seededFlag: boolean): void {
  const nowIso = new Date().toISOString();
  const dailyCycle = getDailyCycleKey('05:00');
  const weeklyCycle = getWeeklyCycleKey(1, '05:00');

  const defaults: [string, string][] = [
    ['daily_reset_time', '05:00'],
    ['weekly_reset_day', '1'],
    ['weekly_reset_time', '05:00'],
    ['coin_price_per_1000', '42000'],
    ['auto_backup_interval_days', '7'],
    ['last_auto_backup_at', ''],
    ['last_daily_cycle_seen', dailyCycle],
    ['last_weekly_cycle_seen', weeklyCycle],
    ['db_seeded', seededFlag ? '1' : '0'],
  ];

  for (const [k, v] of defaults) {
    db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`, [k, v]);
  }

  const defaultCategories: [string, string, 'activity' | 'item', string, number][] = [
    ['cat_act_dungeon', 'Dungeon Farming', 'activity', 'Dungeon Farming', 1],
    ['cat_act_monster', 'Monster Farming', 'activity', 'Monster Farming', 1],
    ['cat_act_agri', 'Agriculture', 'activity', 'Agriculture', 1],
    ['cat_act_fish', 'Fishing', 'activity', 'Fishing', 1],
    ['cat_act_other', 'Other', 'activity', 'Other', 1],
    ['cat_item_equip', 'Equipment', 'item', 'Equipment', 1],
    ['cat_item_mat', 'Material', 'item', 'Material', 1],
    ['cat_item_cons', 'Consumable', 'item', 'Consumable', 1],
    ['cat_item_crop', 'Crop', 'item', 'Crop', 1],
    ['cat_item_fish', 'Fish', 'item', 'Fish', 1],
    ['cat_item_gem', 'Gem & Core', 'item', 'Gem & Core', 1],
    ['cat_item_other', 'Other', 'item', 'Other', 1],
  ];

  for (const c of defaultCategories) {
    db.run(
      `INSERT OR IGNORE INTO categories (id, name, kind, parent_group, is_system) VALUES (?, ?, ?, ?, ?)`,
      c
    );
  }

  const priceRow = db.exec(`SELECT COUNT(*) FROM coin_price_history`);
  if ((priceRow[0]?.values[0]?.[0] as number) === 0) {
    db.run(
      `INSERT INTO coin_price_history (id, price_per_1000_idr, effective_at, note) VALUES (?, ?, ?, ?)`,
      ['cph_init', 42000, nowIso, 'Kurs dasar awal']
    );
  }
}

function seedStarterData(db: Database): void {
  seedDefaultSettingsAndCategories(db, true);

  const now = new Date();
  const todayStr = toLocalDateString(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const twoDaysAgo = new Date(now);
  twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
  const fiveDaysAgo = new Date(now);
  fiveDaysAgo.setDate(fiveDaysAgo.getDate() - 5);

  const isoAt = (d: Date, hour: number, min = 15) => {
    const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, min, 0);
    return copy.toISOString();
  };

  const dailyCycle = getDailyCycleKey('05:00', now);
  const weeklyCycle = getWeeklyCycleKey(1, '05:00', now);

  // Older coin rate before update to 42000
  db.run(`DELETE FROM coin_price_history`);
  db.run(
    `INSERT INTO coin_price_history (id, price_per_1000_idr, effective_at, note) VALUES (?, ?, ?, ?)`,
    ['cph_1', 40000, isoAt(fiveDaysAgo, 8, 0), 'Kurs awal minggu']
  );
  db.run(
    `INSERT INTO coin_price_history (id, price_per_1000_idr, effective_at, note) VALUES (?, ?, ?, ?)`,
    ['cph_2', 42000, isoAt(yesterday, 9, 0), 'Kenaikan harga pasar']
  );

  // 8 Accounts (ready for scaling to 30+)
  const accounts = [
    ['acc_01', 'KuroBlade', 'UID-88101', 'Asia-01', 'Main DPS & Time Corridor runner', '#38BDF8', 'Main', 1, 2450, isoAt(fiveDaysAgo, 9)],
    ['acc_02', 'AetherMage', 'UID-88102', 'Asia-01', 'Time Echo & Essence farmer', '#818CF8', 'Farmer', 1, 1820, isoAt(fiveDaysAgo, 9)],
    ['acc_03', 'Valkyrie03', 'UID-88103', 'Asia-01', 'Final Mirage & Boss clear', '#34D399', 'Boss', 1, 3100, isoAt(fiveDaysAgo, 10)],
    ['acc_04', 'BotanistMia', 'UID-88104', 'Asia-02', 'Fokus Agriculture & Crafting', '#FBBF24', 'Agri', 1, 960, isoAt(fiveDaysAgo, 10)],
    ['acc_05', 'AnglerZed', 'UID-88105', 'Asia-02', 'Fokus Fishing & Golden Carp', '#2DD4BF', 'Fish', 1, 1340, isoAt(fiveDaysAgo, 11)],
    ['acc_06', 'ShadowAlt06', 'UID-88106', 'Asia-01', 'Alt daily & monster farm', '#F472B6', 'Alt', 1, 780, isoAt(fiveDaysAgo, 11)],
    ['acc_07', 'NovaAlt07', 'UID-88107', 'Asia-02', 'Alt dungeon support', '#A78BFA', 'Alt', 1, 640, isoAt(fiveDaysAgo, 12)],
    ['acc_08', 'Dormant08', 'UID-88108', 'Asia-02', 'Sementara istirahat', '#FB7185', 'Hold', 0, 150, isoAt(fiveDaysAgo, 12)],
  ];
  for (const a of accounts) {
    db.run(
      `INSERT INTO accounts (id, name, account_code, server, notes, color, label, is_active, coin_balance, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      a
    );
  }

  // Quest Templates
  const quests = [
    ['qt_d1', 'Time Corridor Clear', 'daily', 3, 'Selesaikan 3 run Time Corridor', 1, isoAt(fiveDaysAgo, 8)],
    ['qt_d2', 'Daily Bounty Hunt', 'daily', 5, 'Eliminasi 5 target monster bounty', 1, isoAt(fiveDaysAgo, 8)],
    ['qt_d3', 'Guild Contribution', 'daily', 2, 'Setor material harian guild', 1, isoAt(fiveDaysAgo, 8)],
    ['qt_w1', 'Final Mirage Raid', 'weekly', 3, 'Clear raid mingguan Final Mirage', 1, isoAt(fiveDaysAgo, 8)],
    ['qt_w2', 'Time Echo Abyss', 'weekly', 4, 'Clear 4x Time Echo tier tinggi', 1, isoAt(fiveDaysAgo, 8)],
    ['qt_w3', 'World Boss Chest', 'weekly', 2, 'Ambil 2x reward World Boss mingguan', 1, isoAt(fiveDaysAgo, 8)],
  ];
  for (const q of quests) {
    db.run(
      `INSERT INTO quest_templates (id, title, quest_type, max_attempts, description, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      q
    );
  }

  // Daily Quest Progress (current cycle)
  const dailyProg: [string, string, string, string, number, string][] = [
    ['dqp_1', 'acc_01', 'qt_d1', dailyCycle, 3, 'Completed'],
    ['dqp_2', 'acc_01', 'qt_d2', dailyCycle, 5, 'Completed'],
    ['dqp_3', 'acc_01', 'qt_d3', dailyCycle, 2, 'Completed'],
    ['dqp_4', 'acc_02', 'qt_d1', dailyCycle, 3, 'Completed'],
    ['dqp_5', 'acc_02', 'qt_d2', dailyCycle, 5, 'Completed'],
    ['dqp_6', 'acc_02', 'qt_d3', dailyCycle, 2, 'Completed'],
    ['dqp_7', 'acc_03', 'qt_d1', dailyCycle, 2, 'In Progress'],
    ['dqp_8', 'acc_03', 'qt_d2', dailyCycle, 5, 'Completed'],
    ['dqp_9', 'acc_03', 'qt_d3', dailyCycle, 1, 'In Progress'],
    ['dqp_10', 'acc_04', 'qt_d1', dailyCycle, 1, 'In Progress'],
    ['dqp_11', 'acc_05', 'qt_d2', dailyCycle, 3, 'In Progress'],
    ['dqp_12', 'acc_06', 'qt_d1', dailyCycle, 3, 'Completed'],
  ];
  for (const p of dailyProg) {
    db.run(
      `INSERT INTO daily_quest_progress (id, account_id, quest_id, cycle_key, attempts_used, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [...p, isoAt(now, 10)]
    );
  }

  // Weekly Quest Progress (current cycle)
  const weeklyProg: [string, string, string, string, number, string][] = [
    ['wqp_1', 'acc_01', 'qt_w1', weeklyCycle, 3, 'Completed'],
    ['wqp_2', 'acc_01', 'qt_w2', weeklyCycle, 4, 'Completed'],
    ['wqp_3', 'acc_01', 'qt_w3', weeklyCycle, 1, 'In Progress'],
    ['wqp_4', 'acc_02', 'qt_w1', weeklyCycle, 2, 'In Progress'],
    ['wqp_5', 'acc_02', 'qt_w2', weeklyCycle, 4, 'Completed'],
    ['wqp_6', 'acc_03', 'qt_w1', weeklyCycle, 3, 'Completed'],
    ['wqp_7', 'acc_03', 'qt_w3', weeklyCycle, 2, 'Completed'],
    ['wqp_8', 'acc_06', 'qt_w2', weeklyCycle, 2, 'In Progress'],
  ];
  for (const p of weeklyProg) {
    db.run(
      `INSERT INTO weekly_quest_progress (id, account_id, quest_id, cycle_key, attempts_used, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [...p, isoAt(now, 11)]
    );
  }

  // Items
  const items: [string, string, string, number][] = [
    ['itm_01', 'Chrono Shard', 'Material', 120],
    ['itm_02', 'Echo Core', 'Gem & Core', 240],
    ['itm_03', 'Mirage Relic', 'Equipment', 650],
    ['itm_04', 'Obsidian Fang', 'Material', 45],
    ['itm_05', 'Moonwheat', 'Crop', 18],
    ['itm_06', 'Golden Carp', 'Fish', 85],
    ['itm_07', 'Abyssal Crystal', 'Gem & Core', 190],
  ];
  for (const it of items) {
    db.run(
      `INSERT INTO items (id, name, category, current_price, updated_at) VALUES (?, ?, ?, ?, ?)`,
      [...it, isoAt(yesterday, 14)]
    );
    db.run(
      `INSERT INTO item_price_history (id, item_id, price, changed_at, note) VALUES (?, ?, ?, ?, ?)`,
      [`iph_${it[0]}`, it[0], it[3], isoAt(yesterday, 14), 'Harga pasar awal']
    );
  }

  // Farming Activities
  const activities = [
    ['fa_01', 'acc_01', 'Dungeon Farming', 'Time Corridor', 'Time Corridor Floor 12', 'Sector A', 3, 45, 'Drop bagus hari ini', isoAt(now, 9, 10)],
    ['fa_02', 'acc_02', 'Dungeon Farming', 'Time Echo', 'Time Echo Abyssal', 'Echo Gate', 4, 60, 'Party cepat', isoAt(yesterday, 15, 30)],
    ['fa_03', 'acc_03', 'Dungeon Farming', 'Final Mirage', 'Final Mirage Sanctum', 'Mirage Core', 3, 55, 'Relic drop', isoAt(yesterday, 20, 0)],
    ['fa_04', 'acc_06', 'Monster Farming', 'Monster Farming', 'Shadow Wolf Pack', 'Ashland Valley', 1, 90, 'Auto farm 90 menit', isoAt(twoDaysAgo, 14, 0)],
    ['fa_05', 'acc_04', 'Agriculture', 'Agriculture', 'Moonwheat', 'Plot 1-8', 1, 30, 'Panen pagi', isoAt(now, 7, 30)],
    ['fa_06', 'acc_05', 'Fishing', 'Fishing', 'Golden Carp', 'Silver Pier', 1, 60, 'Umpan tier 2', isoAt(yesterday, 17, 45)],
  ];
  for (const fa of activities) {
    db.run(
      `INSERT INTO farming_activities (id, account_id, category, sub_category, target_name, location, runs_count, duration_minutes, notes, activity_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...fa, fa[9]]
    );
  }

  // Item Drop Records (matching inventory totals!)
  const drops: [string, string, string, string | null, string, string, number, number, string, string][] = [
    ['drp_01', 'acc_01', 'itm_01', 'fa_01', 'Time Corridor', 'Dungeon Farming', 18, 120, 'Run 1-3', isoAt(now, 9, 10)],
    ['drp_02', 'acc_01', 'itm_07', 'fa_01', 'Time Corridor', 'Dungeon Farming', 4, 190, 'Bonus boss chest', isoAt(now, 9, 10)],
    ['drp_03', 'acc_02', 'itm_02', 'fa_02', 'Time Echo', 'Dungeon Farming', 10, 240, 'Time Echo clear', isoAt(yesterday, 15, 30)],
    ['drp_04', 'acc_03', 'itm_03', 'fa_03', 'Final Mirage', 'Dungeon Farming', 5, 650, 'Final Mirage clear', isoAt(yesterday, 20, 0)],
    ['drp_05', 'acc_06', 'itm_04', 'fa_04', 'Monster Farming', 'Monster Farming', 40, 45, 'Ashland grind', isoAt(twoDaysAgo, 14, 0)],
    ['drp_06', 'acc_04', 'itm_05', 'fa_05', 'Agriculture', 'Agriculture', 120, 18, 'Panen 120 unit (70 jual, 50 simpan)', isoAt(now, 7, 30)],
    ['drp_07', 'acc_05', 'itm_06', 'fa_06', 'Fishing', 'Fishing', 28, 85, 'Tangkapan 28 ekor (18 jual, 10 simpan)', isoAt(yesterday, 17, 45)],
    ['drp_08', 'acc_07', 'itm_01', null, 'Time Corridor', 'Dungeon Farming', 8, 120, 'Drop tambahan', isoAt(twoDaysAgo, 19, 0)],
  ];
  for (const d of drops) {
    db.run(
      `INSERT INTO item_drop_records (id, account_id, item_id, farming_activity_id, source, source_category, quantity, unit_price, notes, obtained_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      d
    );
  }

  // Inventory (exact sums matching drops & completed sales)
  const invRows: [string, string, string, string, number, number, number][] = [
    ['inv_01', 'acc_01', 'itm_01', 'Dungeon Farming', 18, 10, 0], // rem 8
    ['inv_02', 'acc_01', 'itm_07', 'Dungeon Farming', 4, 2, 0],   // rem 2
    ['inv_03', 'acc_02', 'itm_02', 'Dungeon Farming', 10, 6, 0],  // rem 4
    ['inv_04', 'acc_03', 'itm_03', 'Dungeon Farming', 5, 3, 0],   // rem 2
    ['inv_05', 'acc_06', 'itm_04', 'Monster Farming', 40, 20, 4], // rem 16
    ['inv_06', 'acc_04', 'itm_05', 'Agriculture', 120, 70, 0],    // rem 50
    ['inv_07', 'acc_05', 'itm_06', 'Fishing', 28, 18, 0],         // rem 10
    ['inv_08', 'acc_07', 'itm_01', 'Dungeon Farming', 8, 0, 0],   // rem 8
  ];
  for (const inv of invRows) {
    db.run(
      `INSERT INTO inventory (id, account_id, item_id, source_category, total_obtained, total_sold, total_used, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [...inv, isoAt(now, 10)]
    );
  }

  // Item Sales (Completed & Pending)
  const sales: [string, string, string, string, number, number, number, number, string, string, string, string][] = [
    ['sal_01', 'acc_01', 'itm_01', 'Dungeon Farming', 10, 120, 1200, 1200, 'GuildMaster99', 'Completed', 'Jual Chrono Shard', isoAt(now, 10, 0)],
    ['sal_02', 'acc_01', 'itm_07', 'Dungeon Farming', 2, 190, 380, 380, 'KiraTrade', 'Completed', 'Jual Abyssal Crystal', isoAt(now, 10, 30)],
    ['sal_03', 'acc_02', 'itm_02', 'Dungeon Farming', 6, 240, 1440, 1440, 'RyuMarket', 'Completed', 'Echo Core batch', isoAt(yesterday, 18, 0)],
    ['sal_04', 'acc_03', 'itm_03', 'Dungeon Farming', 3, 650, 1950, 1950, 'VexBuyer', 'Completed', 'Mirage Relic x3', isoAt(yesterday, 21, 15)],
    ['sal_05', 'acc_06', 'itm_04', 'Monster Farming', 20, 45, 900, 900, 'CraftHub', 'Completed', 'Obsidian Fang', isoAt(twoDaysAgo, 16, 0)],
    ['sal_06', 'acc_04', 'itm_05', 'Agriculture', 70, 18, 1260, 1260, 'ChefAlvin', 'Completed', 'Penjualan langsung hasil panen', isoAt(now, 7, 30)],
    ['sal_07', 'acc_05', 'itm_06', 'Fishing', 18, 85, 1530, 1530, 'HarborShop', 'Completed', 'Penjualan langsung hasil pancing', isoAt(yesterday, 17, 45)],
    ['sal_08', 'acc_03', 'itm_03', 'Dungeon Farming', 1, 650, 650, 0, 'PendingBuyer', 'Pending', 'Menunggu trade malam ini', isoAt(now, 11, 0)],
  ];
  for (const s of sales) {
    db.run(
      `INSERT INTO item_sales (id, account_id, item_id, source_category, quantity, unit_price, total_price, coins_received, buyer_name, status, notes, sold_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...s, s[11]]
    );
  }

  // Coin Transactions (snapshot rate matches historical rate at tx_at!)
  // Account balances check:
  // acc_01: +1200 +380 +870 (initial coin_in) = 2450
  // acc_02: +1440 +380 = 1820
  // acc_03: +1950 +1150 = 3100
  // acc_04: +1260 - 300 (coin_sold) = 960
  // acc_05: +1530 - 190 (coin_out upgrade) = 1340
  // acc_06: +900 - 120 = 780
  // acc_07: +640 = 640
  // acc_08: +150 = 150
  const coinTxs: [string, string, string, string, string | null, number, 'in' | 'out', number, number, string, string, string][] = [
    ['ctx_01', 'acc_01', 'coin_in', 'Other', null, 870, 'in', 40000, 0, 'System Carryover', 'Saldo awal akun', isoAt(fiveDaysAgo, 9, 5)],
    ['ctx_02', 'acc_02', 'coin_in', 'Other', null, 380, 'in', 40000, 0, 'System Carryover', 'Saldo awal akun', isoAt(fiveDaysAgo, 9, 10)],
    ['ctx_03', 'acc_03', 'coin_in', 'Other', null, 1150, 'in', 40000, 0, 'System Carryover', 'Saldo awal akun', isoAt(fiveDaysAgo, 10, 5)],
    ['ctx_04', 'acc_07', 'coin_in', 'Other', null, 640, 'in', 40000, 0, 'System Carryover', 'Saldo awal akun', isoAt(fiveDaysAgo, 12, 0)],
    ['ctx_05', 'acc_08', 'coin_in', 'Other', null, 150, 'in', 40000, 0, 'System Carryover', 'Saldo awal akun', isoAt(fiveDaysAgo, 12, 5)],
    ['ctx_06', 'acc_06', 'sale_income', 'Monster Farming', 'sal_05', 900, 'in', 40000, 0, 'CraftHub', 'Penjualan Obsidian Fang x20', isoAt(twoDaysAgo, 16, 0)],
    ['ctx_07', 'acc_06', 'coin_out', 'Other', null, 120, 'out', 40000, 0, 'Repair & Potion', 'Biaya repair & pot', isoAt(twoDaysAgo, 18, 0)],
    ['ctx_08', 'acc_05', 'sale_income', 'Fishing', 'sal_07', 1530, 'in', 42000, 0, 'HarborShop', 'Penjualan Golden Carp x18', isoAt(yesterday, 17, 45)],
    ['ctx_09', 'acc_05', 'coin_out', 'Other', null, 190, 'out', 42000, 0, 'Fishing Rod Repair', 'Upgrade pancing', isoAt(yesterday, 18, 10)],
    ['ctx_10', 'acc_02', 'sale_income', 'Dungeon Farming', 'sal_03', 1440, 'in', 42000, 0, 'RyuMarket', 'Penjualan Echo Core x6', isoAt(yesterday, 18, 0)],
    ['ctx_11', 'acc_03', 'sale_income', 'Dungeon Farming', 'sal_04', 1950, 'in', 42000, 0, 'VexBuyer', 'Penjualan Mirage Relic x3', isoAt(yesterday, 21, 15)],
    ['ctx_12', 'acc_04', 'sale_income', 'Agriculture', 'sal_06', 1260, 'in', 42000, 0, 'ChefAlvin', 'Penjualan Moonwheat x70', isoAt(now, 7, 30)],
    ['ctx_13', 'acc_04', 'coin_sold', 'Other', null, 300, 'out', 42000, 12600, 'BuyerDito', 'Jual 300 koin @ Rp42.000/1k', isoAt(now, 8, 45)],
    ['ctx_14', 'acc_01', 'sale_income', 'Dungeon Farming', 'sal_01', 1200, 'in', 42000, 0, 'GuildMaster99', 'Penjualan Chrono Shard x10', isoAt(now, 10, 0)],
    ['ctx_15', 'acc_01', 'sale_income', 'Dungeon Farming', 'sal_02', 380, 'in', 42000, 0, 'KiraTrade', 'Penjualan Abyssal Crystal x2', isoAt(now, 10, 30)],
  ];
  for (const tx of coinTxs) {
    db.run(
      `INSERT INTO coin_transactions (id, account_id, tx_type, source_category, related_sale_id, amount_coins, direction, idr_rate_per_1000, actual_idr_received, counterparty, notes, tx_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      tx
    );
  }

  // Activity History Logs
  const historyLogs: [string, string | null, string, string, string, string, string, string][] = [
    ['hist_01', 'acc_01', 'farming', 'Dungeon Farming', 'Chrono Shard', 'KuroBlade menyelesaikan 3 run Time Corridor', 'Floor 12 · 45 menit', isoAt(now, 9, 10)],
    ['hist_02', 'acc_01', 'sale', 'Dungeon Farming', 'Chrono Shard', 'KuroBlade menjual 10x Chrono Shard (1.200 koin)', 'Buyer: GuildMaster99 · Completed', isoAt(now, 10, 0)],
    ['hist_03', 'acc_04', 'coin_sold', 'Other', '', 'BotanistMia menjual 300 koin -> Rp12.600', 'Rate Rp42.000/1.000 · Buyer: BuyerDito', isoAt(now, 8, 45)],
    ['hist_04', 'acc_04', 'farming', 'Agriculture', 'Moonwheat', 'BotanistMia panen 120 Moonwheat (70 dijual, 50 disimpan)', 'Pendapatan: 1.260 koin', isoAt(now, 7, 30)],
    ['hist_05', 'acc_03', 'sale', 'Dungeon Farming', 'Mirage Relic', 'Valkyrie03 menjual 3x Mirage Relic (1.950 koin)', 'Buyer: VexBuyer · Completed', isoAt(yesterday, 21, 15)],
    ['hist_06', 'acc_05', 'farming', 'Fishing', 'Golden Carp', 'AnglerZed memancing 28 Golden Carp (18 dijual, 10 disimpan)', 'Pendapatan: 1.530 koin', isoAt(yesterday, 17, 45)],
    ['hist_07', null, 'price_change', 'Other', '', 'Harga koin diperbarui: Rp40.000 -> Rp42.000 / 1.000 koin', 'Kenaikan harga pasar', isoAt(yesterday, 9, 0)],
  ];
  for (const h of historyLogs) {
    db.run(
      `INSERT INTO activity_history (id, account_id, action_type, category, item_name, summary, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      h
    );
  }
}

export async function getDb(): Promise<Database> {
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    SQL = await initSqlJs({
      locateFile: () => '/sql-wasm.wasm',
    });

    const savedBytes = await loadBinaryFromIDB();
    if (savedBytes && savedBytes.length > 0) {
      dbInstance = new SQL.Database(savedBytes);
      dbInstance.run(SCHEMA_SQL);
      seedDefaultSettingsAndCategories(dbInstance, true);
    } else {
      dbInstance = new SQL.Database();
      dbInstance.run(SCHEMA_SQL);
      seedStarterData(dbInstance);
      await persistDatabase();
    }
    return dbInstance;
  })();

  return initPromise;
}

export function getDbSync(): Database {
  if (!dbInstance) {
    throw new Error('SQLite database not initialized yet.');
  }
  return dbInstance;
}

export function queryAll<T = Record<string, SqlValue>>(
  sql: string,
  params: SqlValue[] = []
): T[] {
  const db = getDbSync();
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows: T[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as unknown as T);
  }
  stmt.free();
  return rows;
}

export function queryOne<T = Record<string, SqlValue>>(
  sql: string,
  params: SqlValue[] = []
): T | null {
  const rows = queryAll<T>(sql, params);
  return rows[0] ?? null;
}

export async function runInTransaction<T>(fn: (db: Database) => T): Promise<T> {
  const db = getDbSync();
  db.run('BEGIN TRANSACTION;');
  try {
    const result = fn(db);
    db.run('COMMIT;');
    await persistDatabase();
    return result;
  } catch (err) {
    try {
      db.run('ROLLBACK;');
    } catch {
      // ignore rollback error if transaction not active
    }
    throw err;
  }
}

export async function exportSQLiteBytes(): Promise<Uint8Array> {
  const db = await getDb();
  return db.export();
}

export async function importSQLiteBytes(bytes: Uint8Array): Promise<void> {
  if (!SQL) {
    SQL = await initSqlJs({locateFile: () => '/sql-wasm.wasm'});
  }
  const candidate = new SQL.Database(bytes);
  // Basic integrity check on core table
  candidate.exec(`SELECT name FROM sqlite_master WHERE type='table' AND name='accounts';`);
  candidate.run(SCHEMA_SQL);
  seedDefaultSettingsAndCategories(candidate, true);
  if (dbInstance) dbInstance.close();
  dbInstance = candidate;
  await persistDatabase();
}

export async function resetToFreshEmptyDatabase(): Promise<void> {
  if (!SQL) {
    SQL = await initSqlJs({locateFile: () => '/sql-wasm.wasm'});
  }
  const fresh = new SQL.Database();
  fresh.run(SCHEMA_SQL);
  seedDefaultSettingsAndCategories(fresh, false);
  if (dbInstance) dbInstance.close();
  dbInstance = fresh;
  await persistDatabase();
}

export async function resetToSampleDatabase(): Promise<void> {
  if (!SQL) {
    SQL = await initSqlJs({locateFile: () => '/sql-wasm.wasm'});
  }
  const sample = new SQL.Database();
  sample.run(SCHEMA_SQL);
  seedStarterData(sample);
  if (dbInstance) dbInstance.close();
  dbInstance = sample;
  await persistDatabase();
}
