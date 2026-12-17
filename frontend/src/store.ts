import { create } from 'zustand';
import {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  type User as FirebaseUser,
} from 'firebase/auth';
import type { Unsubscribe } from 'firebase/firestore';
import { auth } from './firebase';
import {
  LS_LAST_EMPLOYEE_KEY,
  LS_DRINK_PREF_KEY,
} from './constants';
import {
  getActiveCuratedMenu,
  getEffectiveItemPortions,
  getEffectiveItemFlavors,
  getEffectiveDrinkOptions,
  filterCuratedExtras,
  calculateCuratedOptionsResult,
  sanitizeSelectionForCuratedMenu,
  validateCuratedOrderSubmission,
} from './utils/curatedMenu';
import {
  resolveVisibleOptionGroups,
  pruneHiddenOptionSelections,
  validateVisibleOptionGroups,
  calculateMultipleExtrasCost,
} from './utils/optionGroups';
import {
  getTodayDateString,
  loadCatalogWithCache,
  filterActiveMenuForDate,
  subscribeDailyRealtime,
  subscribeScheduledCuratedMenus,
  fetchDailyStateOnce,
  getEmployeeInfoApi,
  getUserRoleApi,
  submitOrderApi,
  deleteOrderApi,
  performDepositApi,
  saveEmployeePaymentApi,
  updateOrderNoteApi,
  getFrequentOrdersApi,
  lockCategoryRestaurantApi,
  unlockCategoryApi,
  updateLockCuratedMenuApi,
  listCuratedMenuPresetsApi,
  saveCuratedMenuPresetApi,
  deleteCuratedMenuPresetApi,
  confirmRestaurantOrderApi,
  cancelRestaurantConfirmationApi,
  readFullMenuFromCollections,
  rebuildCatalogBundleFromFirestore,
  addRestaurantApi,
  updateRestaurantApi,
  updateRestaurantOptionGroupConfigsApi,
  toggleRestaurantActiveApi,
  updateRestaurantCustomOptionsApi,
  addOrUpdateMenuItemApi,
  setMenuItemActiveApi,
  applyMenuChangesApi,
  setSpecialPriceApi,
  removeSpecialPriceApi,
  updateNewItemDisplayDaysApi,
  updateBalanceEnabledApi,
  cleanupDuplicateMenuItemsApi,
  previewOrdersInRangeApi,
  deleteOrdersInRangeApi,
  type OrdersRangePreview,
} from './services/firestoreApi';
import type {
  AdminData,
  AppTab,
  Confirmation,
  CuratedCustomOptionGroup,
  CuratedMenuConfig,
  CuratedMenuPreset,
  Extra,
  FrequentOrderEntry,
  LockRecord,
  MenuItem,
  MenuPayload,
  OptionGroupConfig,
  OrderPayload,
  OrderRecord,
  Restaurant,
  RestaurantOrderingMode,
  RestaurantTelephone,
  ScheduledCuratedMenu,
  SpecialPrice,
} from './types';

// 單一真相來源：計算品項有效單價（含份量與特價）
export function getEffectiveUnitPrice(
  item: MenuItem,
  selectedPortion: string,
  specialPrices?: SpecialPrice[],
): { unitPrice: number; originalPrice: number; specialLabel?: string } {
  let basePrice = item.price;
  if (selectedPortion && item.portions?.length) {
    const p = item.portions.find((x) => x.name === selectedPortion);
    if (p) basePrice = p.price;
  }
  const sp = specialPrices?.find(
    (s) =>
      s.restaurantId === item.restaurantId &&
      String(s.itemId) === String(item.id) &&
      (!s.portionName || s.portionName === selectedPortion),
  );
  if (sp) {
    return {
      unitPrice: sp.specialPrice,
      originalPrice: sp.originalPrice || basePrice,
      specialLabel: sp.label || '特價',
    };
  }
  return { unitPrice: basePrice, originalPrice: basePrice };
}

// 單一真相來源：計算單筆訂單總價（單價 + 單選/複選加點 + 臨時特製選項 + 群組/X選Y免費折抵）× 數量
export function calculateItemPricing(params: {
  item: MenuItem;
  selectedPortion: string;
  selectedSingleExtras: Record<string, string>;
  selectedExtras: string[];
  quantity: number;
  restaurantExtras: Extra[];
  specialPrices?: SpecialPrice[];
  optionGroupConfigs?: Record<string, OptionGroupConfig> | null;
  curatedOptionGroups?: CuratedCustomOptionGroup[];
  selectedCuratedOptions?: Record<string, string[]>;
}): {
  unitPrice: number;
  originalPrice: number;
  specialLabel?: string;
  extrasTotal: number;
  extrasNames: string[];
  curatedOptionsTotal: number;
  curatedNoteSegments: string[];
  totalPrice: number;
} {
  const {
    item,
    selectedPortion,
    selectedSingleExtras,
    selectedExtras,
    quantity,
    restaurantExtras,
    specialPrices,
    optionGroupConfigs,
    curatedOptionGroups,
    selectedCuratedOptions,
  } = params;

  const { unitPrice, originalPrice, specialLabel } = getEffectiveUnitPrice(
    item,
    selectedPortion,
    specialPrices,
  );

  let extrasTotal = 0;
  const extrasNames: string[] = [];

  Object.values(selectedSingleExtras).forEach((eid) => {
    if (!eid) return;
    const e = restaurantExtras.find((x) => String(x.id) === String(eid));
    if (e) {
      extrasTotal += e.price;
      extrasNames.push(e.name);
    }
  });

  const multiCost = calculateMultipleExtrasCost({
    selectedExtras,
    restaurantExtras,
    optionGroupConfigs,
    legacyItemFreeCount: getFreeExtrasCount(item.name),
  });
  extrasTotal += multiCost.total;
  extrasNames.push(...multiCost.names);

  const { total: curatedOptionsTotal, noteSegments: curatedNoteSegments } =
    calculateCuratedOptionsResult(curatedOptionGroups, selectedCuratedOptions);

  return {
    unitPrice,
    originalPrice,
    specialLabel,
    extrasTotal,
    extrasNames,
    curatedOptionsTotal,
    curatedNoteSegments,
    totalPrice: (unitPrice + extrasTotal + curatedOptionsTotal) * quantity,
  };
}

// 解析「X選Y」規則的 Helper 函數
export function getFreeExtrasCount(itemName: string): number | null {
  const chineseToNum: Record<string, number> = {
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
    十: 10,
  };
  const match = itemName.match(
    /(?:配料區)?([一二三四五六七八九十\d]+)選([一二三四五六七八九十\d]+)/,
  );
  if (match) {
    const selectStr = match[2];
    const count = chineseToNum[selectStr] || parseInt(selectStr, 10);
    if (!isNaN(count)) return count;
  }
  return null;
}

// 判斷餐廳或餐點是否為「飲料」（只有餐廳是飲料店，或該餐點本身/子分類屬於飲料時才顯示甜度與冰塊）
export function isDrinkItem(
  item: MenuItem | null | undefined,
  restaurant: Restaurant | null | undefined,
  selectedCategory?: string,
): boolean {
  const restCat = (restaurant?.category || selectedCategory || '').trim();
  if (restCat === '飲料') return true;
  if (!item) return false;
  const sub = (item.subCategory || '').trim();
  const cat = (item.category || '').trim();
  if (sub) {
    return /^(飲料|飲品)$/.test(sub);
  }
  return cat === '飲料' || cat === '飲品';
}

