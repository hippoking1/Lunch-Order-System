import type {
  Extra,
  MenuItem,
  OptionGroupConfig,
  Restaurant,
} from '../types';

export interface ResolvedOptionGroup {
  group: string;
  options: Extra[];
  config: OptionGroupConfig;
}

export interface ResolvedOptionGroups {
  single: ResolvedOptionGroup[];
  multiple: ResolvedOptionGroup[];
  visibleExtraIds: Set<string>;
  visibleSingleGroups: Set<string>;
}

/**
 * 判斷單一規格群組（single 或 multiple）在當前餐點與已選狀態下是否應顯示
 */
export function isOptionGroupVisible(params: {
  config?: OptionGroupConfig;
  item: MenuItem | null | undefined;
  selectedSingleExtras: Record<string, string>;
  allRestaurantExtras: Extra[];
}): boolean {
  const { config, item, selectedSingleExtras, allRestaurantExtras } = params;
  if (!config) return true;

  // 1. 子分類作用域過濾（僅針對正式菜單品項套用；自填品項保留供自由搭配）
  if (
    Array.isArray(config.applicableSubCategories) &&
    config.applicableSubCategories.length > 0 &&
    item &&
    !item.isCustom
  ) {
    const itemSub = (item.subCategory || '').trim();
    const allowedSubs = new Set(
      config.applicableSubCategories.map((s) => s.trim()).filter(Boolean),
    );
    if (allowedSubs.size > 0 && !allowedSubs.has(itemSub)) {
      return false;
    }
  }

  // 2. 上層單選群組條件依賴（例如：「套餐飲料」依賴「配餐」）
  const depGroup = (config.dependsOnGroup || '').trim();
  if (depGroup) {
    const selectedId = selectedSingleExtras[depGroup];
    if (!selectedId) return false;

    const matched = allRestaurantExtras.find(
      (e) => String(e.id) === String(selectedId),
    );

    if (
      Array.isArray(config.dependsOnValues) &&
      config.dependsOnValues.length > 0
    ) {
      if (!matched) return false;
      const allowedVals = new Set(
        config.dependsOnValues.map((v) => v.trim()).filter(Boolean),
      );
      if (allowedVals.size > 0 && !allowedVals.has(matched.name.trim())) {
        return false;
      }
    } else if (matched && matched.price === 0) {
      // 若上層選到 0 元「單點(不選配餐) / 不選 / 不加 / 無需」這類否定選項，視為未搭配，不展開下游依賴群組
      const optName = matched.name.trim();
      if (/^(?:單點\s*[（(]?\s*不[選加]|不[選加]|無(?:需|配餐)?$)/.test(optName)) {
        return false;
      }
    }
  }

  return true;
}

/**
 * 計算當前餐點可見的單選與複選規格群組（支援作用域、條件依賴與排序）
 */
export function resolveVisibleOptionGroups(params: {
  item: MenuItem | null | undefined;
  restaurant: Restaurant | null | undefined;
  availableExtras: { single: Record<string, Extra[]>; multiple: Extra[] };
  selectedSingleExtras: Record<string, string>;
  allRestaurantExtras: Extra[];
}): ResolvedOptionGroups {
  const {
    item,
    restaurant,
    availableExtras,
    selectedSingleExtras,
    allRestaurantExtras,
  } = params;

  const configs = restaurant?.optionGroupConfigs || {};

  const singleList: Array<ResolvedOptionGroup & { idx: number }> = [];
  Object.entries(availableExtras.single).forEach(([group, options], idx) => {
    if (options.length === 0) return;
    const config = configs[group] || {};
    if (
      isOptionGroupVisible({
        config,
        item,
        selectedSingleExtras,
        allRestaurantExtras,
      })
    ) {
      singleList.push({ group, options, config, idx });
    }
  });
  singleList.sort((a, b) => {
    const ao = typeof a.config.sortOrder === 'number' ? a.config.sortOrder : 9999;
    const bo = typeof b.config.sortOrder === 'number' ? b.config.sortOrder : 9999;
    return ao !== bo ? ao - bo : a.idx - b.idx;
  });

  // 將複選加點依 group 分組（向後相容：預設同屬「加點」或「加料」群組）
  const multiByGroup = new Map<string, Extra[]>();
  availableExtras.multiple.forEach((e) => {
    const g = (e.group || '加點').trim() || '加點';
    const arr = multiByGroup.get(g) || [];
    arr.push(e);
    multiByGroup.set(g, arr);
  });

  const multiList: Array<ResolvedOptionGroup & { idx: number }> = [];
  let mIdx = 0;
  multiByGroup.forEach((options, group) => {
    const config = configs[group] || {};
    if (
      isOptionGroupVisible({
        config,
        item,
        selectedSingleExtras,
        allRestaurantExtras,
      })
    ) {
      multiList.push({ group, options, config, idx: mIdx++ });
    }
  });
  multiList.sort((a, b) => {
    const ao = typeof a.config.sortOrder === 'number' ? a.config.sortOrder : 9999;
    const bo = typeof b.config.sortOrder === 'number' ? b.config.sortOrder : 9999;
    return ao !== bo ? ao - bo : a.idx - b.idx;
  });

  const visibleExtraIds = new Set<string>();
  const visibleSingleGroups = new Set<string>();
  singleList.forEach((g) => {
    visibleSingleGroups.add(g.group);
    g.options.forEach((o) => visibleExtraIds.add(String(o.id)));
  });
  multiList.forEach((g) => {
    g.options.forEach((o) => visibleExtraIds.add(String(o.id)));
  });

  return {
    single: singleList.map(({ group, options, config }) => ({
      group,
      options,
      config,
    })),
    multiple: multiList.map(({ group, options, config }) => ({
      group,
      options,
      config,
    })),
    visibleExtraIds,
    visibleSingleGroups,
  };
}

/**
 * 級聯清理：當上層群組取消或切換時，自動清除所有已不再可見的下游單選與複選項目，
 * 避免隱藏欄位仍殘留於狀態中造成幽靈加價。
 */
export function pruneHiddenOptionSelections(params: {
  item: MenuItem | null | undefined;
  restaurant: Restaurant | null | undefined;
  availableExtras: { single: Record<string, Extra[]>; multiple: Extra[] };
  selectedSingleExtras: Record<string, string>;
  selectedExtras: string[];
  allRestaurantExtras: Extra[];
}): {
  selectedSingleExtras: Record<string, string>;
  selectedExtras: string[];
} {
  const {
    item,
    restaurant,
    availableExtras,
    allRestaurantExtras,
  } = params;

  let curSingle = { ...params.selectedSingleExtras };
  let curMulti = [...params.selectedExtras];

  // 最多迭代 5 次收斂多層級聯依賴 (A -> B -> C)
  for (let pass = 0; pass < 5; pass++) {
    const resolved = resolveVisibleOptionGroups({
      item,
      restaurant,
      availableExtras,
      selectedSingleExtras: curSingle,
      allRestaurantExtras,
    });

    let changed = false;
    const nextSingle: Record<string, string> = {};
    Object.entries(curSingle).forEach(([group, eid]) => {
      if (
        eid &&
        resolved.visibleSingleGroups.has(group) &&
        resolved.visibleExtraIds.has(String(eid))
      ) {
        nextSingle[group] = eid;
      } else if (eid) {
        changed = true;
      }
    });

    const nextMulti = curMulti.filter((eid) =>
      resolved.visibleExtraIds.has(String(eid)),
    );
    if (nextMulti.length !== curMulti.length) {
      changed = true;
    }

    curSingle = nextSingle;
    curMulti = nextMulti;
    if (!changed) break;
  }

  return {
    selectedSingleExtras: curSingle,
    selectedExtras: curMulti,
  };
}

/**
 * 送單前驗證可見規格群組的必選與上限規則
 */
export function validateVisibleOptionGroups(params: {
  resolvedGroups: ResolvedOptionGroups;
  selectedSingleExtras: Record<string, string>;
  selectedExtras: string[];
}): { ok: true } | { ok: false; error: string } {
  const { resolvedGroups, selectedSingleExtras, selectedExtras } = params;
  const selectedMultiSet = new Set(selectedExtras.map(String));

  for (const g of resolvedGroups.single) {
    if (g.config.required) {
      const val = selectedSingleExtras[g.group];
      if (!val || !g.options.some((o) => String(o.id) === String(val))) {
        return { ok: false, error: `請先選擇必選項目「${g.group}」` };
      }
    }
  }

  for (const g of resolvedGroups.multiple) {
    const pickedInGroup = g.options.filter((o) =>
      selectedMultiSet.has(String(o.id)),
    );
    if (g.config.required && pickedInGroup.length === 0) {
      return { ok: false, error: `請至少選擇 1 項「${g.group}」` };
    }
    if (
      typeof g.config.maxSelect === 'number' &&
      g.config.maxSelect > 0 &&
      pickedInGroup.length > g.config.maxSelect
    ) {
      return {
        ok: false,
        error: `「${g.group}」最多只能選擇 ${g.config.maxSelect} 項`,
      };
    }
  }

  return { ok: true };
}

/**
 * 計算複選加點的總額（支援群組層級 freeSelectCount 與舊版品名 X選Y 免費折抵）
 */
export function calculateMultipleExtrasCost(params: {
  selectedExtras: string[];
  restaurantExtras: Extra[];
  optionGroupConfigs?: Record<string, OptionGroupConfig> | null;
  legacyItemFreeCount: number | null;
}): { total: number; names: string[]; freeIds: Set<string> } {
  const {
    selectedExtras,
    restaurantExtras,
    optionGroupConfigs,
    legacyItemFreeCount,
  } = params;

  const extraById = new Map(restaurantExtras.map((e) => [String(e.id), e]));
  const picked: Extra[] = [];
  const names: string[] = [];

  selectedExtras.forEach((eid) => {
    const e = extraById.get(String(eid));
    if (e) {
      picked.push(e);
      names.push(e.name);
    }
  });

  const configs = optionGroupConfigs || {};
  const hasGroupFreeRule = picked.some((e) => {
    const g = (e.group || '加點').trim() || '加點';
    const fc = configs[g]?.freeSelectCount;
    return typeof fc === 'number' && fc > 0;
  });

  const freeIds = new Set<string>();

  if (hasGroupFreeRule) {
    // 依群組各自折抵最貴的 N 項免費
    const byGroup = new Map<string, Extra[]>();
    picked.forEach((e) => {
      const g = (e.group || '加點').trim() || '加點';
      const arr = byGroup.get(g) || [];
      arr.push(e);
      byGroup.set(g, arr);
    });

    byGroup.forEach((list, group) => {
      const fc = configs[group]?.freeSelectCount || 0;
      if (fc > 0) {
        const sorted = [...list].sort((a, b) => b.price - a.price);
        for (let i = 0; i < Math.min(fc, sorted.length); i++) {
          freeIds.add(String(sorted[i].id));
        }
      }
    });
  } else if (legacyItemFreeCount !== null && legacyItemFreeCount > 0) {
    const sorted = [...picked].sort((a, b) => b.price - a.price);
    for (let i = 0; i < Math.min(legacyItemFreeCount, sorted.length); i++) {
      freeIds.add(String(sorted[i].id));
    }
  }

  let total = 0;
  picked.forEach((e) => {
    if (!freeIds.has(String(e.id))) {
      total += e.price;
    }
  });

  return { total, names, freeIds };
}
