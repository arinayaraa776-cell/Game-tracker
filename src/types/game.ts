export type QuestType = 'daily' | 'weekly';
export type QuestStatus = 'Not Started' | 'In Progress' | 'Completed';

export type FarmingMainCategory =
  | 'Dungeon Farming'
  | 'Monster Farming'
  | 'Agriculture'
  | 'Fishing'
  | string;

export type SaleStatus = 'Pending' | 'Completed' | 'Cancelled';

export type CoinTxType =
  | 'sale_income'
  | 'sale_reversal'
  | 'coin_in'
  | 'coin_out'
  | 'coin_sold';

export type HistoryActionType =
  | 'quest'
  | 'quest_reset'
  | 'farming'
  | 'drop'
  | 'sale'
  | 'coin_in'
  | 'coin_out'
  | 'coin_sold'
  | 'price_change'
  | 'inventory_adjust'
  | 'account'
  | 'backup';

export type NavTab =
  | 'dashboard'
  | 'accounts'
  | 'inventory'
  | 'income'
  | 'statistics'
  | 'quests'
  | 'farming'
  | 'history'
  | 'settings';

export interface Account {
  id: string;
  name: string;
  account_code: string;
  server: string;
  notes: string;
  color: string;
  label: string;
  is_active: number;
  coin_balance: number;
  created_at: string;
}

export interface AccountSummary extends Account {
  daily_total: number;
  daily_completed: number;
  daily_attempts_used: number;
  daily_attempts_max: number;
  weekly_total: number;
  weekly_completed: number;
  weekly_attempts_used: number;
  weekly_attempts_max: number;
  total_items_obtained: number;
  total_items_remaining: number;
  total_coin_earned: number;
  inventory_value_coins: number;
  total_farming_count: number;
}

export interface QuestTemplate {
  id: string;
  title: string;
  quest_type: QuestType;
  max_attempts: number;
  description: string;
  is_active: number;
  created_at: string;
}

export interface QuestProgressRow {
  id: string;
  account_id: string;
  quest_id: string;
  cycle_key: string;
  attempts_used: number;
  status: QuestStatus;
  updated_at: string;
}

export interface CategoryRecord {
  id: string;
  name: string;
  kind: 'activity' | 'item';
  parent_group: string;
  is_system: number;
}

export interface FarmingActivity {
  id: string;
  account_id: string;
  account_name?: string;
  account_color?: string;
  category: string;
  sub_category: string;
  target_name: string;
  location: string;
  runs_count: number;
  duration_minutes: number;
  notes: string;
  activity_at: string;
  created_at: string;
  drops?: ItemDropRecord[];
}

export interface ItemMaster {
  id: string;
  name: string;
  category: string;
  current_price: number;
  updated_at: string;
}

export interface ItemPriceHistory {
  id: string;
  item_id: string;
  item_name?: string;
  price: number;
  changed_at: string;
  note: string;
}

export interface ItemDropRecord {
  id: string;
  account_id: string;
  account_name?: string;
  account_color?: string;
  item_id: string;
  item_name: string;
  item_category: string;
  farming_activity_id: string | null;
  source: string;
  source_category: string;
  quantity: number;
  unit_price: number;
  notes: string;
  obtained_at: string;
}

export interface InventoryLot {
  id: string;
  account_id: string;
  account_name: string;
  account_color: string;
  item_id: string;
  item_name: string;
  item_category: string;
  current_price: number;
  source_category: string;
  total_obtained: number;
  total_sold: number;
  total_used: number;
  remaining_stock: number;
  estimated_value: number;
  updated_at: string;
}

export interface GlobalInventoryRow {
  item_id: string;
  item_name: string;
  item_category: string;
  current_price: number;
  total_obtained: number;
  total_sold: number;
  total_used: number;
  remaining_stock: number;
  estimated_value: number;
  account_count: number;
}

export interface ItemSale {
  id: string;
  account_id: string;
  account_name?: string;
  account_color?: string;
  item_id: string;
  item_name: string;
  item_category: string;
  source_category: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  coins_received: number;
  buyer_name: string;
  status: SaleStatus;
  notes: string;
  sold_at: string;
  created_at: string;
}

export interface CoinTransaction {
  id: string;
  account_id: string;
  account_name?: string;
  account_color?: string;
  tx_type: CoinTxType;
  source_category: string;
  related_sale_id: string | null;
  amount_coins: number;
  direction: 'in' | 'out';
  idr_rate_per_1000: number;
  actual_idr_received: number;
  counterparty: string;
  notes: string;
  tx_at: string;
}

export interface CoinPriceHistory {
  id: string;
  price_per_1000_idr: number;
  effective_at: string;
  note: string;
}

export interface ActivityHistoryEntry {
  id: string;
  account_id: string | null;
  account_name: string;
  action_type: HistoryActionType;
  category: string;
  item_name: string;
  summary: string;
  details: string;
  created_at: string;
}

export interface AppSettings {
  daily_reset_time: string;
  weekly_reset_day: number;
  weekly_reset_time: string;
  coin_price_per_1000: number;
  auto_backup_interval_days: number;
  last_auto_backup_at: string;
  last_daily_cycle_seen: string;
  last_weekly_cycle_seen: string;
}

export interface DashboardMetrics {
  totalAccounts: number;
  activeAccounts: number;
  dailyCompletedAccounts: number;
  dailyIncompleteAccounts: number;
  weeklyCompletedAccounts: number;
  totalDailyQuestsCount: number;
  completedDailyQuestsCount: number;
  incompleteDailyQuestsCount: number;
  totalWeeklyQuestsCount: number;
  completedWeeklyQuestsCount: number;
  incompleteWeeklyQuestsCount: number;
  farmingCounts: {
    dungeon: number;
    monster: number;
    agriculture: number;
    fishing: number;
    other: number;
  };
  itemSummary: {
    totalObtained: number;
    totalSold: number;
    totalUsed: number;
    totalRemaining: number;
    estimatedInventoryCoins: number;
  };
  coinSummary: {
    todayEarned: number;
    weekEarned: number;
    monthEarned: number;
    totalEarned: number;
    totalSold: number;
    currentBalance: number;
  };
  financialSummary: {
    coinPricePer1000: number;
    coinBalanceIdr: number;
    inventoryValueIdr: number;
    totalWealthIdr: number;
    actualIncomeIdrEstimate: number;
    actualIdrFromCoinSales: number;
  };
}

export interface FarmingProfitRow {
  category: string;
  activityCount: number;
  itemsObtained: number;
  itemsSold: number;
  itemsRemaining: number;
  coinsEarned: number;
  unsoldItemValueCoins: number;
}