// ── Types ──────────────────────────────────────────

interface AdminMutationOptions {
  skipSync?: boolean;
}

interface AppState {
  initialized: boolean;
  loading: boolean;
  date: string;
  employees: string[];
  telephones: Record<string, RestaurantTelephone>;
  summary: OrderRecord[];
  confirmations: Record<string, Confirmation>;
  locks: Record<string, LockRecord>;
  scheduledCuratedMenus: ScheduledCuratedMenu[];
  menuPayload: MenuPayload | null;
  balance: number | null;

  // UI state
  activeTab: AppTab;
  searchQuery: string;
  depositAmount: string;

  // Selection state
  selectedEmployee: string;
  selectedCategory: string;
  selectedRestaurant: string;
  selectedItem: MenuItem | null;

  // Item config
  quantity: number;
  selectedPortion: string;
  selectedFlavors: string[];
  selectedExtras: string[];
  selectedSingleExtras: Record<string, string>;
  selectedCuratedOptions: Record<string, string[]>;
  sweetness: string;
  ice: string;
  note: string;
  useBalance: boolean;
  customItemName: string;
  customItemPrice: string;
  curatedPresets: Record<string, CuratedMenuPreset[]>;

  // Admin state & Auth
  userRole: 'admin' | 'user';
  adminUser: FirebaseUser | null;
  adminData: AdminData | null;
  adminLoading: boolean;
  newItemDisplayDays: number;
  balanceEnabled: boolean;
  allRestaurants: Restaurant[];

