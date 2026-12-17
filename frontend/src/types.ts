// ── 餐廳 ──
export type Category = '正餐' | '飲料' | '甜點';

export interface OptionGroupConfig {
  /** 僅在這些 SubCategory 餐點顯示；空陣列或未設表示全餐廳通用 */
  applicableSubCategories?: string[];
  /** 條件依賴：僅當指定單選群組已選取非空選項時才顯示 */
  dependsOnGroup?: string;
  /** 進一步限定依賴群組的特定選項名稱才顯示（選填） */
  dependsOnValues?: string[];
  /** 是否必選（僅於群組顯示時生效） */
  required?: boolean;
  /** 複選上限（僅對複選群組生效） */
  maxSelect?: number;
  /** 免費折抵項數（例如配菜 5 選 3 免費） */
  freeSelectCount?: number;
  /** 顯示排序權重（數字越小越靠前） */
  sortOrder?: number;
}

export type RestaurantOrderingMode = 'standard' | 'custom_only';

export interface Restaurant {
  id: string;
  name: string;
  category: Category;
  telephone?: string;
  isActive?: boolean;
  sweetnessOptions?: string[] | null;
  iceOptions?: string[] | null;
  optionGroupConfigs?: Record<string, OptionGroupConfig> | null;
  menuUrl?: string;
  menuNote?: string;
  orderingMode?: RestaurantOrderingMode;
  createdAt?: string;
}

export interface RestaurantTelephone {
  name: string;
  telephone: string;
}

// ── 菜單 ──
export interface Portion {
  name: string;
  price: number;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  name: string;
  price: number;
  category: string;
  image: string;
  subCategory: string;
  flavors: string;
  portions: Portion[];
  // Limited item fields
  limitedType?: string;
  startDate?: string;
  endDate?: string;
  // Virtual fields for custom items
  isCustom?: boolean;
  customName?: string;
  customPrice?: number;
  createdAt?: string;
}

export interface Extra {
  id: string;
  restaurantId: string;
  name: string;
  price: number;
  type: 'single' | 'extra';
  group: string;
}

export interface MenuPayload {
  restaurants: Restaurant[];
  items: MenuItem[];
  extras: Extra[];
  specialPrices?: SpecialPrice[];
  newItemDisplayDays?: number;
  balanceEnabled?: boolean;
}

// ── 訂單 ──
export interface OrderRecord {
  id: string;
  rowNumber: number | string;
  employee: string;
  restaurantId: string;
  item: string;
  category: string;
  subCategory: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  sweetness: string;
  ice: string;
  note: string;
  paidAmount: number | '';
  changeAmount: number | '';
  isChangeGiven: boolean;
  isPaidByBalance?: boolean;
  createdAt: string;
}

export interface Confirmation {
  confirmedBy: string;
  confirmedAt: string;
}

export interface CuratedItemRule {
  /** undefined 表示沿用原品項全部份量 */
  allowedPortions?: string[];
  /** undefined 表示沿用原品項全部口味 */
  allowedFlavors?: string[];
}

export interface CuratedCustomOption {
  name: string;
  price?: number;
}

export interface CuratedCustomOptionGroup {
  id: string;
  name: string;
  type: 'single' | 'multi';
  required?: boolean;
  options: CuratedCustomOption[];
}

export interface CuratedMenuConfig {
  enabled: boolean;
  title?: string;
  announcement?: string;
  /** 開放點餐開始時間（UTC ISO-8601 字串；未設定表示立即開放） */
  orderStartAt?: string;
  /** 開放點餐截止時間（UTC ISO-8601 字串；未設定表示不限截止時間） */
  orderEndAt?: string;
  /** 開放的 MenuItem.id 清單（啟用時至少 1 項） */
  allowedItemIds: string[];
  /** 個別品項的份量／口味限縮規則（key = MenuItem.id） */
  itemRules?: Record<string, CuratedItemRule>;
  /** undefined = 全部開放；string[] = 僅開放指定 Extra.id（[] 代表全部關閉） */
  allowedExtraIds?: string[];
  /** undefined = 全部開放；string[] = 僅開放指定甜度 */
  allowedSweetness?: string[];
  /** undefined = 全部開放；string[] = 僅開放指定冰塊 */
  allowedIce?: string[];
  /** 是否允許自行輸入餐點（預設 false） */
  allowCustomItem: boolean;
  /** 是否允許填寫自由備註（預設 true） */
  allowNote: boolean;
  /** 臨時新增的特製選項／備註快選群組 */
  customOptionGroups?: CuratedCustomOptionGroup[];
  updatedBy?: string;
  updatedAt?: string;
  presetName?: string;
}