  // Actions
  init: (dateStr?: string) => Promise<void>;
  cleanupRealtime: () => void;
  setLoading: (l: boolean) => void;
  setActiveTab: (tab: AppTab) => void;
  setSearchQuery: (q: string) => void;
  setDepositAmount: (v: string) => void;
  setEmployee: (emp: string) => Promise<void>;
  setCategory: (cat: string) => void;
  setRestaurant: (restId: string) => void;
  setItem: (item: MenuItem | null) => void;
  setQuantity: (q: number) => void;
  setPortion: (p: string) => void;
  toggleFlavor: (f: string) => void;
  toggleExtra: (id: string) => void;
  setSingleExtra: (group: string, id: string) => void;
  toggleCuratedOption: (
    groupId: string,
    optionName: string,
    type: 'single' | 'multi',
    required?: boolean,
  ) => void;
  setOption: (key: string, val: string | boolean) => void;
  setCustomItemName: (name: string) => void;
  setCustomItemPrice: (price: string) => void;
  submitOrder: () => Promise<{
    ok: boolean;
    error?: string;
    balanceInsufficient?: boolean;
  }>;
  savePayment: (emp: string, paid: number, change: number) => Promise<void>;
  setChangeGiven: (emp: string, isGiven: boolean) => Promise<void>;
  confirmRestaurant: (restId: string) => Promise<void>;
  cancelConfirm: (restId: string) => Promise<void>;
  refreshSummary: () => Promise<void>;
  deleteOrder: (orderId: string | number) => Promise<{ message?: string }>;
  depositBalance: (amount: number) => Promise<{ ok: boolean; error?: string }>;
  updateNote: (
    orderId: string | number,
    newNote: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  getQuickOrders: (employee: string) => FrequentOrderEntry[];
  frequentOrders: FrequentOrderEntry[];
  frequentOrdersLoading: boolean;
  fetchFrequentOrders: (employee: string, restaurantId: string) => Promise<void>;
  applyFrequentOrder: (fo: FrequentOrderEntry) => void;
  lockCategoryRestaurant: (
    category: string,
    restaurantId: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  unlockCategory: (
    category: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  updateCategoryCuratedMenu: (
    category: string,
    restaurantId: string,
    curatedMenu: CuratedMenuConfig | null,
    targetDate?: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteScheduledCuratedMenu: (
    targetDate: string,
    category: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  openScheduledCuratedMenu: (
    targetDate: string,
    category: string,
    restaurantId: string,
  ) => Promise<void>;
  returnToToday: () => Promise<void>;
  fetchCuratedPresets: (restaurantId: string) => Promise<{
    ok: boolean;
    presets: CuratedMenuPreset[];
    error?: string;
  }>;
  saveCuratedPreset: (params: {
    id?: string;
    restaurantId: string;
    name: string;
    config: CuratedMenuPreset['config'];
  }) => Promise<{ ok: boolean; preset?: CuratedMenuPreset; error?: string }>;
  deleteCuratedPreset: (
    restaurantId: string,
    presetId: string,
  ) => Promise<{ ok: boolean; error?: string }>;

  // Admin & Auth actions
  loginWithGoogle: () => Promise<{ ok: boolean; error?: string; code?: string }>;
  loginWithGoogleRedirect: () => Promise<void>;
  loginWithEmail: (
    email: string,
    pass: string,
  ) => Promise<{ ok: boolean; error?: string; code?: string }>;
  logoutAdmin: () => Promise<void>;
  checkUserRole: (emp: string) => Promise<void>;
  loadAdminData: () => Promise<void>;
  syncCatalogCache: () => Promise<void>;
  adminAddItem: (
    data: Record<string, unknown>,
    opts?: AdminMutationOptions,
  ) => Promise<{ ok: boolean; error?: string }>;
  adminAddRestaurant: (data: {
    name: string;
    category: string;
    telephone?: string;
    menuUrl?: string;
    menuNote?: string;
    orderingMode?: RestaurantOrderingMode;
  }) => Promise<{ ok: boolean; restaurantId?: string; error?: string }>;
  adminUpdateRestaurant: (data: {
    restaurantId: string;
    name?: string;
    category?: string;
    telephone?: string;
    menuUrl?: string;
    menuNote?: string;
    orderingMode?: RestaurantOrderingMode;
  }) => Promise<{ ok: boolean; error?: string }>;
  adminUpdateRestaurantOptionGroups: (
    restaurantId: string,
    optionGroupConfigs: Record<string, OptionGroupConfig>,
  ) => Promise<{ ok: boolean; error?: string }>;
  adminToggleRestaurantActive: (
    restaurantId: string,
    isActive: boolean,
  ) => Promise<{ ok: boolean; error?: string }>;
  adminUpdateItem: (
    data: Record<string, unknown>,
  ) => Promise<{ ok: boolean; error?: string }>;
  adminDeactivateItem: (
    restaurantId: string,
    itemId: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  adminReactivateItem: (
    restaurantId: string,
    itemId: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  adminApplyChanges: (
    restaurantId: string,
    changes: unknown[],
    optionGroupConfigs?: Record<string, OptionGroupConfig>,
  ) => Promise<{ ok: boolean; error?: string }>;
  adminSetSpecialPrice: (
    data: Record<string, unknown>,
  ) => Promise<{ ok: boolean; error?: string }>;
  adminRemoveSpecialPrice: (
    restaurantId: string,
    itemId: string,
    portionName: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  adminUpdateNewItemDisplayDays: (
    days: number,
  ) => Promise<{ ok: boolean; error?: string }>;
  adminUpdateBalanceEnabled: (
    enabled: boolean,
  ) => Promise<{ ok: boolean; error?: string }>;
  adminAddExtra: (
    data: {
      restaurantId: string;
      name: string;
      price: number;
      group?: string;
      type?: 'extra' | 'single';
    },
    opts?: AdminMutationOptions,
  ) => Promise<{ ok: boolean; error?: string }>;
  adminUpdateExtra: (data: {
    id: string;
    restaurantId?: string;
    name?: string;
    price?: number;
    group?: string;
    type?: 'extra' | 'single';
  }) => Promise<{ ok: boolean; error?: string }>;
  adminDeleteExtra: (
    id: string,
    restaurantId?: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  adminUpdateRestaurantCustomOptions: (data: {
    restaurantId: string;
    sweetnessOptions?: string[];
    iceOptions?: string[];
  }) => Promise<{ ok: boolean; error?: string }>;
  adminCleanupDuplicates: (
    restaurantId?: string,
  ) => Promise<{
    ok: boolean;
    deletedCount?: number;
    deletedPortionsCount?: number;
    error?: string;
  }>;
  adminPreviewOrdersInRange: (
    startDate: string,
    endDate: string,
  ) => Promise<{ ok: boolean; preview?: OrdersRangePreview; error?: string }>;
  adminDeleteOrdersInRange: (
    startDate: string,
    endDate: string,
    includeDailyMeta?: boolean,
  ) => Promise<{
    ok: boolean;
    deletedOrders?: number;
    deletedConfirmations?: number;
    deletedLocks?: number;
    error?: string;
  }>;
}

// ── Drink Preference Memory (per employee) ────────────

interface DrinkPref {
  sweetness: string;
  ice: string;
}

function readDrinkPref(employee: string): DrinkPref | null {
  try {
    const raw = localStorage.getItem(LS_DRINK_PREF_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, DrinkPref>;
    const key = employee.trim() || '__default__';
    return map[key] || map.__default__ || null;
  } catch {
    return null;
  }
}

function saveDrinkPref(employee: string, pref: DrinkPref): void {
  try {
    const raw = localStorage.getItem(LS_DRINK_PREF_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, DrinkPref>) : {};
    const key = employee.trim() || '__default__';
    map[key] = pref;
    map.__default__ = pref;
    localStorage.setItem(LS_DRINK_PREF_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

// ── Realtime Subscription Tracker ─────────────────────

let activeDailyUnsubscribe: Unsubscribe | null = null;
let activeSubscribedDate = '';
let activeScheduledUnsubscribe: Unsubscribe | null = null;

// ── Store ─────────────────────────────────────────────

export const useStore = create<AppState>((set, get) => {
  onAuthStateChanged(auth, (user) => {
    set({ adminUser: user });
    if (user) {
      set({ userRole: 'admin' });
    }
  });

  getRedirectResult(auth)
    .then((res) => {
      if (res?.user) {
        set({ adminUser: res.user, userRole: 'admin' });
      }
    })
    .catch((err) => {
      console.warn('[Auth] getRedirectResult failed:', err);
    });

  const applyRebuiltCatalog = async () => {
    const { raw } = await rebuildCatalogBundleFromFirestore();
    const filtered = filterActiveMenuForDate(
      raw,
      get().date || getTodayDateString(),
    );
    set({
      menuPayload: filtered.menuPayload,
      allRestaurants: filtered.allRestaurants,
      telephones: filtered.telephones,
      newItemDisplayDays: filtered.newItemDisplayDays,
      balanceEnabled: filtered.balanceEnabled,
      ...(!filtered.balanceEnabled ? { useBalance: false } : {}),
      adminData: {
        menuPayload: filtered.menuPayload,
        specialPrices: filtered.menuPayload.specialPrices || [],
      },
    });
  };

  return {
    initialized: false,
    loading: true,
    date: '',
    telephones: {},
    employees: [],
    summary: [],
    confirmations: {},
    locks: {},
    scheduledCuratedMenus: [],
    menuPayload: null,
    balance: null,

    activeTab: 'order',
    searchQuery: '',
    depositAmount: '',

    selectedEmployee: '',
    selectedCategory: '',
    selectedRestaurant: '',
    selectedItem: null,

    quantity: 1,
    selectedPortion: '',
    selectedFlavors: [],
    selectedExtras: [],
    selectedSingleExtras: {},
    selectedCuratedOptions: {},
    sweetness: '正常',
    ice: '正常',
    note: '',
    useBalance: false,
    customItemName: '',
    customItemPrice: '',
    curatedPresets: {},

    userRole: 'user',
    adminUser: null,
    adminData: null,
    adminLoading: false,
    newItemDisplayDays: 7,
    balanceEnabled: false,
    allRestaurants: [],
    frequentOrders: [],
    frequentOrdersLoading: false,

    // ── Init & Realtime Subscription ──

    init: async (dateStr?: string) => {
      const targetDate = dateStr || getTodayDateString();
      set({ loading: true, date: targetDate });

      try {
        const catalog = await loadCatalogWithCache(targetDate);
        const defaultCategory = get().selectedCategory || '正餐';

        set({
          initialized: true,
          loading: false,
          date: targetDate,
          telephones: catalog.telephones,
          employees: catalog.employees,
          menuPayload: catalog.menuPayload,
          allRestaurants: catalog.allRestaurants,
          newItemDisplayDays: catalog.newItemDisplayDays,
          balanceEnabled: catalog.balanceEnabled,
          ...(!catalog.balanceEnabled ? { useBalance: false } : {}),
          selectedCategory: defaultCategory,
        });

        // 自動記憶上次訂餐人（若無暫存且該員存在名單內，不自動勾選餘額扣款）
        const currentEmp = get().selectedEmployee.trim();
        if (!currentEmp) {
          try {
            const savedEmp = localStorage.getItem(LS_LAST_EMPLOYEE_KEY)?.trim();
            if (savedEmp && catalog.employees.includes(savedEmp)) {
              void get().setEmployee(savedEmp);
            }
          } catch {
            // ignore storage errors
          }
        }

        // 切換日期或首次啟動時建立當日即時監聽 (onSnapshot)
        if (!activeDailyUnsubscribe || activeSubscribedDate !== targetDate) {
          if (activeDailyUnsubscribe) {
            activeDailyUnsubscribe();
            activeDailyUnsubscribe = null;
          }
          activeSubscribedDate = targetDate;

          let isFirstLocksSnapshot = true;
          activeDailyUnsubscribe = subscribeDailyRealtime(targetDate, {
            onOrders: (orders) => {
              if (get().date === targetDate) {
                set({ summary: orders });
              }
            },
            onConfirmations: (confirmations) => {
              if (get().date === targetDate) {
                set({ confirmations });
              }
            },
            onLocks: (locks) => {
              if (get().date === targetDate) {
                const state = get();
                const updates: Partial<AppState> = { locks };
                let autoLockedRestId = '';
                if (isFirstLocksSnapshot && !state.selectedRestaurant) {
                  const cat = state.selectedCategory || '正餐';
                  const lockedId = locks[cat]?.restaurantId || '';
                  if (lockedId) {
                    updates.selectedRestaurant = lockedId;
                    autoLockedRestId = lockedId;
                  }
                }
                isFirstLocksSnapshot = false;

                // 若當前正在檢視/客製餐點且遠端更新了特製菜單，即時同步清理失效選項
                const activeRestId =
                  updates.selectedRestaurant || state.selectedRestaurant;
                const activeCat = state.selectedCategory || '正餐';
                if (state.selectedItem && activeRestId) {
                  const curated = getActiveCuratedMenu(
                    locks,
                    activeCat,
                    activeRestId,
                  );
                  const currentRest = state.menuPayload?.restaurants.find(
                    (r) => r.id === activeRestId,
                  );
                  const restExtras =
                    state.menuPayload?.extras.filter(
                      (e) => e.restaurantId === activeRestId,
                    ) || [];
                  const sanitized = sanitizeSelectionForCuratedMenu({
                    item: state.selectedItem,
                    restaurant: currentRest,
                    restaurantExtras: restExtras,
                    curatedMenu: curated,
                    selectedPortion: state.selectedPortion,
                    selectedFlavors: state.selectedFlavors,
                    selectedExtras: state.selectedExtras,
                    selectedSingleExtras: state.selectedSingleExtras,
                    sweetness: state.sweetness,
                    ice: state.ice,
                    note: state.note,
                    selectedCuratedOptions: state.selectedCuratedOptions,
                  });
                  if (!sanitized.itemStillAllowed) {
                    updates.selectedItem = null;
                    updates.selectedPortion = '';
                    updates.selectedFlavors = [];
                    updates.selectedExtras = [];
                    updates.selectedSingleExtras = {};
                    updates.selectedCuratedOptions = {};
                    updates.note = '';
                  } else {
                    updates.selectedPortion = sanitized.selectedPortion;
                    updates.selectedFlavors = sanitized.selectedFlavors;
                    updates.selectedExtras = sanitized.selectedExtras;
                    updates.selectedSingleExtras =
                      sanitized.selectedSingleExtras;
                    updates.sweetness = sanitized.sweetness;
                    updates.ice = sanitized.ice;
                    updates.note = sanitized.note;
                    updates.selectedCuratedOptions =
                      sanitized.selectedCuratedOptions;
                  }
                }

                set(updates);
                const emp = get().selectedEmployee.trim();
                if (autoLockedRestId && emp && get().employees.includes(emp)) {
                  void get().fetchFrequentOrders(emp, autoLockedRestId);
                }
              }
            },
            onError: (err) => {
              console.error('[subscribeDailyRealtime] error:', err);
            },
          });
        }

        // 建立全域預約／限時特製菜單監聽（以今日起算，涵蓋今日限時與未來預購活動）
        if (!activeScheduledUnsubscribe) {
          const todayStr = getTodayDateString();
          activeScheduledUnsubscribe = subscribeScheduledCuratedMenus(
            todayStr,
            (scheduledCuratedMenus) => {
              set({ scheduledCuratedMenus });
            },
            (err) => {
              console.error('[subscribeScheduledCuratedMenus] error:', err);
            },
          );
        }
      } catch (err) {
        console.error('[init] failed:', err);
        set({ initialized: true, loading: false });
      }
    },

    cleanupRealtime: () => {
      if (activeDailyUnsubscribe) {
        activeDailyUnsubscribe();
        activeDailyUnsubscribe = null;
        activeSubscribedDate = '';
      }
      if (activeScheduledUnsubscribe) {
        activeScheduledUnsubscribe();
        activeScheduledUnsubscribe = null;
      }
    },

    setLoading: (l) => set({ loading: l }),
    setActiveTab: (tab) => set({ activeTab: tab }),
    setSearchQuery: (q) => set({ searchQuery: q }),
    setDepositAmount: (v) => set({ depositAmount: v }),

    // ── Employee ──

    setEmployee: async (emp) => {
      const trimmedEmp = emp.trim();
      set({
        selectedEmployee: emp,
        balance: null,
        useBalance: false,
        frequentOrders: [],
      });

      try {
        if (trimmedEmp) {
          localStorage.setItem(LS_LAST_EMPLOYEE_KEY, trimmedEmp);
        } else {
          localStorage.removeItem(LS_LAST_EMPLOYEE_KEY);
        }
      } catch {
        // ignore storage errors
      }

      if (trimmedEmp && get().employees.includes(trimmedEmp)) {
        const currentRest = get().selectedRestaurant;
        if (currentRest) {
          void get().fetchFrequentOrders(trimmedEmp, currentRest);
        }
        try {
          const info = await getEmployeeInfoApi(
            trimmedEmp,
            get().adminUser?.email,
          );
          if (get().selectedEmployee.trim() === trimmedEmp) {
            const role =
              info.role === 'admin' || get().adminUser !== null
                ? 'admin'
                : 'user';
            set({ balance: info.balance, useBalance: false, userRole: role });
          }
        } catch (err) {
          console.error('[setEmployee] failed:', err);
        }
      } else {
        if (!get().adminUser) {
          set({ userRole: 'user' });
        }
      }
    },

    // ── Selection ──

    setCategory: (cat) => {
      const locks = get().locks || {};
      const lockedRestId = locks[cat]?.restaurantId || '';
      set({
        selectedCategory: cat,
        selectedRestaurant: lockedRestId,
        selectedItem: null,
        selectedCuratedOptions: {},
        customItemName: '',
        customItemPrice: '',
        quantity: 1,
      });
    },

    setRestaurant: (restId) => {
      set({
        selectedRestaurant: restId,
        selectedItem: null,
        selectedCuratedOptions: {},
        customItemName: '',
        customItemPrice: '',
        quantity: 1,
        frequentOrders: [],
      });
      const emp = get().selectedEmployee.trim();
      if (emp && restId && get().employees.includes(emp)) {
        get().fetchFrequentOrders(emp, restId);
      }
    },

    setItem: (item) => {
      const state = get();
      const activeCurated = getActiveCuratedMenu(
        state.locks,
        state.selectedCategory,
        state.selectedRestaurant,
      );
      const effPortions = getEffectiveItemPortions(item, activeCurated);
      const effFlavors = getEffectiveItemFlavors(item, activeCurated);
      const defaultFlavor = effFlavors.length > 0 ? [effFlavors[0]] : [];

      const currentRest = state.menuPayload?.restaurants.find(
        (r) => r.id === state.selectedRestaurant,
      );
      const { sweetness: restSweetOpts, ice: restIceOpts } =
        getEffectiveDrinkOptions(currentRest, activeCurated);

      const savedPref = readDrinkPref(state.selectedEmployee);
      const defaultSweetness =
        savedPref?.sweetness && restSweetOpts.includes(savedPref.sweetness)
          ? savedPref.sweetness
          : restSweetOpts.includes('正常')
            ? '正常'
            : restSweetOpts[0] || '正常';
      const defaultIce =
        savedPref?.ice && restIceOpts.includes(savedPref.ice)
          ? savedPref.ice
          : restIceOpts.includes('正常')
            ? '正常'
            : restIceOpts[0] || '正常';

      set({
        selectedItem: item,
        selectedPortion: effPortions[0]?.name || '',
        selectedFlavors: defaultFlavor,
        selectedExtras: [],
        selectedSingleExtras: {},
        selectedCuratedOptions: {},
        quantity: 1,
        sweetness: defaultSweetness,
        ice: defaultIce,
        note: '',
      });
    },

    setQuantity: (q) => set({ quantity: Math.max(1, q) }),
    setPortion: (p) => set({ selectedPortion: p }),
    toggleFlavor: (f) => set({ selectedFlavors: [f] }),

    toggleExtra: (id) =>
      set((s) => ({
        selectedExtras: s.selectedExtras.includes(id)
          ? s.selectedExtras.filter((x) => x !== id)
          : [...s.selectedExtras, id],
      })),

    setSingleExtra: (group, id) =>
      set((s) => {
        const nextRawSingle = { ...s.selectedSingleExtras, [group]: id };
        const currentRest = s.menuPayload?.restaurants.find(
          (r) => r.id === s.selectedRestaurant,
        );
        const allRestExtras =
          s.menuPayload?.extras.filter(
            (e) => e.restaurantId === s.selectedRestaurant,
          ) || [];
        const activeCurated = getActiveCuratedMenu(
          s.locks,
          s.selectedCategory,
          s.selectedRestaurant,
        );
        const availableExtras = filterCuratedExtras(allRestExtras, activeCurated);
        const pruned = pruneHiddenOptionSelections({
          item: s.selectedItem,
          restaurant: currentRest,
          availableExtras,
          selectedSingleExtras: nextRawSingle,
          selectedExtras: s.selectedExtras,
          allRestaurantExtras: allRestExtras,
        });
        return {
          selectedSingleExtras: pruned.selectedSingleExtras,
          selectedExtras: pruned.selectedExtras,
        };
      }),

    toggleCuratedOption: (groupId, optionName, type, required) =>
      set((s) => {
        const prev = s.selectedCuratedOptions[groupId] || [];
        let next: string[];
        if (type === 'single') {
          if (prev.includes(optionName)) {
            next = required ? [optionName] : [];
          } else {
            next = [optionName];
          }
        } else {
          next = prev.includes(optionName)
            ? prev.filter((x) => x !== optionName)
            : [...prev, optionName];
        }
        return {
          selectedCuratedOptions: {
            ...s.selectedCuratedOptions,
            [groupId]: next,
          },
        };
      }),

    setOption: (key, val) =>
      set((s) => {
        if (key === 'useBalance' && !s.balanceEnabled) {
          return { ...s, useBalance: false };
        }
        return { ...s, [key]: val };
      }),
    setCustomItemName: (name) => set({ customItemName: name }),
    setCustomItemPrice: (price) => set({ customItemPrice: price }),

    // ── Submit Order ──

    submitOrder: async () => {
      const state = get();
      if (
        !state.selectedEmployee.trim() ||
        !state.selectedRestaurant ||
        !state.selectedItem
      ) {
        return { ok: false, error: '請先選擇訂餐人與餐點資料' };
      }

      const item = state.selectedItem;
      const currentRest = state.menuPayload?.restaurants.find(
        (r) => r.id === state.selectedRestaurant,
      );
      const restaurantExtras =
        state.menuPayload?.extras.filter(
          (e) => e.restaurantId === state.selectedRestaurant,
        ) || [];
      const activeCurated = getActiveCuratedMenu(
        state.locks,
        state.selectedCategory,
        state.selectedRestaurant,
      );
      const isDrink = isDrinkItem(item, currentRest, state.selectedCategory);

      const validation = validateCuratedOrderSubmission({
        item,
        restaurant: currentRest,
        restaurantExtras,
        curatedMenu: activeCurated,
        isDrink,
        selectedPortion: state.selectedPortion,
        selectedFlavors: state.selectedFlavors,
        selectedExtras: state.selectedExtras,
        selectedSingleExtras: state.selectedSingleExtras,
        sweetness: state.sweetness,
        ice: state.ice,
        selectedCuratedOptions: state.selectedCuratedOptions,
      });
      if (!validation.ok) {
        return { ok: false, error: validation.error };
      }

      const availableForValidation = filterCuratedExtras(
        restaurantExtras,
        activeCurated,
      );
      const resolvedGroups = resolveVisibleOptionGroups({
        item,
        restaurant: currentRest,
        availableExtras: availableForValidation,
        selectedSingleExtras: state.selectedSingleExtras,
        allRestaurantExtras: restaurantExtras,
      });
      const groupValidation = validateVisibleOptionGroups({
        resolvedGroups,
        selectedSingleExtras: state.selectedSingleExtras,
        selectedExtras: state.selectedExtras,
      });
      if (!groupValidation.ok) {
        return { ok: false, error: groupValidation.error };
      }

      const {
        unitPrice,
        originalPrice,
        extrasNames,
        curatedNoteSegments,
        totalPrice,
      } = calculateItemPricing({
        item,
        selectedPortion: state.selectedPortion,
        selectedSingleExtras: state.selectedSingleExtras,
        selectedExtras: state.selectedExtras,
        quantity: state.quantity,
        restaurantExtras,
        specialPrices: state.menuPayload?.specialPrices,
        optionGroupConfigs: currentRest?.optionGroupConfigs,
        curatedOptionGroups: activeCurated?.customOptionGroups,
        selectedCuratedOptions: state.selectedCuratedOptions,
      });

      const noteArr: string[] = [];
      if (state.selectedPortion) noteArr.push(`(${state.selectedPortion})`);
      if (state.selectedFlavors.length > 0)
        noteArr.push(`[${state.selectedFlavors.join('/')}]`);
      if (curatedNoteSegments.length > 0) noteArr.push(...curatedNoteSegments);
      const allowFreeNote = !activeCurated || activeCurated.allowNote;
      if (allowFreeNote && state.note.trim()) noteArr.push(state.note.trim());
      if (extrasNames.length > 0)
        noteArr.push(`加點:${extrasNames.join('、')}`);

      const payload: OrderPayload = {
        date: state.date,
        employeeName: state.selectedEmployee.trim(),
        restaurantId: state.selectedRestaurant,
        useBalance: state.balanceEnabled && state.useBalance,
        items: [
          {
            itemId: String(item.id),
            itemName: item.name,
            quantity: state.quantity,
            originalPrice,
            unitPrice,
            portionName: state.selectedPortion,
            totalPrice,
            sweetness: isDrink ? state.sweetness : '',
            ice: isDrink ? state.ice : '',
            note: noteArr.join('; '),
            isCustom: item.isCustom,
            customName: item.customName,
            customPrice: item.customPrice,
          },
        ],
      };

      set({ loading: true });
      try {
        const res = await submitOrderApi(payload, {
          category: item.category || currentRest?.category || state.selectedCategory,
          subCategory: item.subCategory || '',
        });

        if (isDrink && state.sweetness && state.ice) {
          saveDrinkPref(state.selectedEmployee, {
            sweetness: state.sweetness,
            ice: state.ice,
          });
        }

        // 保留 selectedRestaurant 以支援同店連續加點
        set({
          selectedItem: null,
          selectedPortion: '',
          selectedFlavors: [],
          selectedExtras: [],
          selectedSingleExtras: {},
          selectedCuratedOptions: {},
          note: '',
          customItemName: '',
          customItemPrice: '',
          quantity: 1,
          useBalance: false,
          loading: false,
          ...(res.newBalance !== null ? { balance: res.newBalance } : {}),
        });
        return {
          ok: true,
          balanceInsufficient: res.balanceInsufficient,
        };
      } catch (e: any) {
        set({ loading: false });
        return { ok: false, error: e.message };
      }
    },

    // ── Summary (輕量當日刷新，不再重讀菜單與員工) ──

    refreshSummary: async () => {
      try {
        const targetDate = get().date || getTodayDateString();
        const daily = await fetchDailyStateOnce(targetDate);
        set({
          summary: daily.summary,
          confirmations: daily.confirmations,
          locks: daily.locks,
        });
      } catch (err) {
        console.error('[refreshSummary] failed:', err);
      }
    },

    // ── Payment ──

    savePayment: async (emp, paid, change) => {
      set((state) => ({
        summary: state.summary.map((o) =>
          o.employee === emp
            ? { ...o, paidAmount: paid, changeAmount: change }
            : o,
        ),
      }));

      try {
        await saveEmployeePaymentApi({
          employee: emp,
          paidAmount: paid,
          changeAmount: change,
          dateString: get().date,
        });
      } catch (err) {
        console.error('[savePayment] failed:', err);
        await get().refreshSummary();
      }
    },

    setChangeGiven: async (emp, isGiven) => {
      set((state) => ({
        summary: state.summary.map((o) =>
          o.employee === emp ? { ...o, isChangeGiven: isGiven } : o,
        ),
      }));

      try {
        await saveEmployeePaymentApi({
          employee: emp,
          isChangeGiven: isGiven,
          dateString: get().date,
        });
      } catch (err) {
        console.error('[setChangeGiven] failed:', err);
        await get().refreshSummary();
      }
    },

    // ── Confirm ──

    confirmRestaurant: async (restId) => {
      set({ loading: true });
      try {
        const restCat = get().menuPayload?.restaurants.find(
          (r) => r.id === restId,
        )?.category;
        await confirmRestaurantOrderApi(
          get().date,
          restId,
          get().selectedEmployee || '系統',
          restCat,
        );
      } finally {
        set({ loading: false });
      }
    },

    cancelConfirm: async (restId) => {
      set({ loading: true });
      try {
        await cancelRestaurantConfirmationApi(get().date, restId);
      } finally {
        set({ loading: false });
      }
    },

    // ── Delete ──

    deleteOrder: async (orderId) => {
      set({ loading: true });
      try {
        const res = await deleteOrderApi(String(orderId));
        if (
          res.refundedEmployee &&
          res.refundedEmployee === get().selectedEmployee.trim() &&
          get().balance !== null &&
          res.refundAmount
        ) {
          set({ balance: (get().balance ?? 0) + res.refundAmount });
        }
        set({ loading: false });
        return { message: res.message };
      } catch (e: any) {
        set({ loading: false });
        return { message: '刪除失敗: ' + e.message };
      }
    },

    // ── Deposit ──

    depositBalance: async (amount) => {
      const emp = get().selectedEmployee.trim();
      if (!emp) return { ok: false, error: '未選擇員工' };
      set({ loading: true });

      try {
        const res = await performDepositApi(emp, amount, get().employees);
        set({
          loading: false,
          balance: res.newBalance,
          useBalance: false,
          depositAmount: '',
          ...(res.updatedEmployees ? { employees: res.updatedEmployees } : {}),
        });
        return { ok: true };
      } catch (err: any) {
        set({ loading: false });
        return { ok: false, error: err.message };
      }
    },

    // ── Update Note ──

    updateNote: async (orderId, newNote) => {
      set((state) => ({
        summary: state.summary.map((o) =>
          o.id === String(orderId) || o.rowNumber === orderId
            ? { ...o, note: newNote }
            : o,
        ),
      }));

      try {
        await updateOrderNoteApi(String(orderId), newNote);
        return { ok: true };
      } catch (e: any) {
        await get().refreshSummary();
        return { ok: false, error: e.message };
      }
    },

    // ── Quick Orders ──

    getQuickOrders: () => get().frequentOrders,

    fetchFrequentOrders: async (employee, restaurantId) => {
      set({ frequentOrdersLoading: true });
      try {
        const list = await getFrequentOrdersApi(employee, restaurantId);
        set({ frequentOrders: list, frequentOrdersLoading: false });
      } catch {
        set({ frequentOrders: [], frequentOrdersLoading: false });
      }
    },

    applyFrequentOrder: (fo) => {
      const state = get();
      const item = state.menuPayload?.items.find(
        (i) =>
          (String(i.id) === String(fo.itemId) || i.name === fo.itemName) &&
          i.restaurantId === state.selectedRestaurant,
      );
      if (!item) return;

      let defaultFlavor: string[] = [];
      if (item.flavors) {
        const fArr = item.flavors
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);
        if (fArr.length > 0) defaultFlavor = [fArr[0]];
      }

      let parsedPortion = item.portions?.[0]?.name || '';
      let parsedFlavors = defaultFlavor;
      let parsedExtras: string[] = [];
      let parsedSingleExtras: Record<string, string> = {};
      const remainingNotes: string[] = [];

      if (fo.note) {
        const parts = fo.note.split(/;\s*/);
        parts.forEach((p) => {
          const trimmed = p.trim();
          if (!trimmed) return;

          if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
            const portionName = trimmed.slice(1, -1).trim();
            if (item.portions?.some((x) => x.name === portionName)) {
              parsedPortion = portionName;
            } else {
              remainingNotes.push(trimmed);
            }
          } else if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
            const flavorsStr = trimmed.slice(1, -1).trim();
            parsedFlavors = flavorsStr
              .split('/')
              .map((x) => x.trim())
              .filter(Boolean);
          } else if (trimmed.startsWith('加點:')) {
            const extrasStr = trimmed.substring(3).trim();
            const names = extrasStr
              .split('、')
              .map((x) => x.trim())
              .filter(Boolean);
            const allExtras =
              state.menuPayload?.extras.filter(
                (e) => e.restaurantId === state.selectedRestaurant,
              ) || [];

            names.forEach((name) => {
              const matchedExtra = allExtras.find((e) => e.name === name);
              if (matchedExtra) {
                if (matchedExtra.type === 'single') {
                  parsedSingleExtras[matchedExtra.group] = String(
                    matchedExtra.id,
                  );
                } else {
                  parsedExtras.push(String(matchedExtra.id));
                }
              }
            });
          } else {
            remainingNotes.push(trimmed);
          }
        });
      }

      const activeCurated = getActiveCuratedMenu(
        state.locks,
        state.selectedCategory,
        state.selectedRestaurant,
      );
      const currentRest = state.menuPayload?.restaurants.find(
        (r) => r.id === state.selectedRestaurant,
      );
      const allRestExtras =
        state.menuPayload?.extras.filter(
          (e) => e.restaurantId === state.selectedRestaurant,
        ) || [];

      const sanitized = sanitizeSelectionForCuratedMenu({
        item,
        restaurant: currentRest,
        restaurantExtras: allRestExtras,
        curatedMenu: activeCurated,
        selectedPortion: parsedPortion,
        selectedFlavors: parsedFlavors,
        selectedExtras: parsedExtras,
        selectedSingleExtras: parsedSingleExtras,
        sweetness: fo.sweetness || '正常',
        ice: fo.ice || '正常',
        note: remainingNotes.join('; '),
        selectedCuratedOptions: {},
      });
      if (!sanitized.itemStillAllowed) return;

      set({
        selectedItem: item,
        selectedPortion: sanitized.selectedPortion,
        selectedFlavors: sanitized.selectedFlavors,
        selectedExtras: sanitized.selectedExtras,
        selectedSingleExtras: sanitized.selectedSingleExtras,
        selectedCuratedOptions: sanitized.selectedCuratedOptions,
        quantity: 1,
        sweetness: sanitized.sweetness,
        ice: sanitized.ice,
        note: sanitized.note,
      });
    },

    lockCategoryRestaurant: async (category, restaurantId) => {
      set({ loading: true });
      try {
        await lockCategoryRestaurantApi(
          get().date,
          category,
          restaurantId,
          get().selectedEmployee,
        );
        set({ loading: false });
        return { ok: true };
      } catch (e: any) {
        set({ loading: false });
        return { ok: false, error: e.message };
      }
    },

    unlockCategory: async (category) => {
      set({ loading: true });
      try {
        await unlockCategoryApi(get().date, category);
        set({
          loading: false,
          selectedRestaurant: '',
          selectedItem: null,
          selectedCuratedOptions: {},
        });
        return { ok: true };
      } catch (e: any) {
        set({ loading: false });
        return { ok: false, error: e.message };
      }
    },

    updateCategoryCuratedMenu: async (
      category,
      restaurantId,
      curatedMenu,
      targetDate,
    ) => {
      set({ loading: true });
      try {
        await updateLockCuratedMenuApi(
          targetDate || get().date,
          category,
          restaurantId,
          curatedMenu,
          get().selectedEmployee,
        );
        set({ loading: false });
        return { ok: true };
      } catch (e: unknown) {
        set({ loading: false });
        return {
          ok: false,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    },

    deleteScheduledCuratedMenu: async (targetDate, category) => {
      set({ loading: true });
      try {
        await unlockCategoryApi(targetDate, category);
        const state = get();
        if (state.date === targetDate && state.selectedCategory === category) {
          set({
            loading: false,
            selectedRestaurant: '',
            selectedItem: null,
            selectedCuratedOptions: {},
          });
        } else {
          set({ loading: false });
        }
        return { ok: true };
      } catch (e: unknown) {
        set({ loading: false });
        return {
          ok: false,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    },

    openScheduledCuratedMenu: async (targetDate, category, restaurantId) => {
      if (get().date !== targetDate) {
        await get().init(targetDate);
      }
      set({
        activeTab: 'order',
        selectedCategory: category,
        selectedRestaurant: restaurantId,
        selectedItem: null,
        selectedCuratedOptions: {},
        customItemName: '',
        customItemPrice: '',
        quantity: 1,
      });
      const emp = get().selectedEmployee.trim();
      if (emp && restaurantId && get().employees.includes(emp)) {
        void get().fetchFrequentOrders(emp, restaurantId);
      }
    },

    returnToToday: async () => {
      const today = getTodayDateString();
      if (get().date !== today) {
        await get().init(today);
      }
      const locks = get().locks || {};
      const cat = get().selectedCategory || '正餐';
      const lockedRestId = locks[cat]?.restaurantId || '';
      set({
        selectedRestaurant: lockedRestId,
        selectedItem: null,
        selectedCuratedOptions: {},
      });
    },

    fetchCuratedPresets: async (restaurantId) => {
      try {
        const presets = await listCuratedMenuPresetsApi(restaurantId);
        set((s) => ({
          curatedPresets: { ...s.curatedPresets, [restaurantId]: presets },
        }));
        return { ok: true, presets };
      } catch (e: unknown) {
        return {
          ok: false,
          presets: [],
          error: e instanceof Error ? e.message : String(e),
        };
      }
    },

    saveCuratedPreset: async (params) => {
      try {
        const saved = await saveCuratedMenuPresetApi({
          ...params,
          createdBy: get().selectedEmployee || '',
        });
        set((s) => {
          const prev = s.curatedPresets[params.restaurantId] || [];
          const next = [
            saved,
            ...prev.filter((p) => p.id !== saved.id),
          ];
          return {
            curatedPresets: { ...s.curatedPresets, [params.restaurantId]: next },
          };
        });
        return { ok: true, preset: saved };
      } catch (e: unknown) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    },

    deleteCuratedPreset: async (restaurantId, presetId) => {
      try {
        await deleteCuratedMenuPresetApi(presetId);
        set((s) => {
          const prev = s.curatedPresets[restaurantId] || [];
          return {
            curatedPresets: {
              ...s.curatedPresets,
              [restaurantId]: prev.filter((p) => p.id !== presetId),
            },
          };
        });
        return { ok: true };
      } catch (e: unknown) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    },

    // ── Admin & Firebase Auth Actions ──

    loginWithGoogle: async () => {
      try {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        const res = await signInWithPopup(auth, provider);
        set({ adminUser: res.user, userRole: 'admin' });
        return { ok: true };
      } catch (err: any) {
        let msg = err.message || 'Google 登入失敗';
        if (err.code === 'auth/popup-closed-by-user') {
          msg =
            '登入視窗已關閉或取消。若非您主動關閉，可能是瀏覽器阻擋了彈窗或第三方 Cookie，建議點擊下方「改用網頁重新導向登入」或使用 Email 登入。';
        } else if (err.code === 'auth/popup-blocked') {
          msg =
            '瀏覽器封鎖了彈出式登入視窗，請允許本網站的彈出視窗，或點擊下方「改用網頁重新導向登入」。';
        } else if (err.code === 'auth/unauthorized-domain') {
          msg =
            '當前網址未加入 Firebase 授權網域 (Authorized Domains)！請至 Firebase Console > Authentication > Settings 新增。';
        } else if (err.code === 'auth/cancelled-popup-request') {
          msg = '已開啟新的登入請求，前一個視窗已關閉。';
        }
        return { ok: false, error: msg, code: err.code };
      }
    },

    loginWithGoogleRedirect: async () => {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithRedirect(auth, provider);
    },

    loginWithEmail: async (email: string, pass: string) => {
      try {
        const res = await signInWithEmailAndPassword(auth, email, pass);
        set({ adminUser: res.user, userRole: 'admin' });
        return { ok: true };
      } catch (err: any) {
        let msg = err.message || '登入失敗';
        if (
          err.code === 'auth/invalid-credential' ||
          err.code === 'auth/wrong-password' ||
          err.code === 'auth/user-not-found'
        ) {
          msg = '管理員帳號或密碼錯誤，請確認後重試。';
        } else if (err.code === 'auth/invalid-email') {
          msg = 'Email 格式不正確。';
        } else if (err.code === 'auth/user-disabled') {
          msg = '此管理員帳號已被停用。';
        }
        return { ok: false, error: msg, code: err.code };
      }
    },

    logoutAdmin: async () => {
      await signOut(auth);
      set({ adminUser: null, userRole: 'user', activeTab: 'order' });
    },

    checkUserRole: async (emp) => {
      if (get().adminUser) {
        set({ userRole: 'admin' });
        return;
      }
      try {
        const role = await getUserRoleApi(emp, null);
        set({ userRole: role });
      } catch {
        set({ userRole: 'user' });
      }
    },

    loadAdminData: async () => {
      set({ adminLoading: true });
      try {
        const raw = await readFullMenuFromCollections();
        const filtered = filterActiveMenuForDate(
          raw,
          get().date || getTodayDateString(),
        );
        set({
          adminData: {
            menuPayload: filtered.menuPayload,
            specialPrices: filtered.menuPayload.specialPrices || [],
          },
          allRestaurants: raw.allRestaurants,
          newItemDisplayDays: raw.newItemDisplayDays,
          balanceEnabled: raw.balanceEnabled,
          ...(!raw.balanceEnabled ? { useBalance: false } : {}),
          adminLoading: false,
        });
      } catch (e) {
        console.error('[loadAdminData] failed:', e);
        set({ adminLoading: false });
      }
    },

    syncCatalogCache: async () => {
      await applyRebuiltCatalog();
    },

    adminAddItem: async (data, opts) => {
      if (!opts?.skipSync) set({ adminLoading: true });
      try {
        await addOrUpdateMenuItemApi(data);
        if (!opts?.skipSync) {
          await applyRebuiltCatalog();
          set({ adminLoading: false });
        }
        return { ok: true };
      } catch (e: any) {
        if (!opts?.skipSync) set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminAddRestaurant: async (data) => {
      set({ adminLoading: true });
      try {
        const restaurantId = await addRestaurantApi(data);
        await applyRebuiltCatalog();
        set({ adminLoading: false });
        return { ok: true, restaurantId };
      } catch (e: any) {
        set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminUpdateRestaurant: async (data) => {
      set({ adminLoading: true });
      try {
        await updateRestaurantApi(data);
        await applyRebuiltCatalog();
        set({ adminLoading: false });
        return { ok: true };
      } catch (e: any) {
        set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminUpdateRestaurantOptionGroups: async (
      restaurantId,
      optionGroupConfigs,
    ) => {
      set({ adminLoading: true });
      try {
        await updateRestaurantOptionGroupConfigsApi(
          restaurantId,
          optionGroupConfigs,
        );
        await applyRebuiltCatalog();
        set({ adminLoading: false });
        return { ok: true };
      } catch (e: unknown) {
        set({ adminLoading: false });
        return {
          ok: false,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    },

    adminToggleRestaurantActive: async (restaurantId, isActive) => {
      set({ adminLoading: true });
      try {
        await toggleRestaurantActiveApi(restaurantId, isActive);
        await applyRebuiltCatalog();
        set({ adminLoading: false });
        return { ok: true };
      } catch (e: any) {
        set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminUpdateItem: async (data) => {
      set({ adminLoading: true });
      try {
        await addOrUpdateMenuItemApi(data);
        await applyRebuiltCatalog();
        set({ adminLoading: false });
        return { ok: true };
      } catch (e: any) {
        set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminDeactivateItem: async (restaurantId, itemId) => {
      set({ adminLoading: true });
      try {
        await setMenuItemActiveApi(restaurantId, itemId, false);
        await applyRebuiltCatalog();
        set({ adminLoading: false });
        return { ok: true };
      } catch (e: any) {
        set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminReactivateItem: async (restaurantId, itemId) => {
      set({ adminLoading: true });
      try {
        await setMenuItemActiveApi(restaurantId, itemId, true);
        await applyRebuiltCatalog();
        set({ adminLoading: false });
        return { ok: true };
      } catch (e: any) {
        set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminApplyChanges: async (restaurantId, changes, optionGroupConfigs) => {
      set({ adminLoading: true });
      try {
        await applyMenuChangesApi(
          restaurantId,
          changes as Array<Record<string, any>>,
          get().allRestaurants,
          optionGroupConfigs,
        );
        await applyRebuiltCatalog();
        set({ adminLoading: false });
        return { ok: true };
      } catch (e: any) {
        set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminSetSpecialPrice: async (data) => {
      set({ adminLoading: true });
      try {
        const itemId = String(data.itemId || '');
        const restId = String(data.restaurantId || '');
        const matchedItem = get().menuPayload?.items.find(
          (i) => i.id === itemId && i.restaurantId === restId,
        );
        await setSpecialPriceApi({
          ...(data as any),
          itemName: String(data.itemName || matchedItem?.name || ''),
        });
        await applyRebuiltCatalog();
        set({ adminLoading: false });
        return { ok: true };
      } catch (e: any) {
        set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminRemoveSpecialPrice: async (restaurantId, itemId, portionName) => {
      set({ adminLoading: true });
      try {
        await removeSpecialPriceApi(restaurantId, itemId, portionName);
        await applyRebuiltCatalog();
        set({ adminLoading: false });
        return { ok: true };
      } catch (e: any) {
        set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminUpdateNewItemDisplayDays: async (days) => {
      try {
        await updateNewItemDisplayDaysApi(days);
        await applyRebuiltCatalog();
        set({ newItemDisplayDays: days });
        return { ok: true };
      } catch (e: any) {
        return { ok: false, error: e.message };
      }
    },

    adminUpdateBalanceEnabled: async (enabled) => {
      try {
        await updateBalanceEnabledApi(enabled);
        await applyRebuiltCatalog();
        set({
          balanceEnabled: enabled,
          ...(!enabled ? { useBalance: false } : {}),
        });
        return { ok: true };
      } catch (e: any) {
        return { ok: false, error: e.message };
      }
    },

    adminAddExtra: async (data, opts) => {
      if (!opts?.skipSync) set({ adminLoading: true });
      try {
        await addOrUpdateMenuItemApi({
          restaurantId: data.restaurantId,
          itemName: data.name,
          price: data.price,
          isExtra: true,
          extraGroup: data.group || '加點',
          extraType: data.type || 'extra',
          category: '加點',
        });
        if (!opts?.skipSync) {
          await applyRebuiltCatalog();
          set({ adminLoading: false });
        }
        return { ok: true };
      } catch (e: any) {
        if (!opts?.skipSync) set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminUpdateExtra: async (data) => {
      set({ adminLoading: true });
      try {
        await addOrUpdateMenuItemApi({
          restaurantId: data.restaurantId,
          itemId: data.id,
          itemName: data.name,
          price: data.price,
          isExtra: true,
          extraGroup: data.group,
          extraType: data.type,
        });
        await applyRebuiltCatalog();
        set({ adminLoading: false });
        return { ok: true };
      } catch (e: any) {
        set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminDeleteExtra: async (id, restaurantId) => {
      set({ adminLoading: true });
      try {
        await setMenuItemActiveApi(restaurantId, id, false);
        await applyRebuiltCatalog();
        set({ adminLoading: false });
        return { ok: true };
      } catch (e: any) {
        set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminUpdateRestaurantCustomOptions: async (data) => {
      set({ adminLoading: true });
      try {
        await updateRestaurantCustomOptionsApi(data);
        await applyRebuiltCatalog();
        set({ adminLoading: false });
        return { ok: true };
      } catch (e: any) {
        set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminCleanupDuplicates: async (restaurantId) => {
      set({ adminLoading: true });
      try {
        const res = await cleanupDuplicateMenuItemsApi(restaurantId);
        await applyRebuiltCatalog();
        set({ adminLoading: false });
        return {
          ok: true,
          deletedCount: res.deletedCount,
          deletedPortionsCount: res.deletedPortionsCount,
        };
      } catch (e: any) {
        set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },

    adminPreviewOrdersInRange: async (startDate, endDate) => {
      try {
        const preview = await previewOrdersInRangeApi(startDate, endDate);
        return { ok: true, preview };
      } catch (e: any) {
        return { ok: false, error: e.message };
      }
    },

    adminDeleteOrdersInRange: async (
      startDate,
      endDate,
      includeDailyMeta = true,
    ) => {
      set({ adminLoading: true });
      try {
        const res = await deleteOrdersInRangeApi(
          startDate,
          endDate,
          includeDailyMeta,
        );
        const currentDate = get().date;
        if (currentDate && currentDate >= startDate && currentDate <= endDate) {
          await get().refreshSummary();
        }
        set({ adminLoading: false });
        return { ok: true, ...res };
      } catch (e: any) {
        set({ adminLoading: false });
        return { ok: false, error: e.message };
      }
    },
  };
});