export interface LockRecord {
  restaurantId: string;
  lockedBy: string;
  lockedAt: string;
  curatedMenu?: CuratedMenuConfig | null;
}

export interface ScheduledCuratedMenu {
  date: string;
  category: string;
  restaurantId: string;
  lockedBy: string;
  lockedAt: string;
  curatedMenu: CuratedMenuConfig;
}

export interface CuratedMenuPreset {
  id: string;
  restaurantId: string;
  name: string;
  config: Omit<CuratedMenuConfig, 'updatedBy' | 'updatedAt' | 'presetName'>;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

// ── 初始資料 ──
export interface InitialData {
  date: string;
  telephones: Record<string, RestaurantTelephone>;
  employees: string[];
  summary: OrderRecord[];
  menuPayload: MenuPayload;
  confirmations: Record<string, Confirmation>;
  locks?: Record<string, LockRecord>;
}

// ── 送出訂單 ──
export interface OrderPayloadItem {
  itemId: string;
  itemName: string;
  quantity: number;
  originalPrice: number;
  unitPrice: number;
  portionName: string;
  totalPrice: number;
  sweetness: string;
  ice: string;
  note: string;
  isCustom?: boolean;
  customName?: string;
  customPrice?: number;
}

export interface OrderPayload {
  date: string;
  employeeName: string;
  restaurantId: string;
  useBalance: boolean;
  items: OrderPayloadItem[];
}

// ── 對帳 ──
export interface PaymentData {
  employee: string;
  paidAmount?: number;
  changeAmount?: number;
  isChangeGiven?: boolean;
  dateString: string;
}

// ── UI 狀態 ──
export type AppTab = 'order' | 'summary' | 'recon' | 'admin';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
  duration?: number;
}

// ── 管理功能 ──

export interface SpecialPrice {
  id?: string;
  restaurantId: string;
  itemId?: string;
  itemName: string;
  portionName: string;
  originalPrice: number;
  specialPrice: number;
  startDate: string;
  endDate: string;
  label: string;
  isActive: boolean;
}

export interface AdminData {
  menuPayload: MenuPayload;
  specialPrices: SpecialPrice[];
}

export interface FieldDiff {
  field: string;
  label: string;
  oldVal: string | number;
  newVal: string | number;
}

export interface ParsedMenuItem {
  itemId?: string;
  restaurantId?: string;
  name: string;
  price: number;
  category: string;
  subCategory: string;
  flavors?: string;
  portions: Portion[];
  changeType: 'add' | 'update' | 'remove' | 'sale' | 'unchanged';
  oldPrice?: number;
  oldSubCategory?: string;
  oldFlavors?: string;
  oldPortions?: Portion[];
  matchedItemId?: string;
  limitedType?: string;
  saleLabel?: string;
  fieldDiffs?: FieldDiff[];
}

export interface ParsedExtraItem {
  id?: string;
  restaurantId: string;
  name: string;
  price: number;
  group: string;
  type: 'single' | 'extra';
  changeType: 'add' | 'update' | 'remove' | 'unchanged';
  oldPrice?: number;
  oldGroup?: string;
  oldType?: 'single' | 'extra';
  matchedExtraId?: string;
  fieldDiffs?: FieldDiff[];
}

export interface ParsedFullMenuBundle {
  items: ParsedMenuItem[];
  extras: ParsedExtraItem[];
  optionGroupConfigs: Record<string, OptionGroupConfig>;
  hasExtrasSection: boolean;
  hasOptionGroupsSection: boolean;
}

// ── 常用點餐記錄 (from server) ──
export interface FrequentOrderEntry {
  itemId: string;
  itemName: string;
  unitPrice: number;
  note: string;
  sweetness: string;
  ice: string;
  count: number;
}
