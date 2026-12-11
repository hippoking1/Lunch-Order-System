import { SWEETNESS_OPTIONS, ICE_OPTIONS } from '../constants.ts';
import { dedupePortions } from './normalize.ts';
import type {
  CuratedCustomOptionGroup,
  CuratedMenuConfig,
  Extra,
  FrequentOrderEntry,
  LockRecord,
  MenuItem,
  Portion,
  Restaurant,
  SpecialPrice,
} from '../types';

export function getActiveCuratedMenu(
  locks: Record<string, LockRecord> | null | undefined,
  category: string,
  restaurantId: string,
): CuratedMenuConfig | null {
  if (!locks || !category || !restaurantId) return null;
  const lock = locks[category];
  if (!lock || lock.restaurantId !== restaurantId) return null;
  if (!lock.curatedMenu || lock.curatedMenu.enabled !== true) return null;
  return lock.curatedMenu;
}

export function parseItemFlavors(flavors?: string | null): string[] {
  if (!flavors) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of flavors.split(/[,，、|]/)) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

export function filterCuratedMenuItems(
  items: MenuItem[],
  curatedMenu: CuratedMenuConfig | null,
): MenuItem[] {
  if (!curatedMenu?.enabled) return items;
  const allowed = new Set((curatedMenu.allowedItemIds || []).map(String));
  return items.filter((item) => allowed.has(String(item.id)));
}

export function getEffectiveItemPortions(
  item: MenuItem | null | undefined,
  curatedMenu: CuratedMenuConfig | null,
): Portion[] {
  if (!item) return [];
  const all = dedupePortions(item.portions);
  if (!curatedMenu?.enabled || all.length === 0) return all;
  const rule = curatedMenu.itemRules?.[String(item.id)];
  if (!Array.isArray(rule?.allowedPortions) || rule.allowedPortions.length === 0) {
    return all;
  }
  const allowedSet = new Set(rule.allowedPortions.map((p) => p.trim()));
  const filtered = all.filter((p) => allowedSet.has(p.name));
  return filtered.length > 0 ? filtered : all;
}

export function getEffectiveItemFlavors(
  item: MenuItem | null | undefined,
  curatedMenu: CuratedMenuConfig | null,
): string[] {
  if (!item) return [];
  const all = parseItemFlavors(item.flavors);
  if (!curatedMenu?.enabled || all.length === 0) return all;
  const rule = curatedMenu.itemRules?.[String(item.id)];
  if (!Array.isArray(rule?.allowedFlavors) || rule.allowedFlavors.length === 0) {
    return all;
  }
  const allowedSet = new Set(rule.allowedFlavors.map((f) => f.trim()));
  const filtered = all.filter((f) => allowedSet.has(f));
  return filtered.length > 0 ? filtered : all;
}

export function getDisplayPriceForCuratedItem(
  item: MenuItem,
  curatedMenu: CuratedMenuConfig | null,
  specialPrices?: SpecialPrice[],
): {
  price: number;
  originalPrice?: number;
  specialLabel?: string;
  lockedPortionHint?: string;
} {
  const allPortions = dedupePortions(item.portions);
  const effectivePortions = getEffectiveItemPortions(item, curatedMenu);
  const firstPortion = effectivePortions[0];
  const basePrice = firstPortion ? firstPortion.price : item.price;

  let lockedPortionHint: string | undefined;
  if (
    curatedMenu?.enabled &&
    allPortions.length > 0 &&
    effectivePortions.length > 0 &&
    effectivePortions.length < allPortions.length
  ) {
    lockedPortionHint = effectivePortions.map((p) => p.name).join('/');
  }

  const sp = specialPrices?.find(
    (s) =>
      s.restaurantId === item.restaurantId &&
      String(s.itemId) === String(item.id) &&
      (!s.portionName || s.portionName === (firstPortion?.name || '')),
  );

  if (sp) {
    return {
      price: sp.specialPrice,
      originalPrice: sp.originalPrice || basePrice,
      specialLabel: sp.label || '特價',
      lockedPortionHint,
    };
  }

  return {
    price: basePrice,
    lockedPortionHint,
  };
}

export function filterCuratedExtras(
  restaurantExtras: Extra[],
  curatedMenu: CuratedMenuConfig | null,
): { single: Record<string, Extra[]>; multiple: Extra[] } {
  let list = restaurantExtras;
  if (curatedMenu?.enabled && Array.isArray(curatedMenu.allowedExtraIds)) {
    const allowedSet = new Set(curatedMenu.allowedExtraIds.map(String));
    list = restaurantExtras.filter((e) => allowedSet.has(String(e.id)));
  }

  const result: { single: Record<string, Extra[]>; multiple: Extra[] } = {
    single: {},
    multiple: [],
  };
  list.forEach((e) => {
    if (e.type === 'single') {
      if (!result.single[e.group]) result.single[e.group] = [];
      result.single[e.group].push(e);
    } else {
      result.multiple.push(e);
    }
  });
  return result;
}

export function getEffectiveDrinkOptions(
  restaurant: Restaurant | null | undefined,
  curatedMenu: CuratedMenuConfig | null,
): { sweetness: string[]; ice: string[] } {
  const baseSweetness: string[] =
    restaurant?.sweetnessOptions && restaurant.sweetnessOptions.length > 0
      ? [...restaurant.sweetnessOptions]
      : [...SWEETNESS_OPTIONS];
  const baseIce: string[] =
    restaurant?.iceOptions && restaurant.iceOptions.length > 0
      ? [...restaurant.iceOptions]
      : [...ICE_OPTIONS];

  if (!curatedMenu?.enabled) {
    return { sweetness: baseSweetness, ice: baseIce };
  }

  let sweetness = baseSweetness;
  if (
    Array.isArray(curatedMenu.allowedSweetness) &&
    curatedMenu.allowedSweetness.length > 0
  ) {
    const allowedSet = new Set(curatedMenu.allowedSweetness);
    const filtered = baseSweetness.filter((s) => allowedSet.has(s));
    sweetness = filtered.length > 0 ? filtered : [...curatedMenu.allowedSweetness];
  }

  let ice = baseIce;
  if (Array.isArray(curatedMenu.allowedIce) && curatedMenu.allowedIce.length > 0) {
    const allowedSet = new Set(curatedMenu.allowedIce);
    const filtered = baseIce.filter((i) => allowedSet.has(i));
    ice = filtered.length > 0 ? filtered : [...curatedMenu.allowedIce];
  }

  return { sweetness, ice };
}

export function filterFrequentOrdersForCuratedMenu(
  frequentOrders: FrequentOrderEntry[],
  restaurantItems: MenuItem[],
  curatedMenu: CuratedMenuConfig | null,
): FrequentOrderEntry[] {
  if (!curatedMenu?.enabled) return frequentOrders;
  const allowedIds = new Set((curatedMenu.allowedItemIds || []).map(String));
  return frequentOrders.filter((fo) => {
    const matched = restaurantItems.find(
      (i) => String(i.id) === String(fo.itemId) || i.name === fo.itemName,
    );
    return !!matched && allowedIds.has(String(matched.id));
  });
}

export function calculateCuratedOptionsResult(
  groups: CuratedCustomOptionGroup[] | null | undefined,
  selectedMap: Record<string, string[]> | null | undefined,
): { total: number; noteSegments: string[] } {
  if (!Array.isArray(groups) || groups.length === 0 || !selectedMap) {
    return { total: 0, noteSegments: [] };
  }

  let total = 0;
  const noteSegments: string[] = [];

  for (const group of groups) {
    const rawSelected = selectedMap[group.id];
    if (!Array.isArray(rawSelected) || rawSelected.length === 0) continue;

    const optionByName = new Map(group.options.map((o) => [o.name, o]));
    const validNames: string[] = [];
    for (const name of rawSelected) {
      const opt = optionByName.get(name);
      if (!opt || validNames.includes(name)) continue;
      validNames.push(name);
      total += Number(opt.price || 0);
      if (group.type === 'single') break;
    }

    if (validNames.length > 0) {
      noteSegments.push(`${group.name}:${validNames.join('、')}`);
    }
  }

  return { total, noteSegments };
}

export function sanitizeSelectionForCuratedMenu(params: {
  item: MenuItem | null;
  restaurant: Restaurant | null | undefined;
  restaurantExtras: Extra[];
  curatedMenu: CuratedMenuConfig | null;
  selectedPortion: string;
  selectedFlavors: string[];
  selectedExtras: string[];
  selectedSingleExtras: Record<string, string>;
  sweetness: string;
  ice: string;
  note: string;
  selectedCuratedOptions: Record<string, string[]>;
}): {
  itemStillAllowed: boolean;
  selectedPortion: string;
  selectedFlavors: string[];
  selectedExtras: string[];
  selectedSingleExtras: Record<string, string>;
  sweetness: string;
  ice: string;
  note: string;
  selectedCuratedOptions: Record<string, string[]>;
} {
  const {
    item,
    restaurant,
    restaurantExtras,
    curatedMenu,
    selectedPortion,
    selectedFlavors,
    selectedExtras,
    selectedSingleExtras,
    sweetness,
    ice,
    note,
    selectedCuratedOptions,
  } = params;

  if (!item || !curatedMenu?.enabled) {
    return {
      itemStillAllowed: true,
      selectedPortion,
      selectedFlavors,
      selectedExtras,
      selectedSingleExtras,
      sweetness,
      ice,
      note,
      selectedCuratedOptions: curatedMenu?.enabled ? selectedCuratedOptions : {},
    };
  }

  const allowedIds = new Set((curatedMenu.allowedItemIds || []).map(String));
  const itemStillAllowed = item.isCustom
    ? curatedMenu.allowCustomItem === true
    : allowedIds.has(String(item.id));

  if (!itemStillAllowed) {
    return {
      itemStillAllowed: false,
      selectedPortion: '',
      selectedFlavors: [],
      selectedExtras: [],
      selectedSingleExtras: {},
      sweetness,
      ice,
      note: '',
      selectedCuratedOptions: {},
    };
  }

  const effPortions = getEffectiveItemPortions(item, curatedMenu);
  const nextPortion =
    effPortions.length > 0
      ? effPortions.some((p) => p.name === selectedPortion)
        ? selectedPortion
        : effPortions[0].name
      : '';

  const effFlavors = getEffectiveItemFlavors(item, curatedMenu);
  let nextFlavors = selectedFlavors.filter((f) => effFlavors.includes(f));
  if (effFlavors.length > 0 && nextFlavors.length === 0) {
    nextFlavors = [effFlavors[0]];
  }

  const filteredExtras = filterCuratedExtras(restaurantExtras, curatedMenu);
  const allowedMultiIds = new Set(filteredExtras.multiple.map((e) => String(e.id)));
  const nextExtras = selectedExtras.filter((id) => allowedMultiIds.has(String(id)));

  const nextSingleExtras: Record<string, string> = {};
  Object.entries(selectedSingleExtras).forEach(([group, eid]) => {
    const groupList = filteredExtras.single[group];
    if (eid && groupList?.some((e) => String(e.id) === String(eid))) {
      nextSingleExtras[group] = eid;
    }
  });

  const drinkOpts = getEffectiveDrinkOptions(restaurant, curatedMenu);
  const nextSweetness = drinkOpts.sweetness.includes(sweetness)
    ? sweetness
    : drinkOpts.sweetness.includes('正常')
      ? '正常'
      : drinkOpts.sweetness[0] || sweetness;
  const nextIce = drinkOpts.ice.includes(ice)
    ? ice
    : drinkOpts.ice.includes('正常')
      ? '正常'
      : drinkOpts.ice[0] || ice;

  const nextNote = curatedMenu.allowNote ? note : '';

  const nextCuratedOptions: Record<string, string[]> = {};
  for (const group of curatedMenu.customOptionGroups || []) {
    const prev = selectedCuratedOptions[group.id] || [];
    const validNames = new Set(group.options.map((o) => o.name));
    const kept = prev.filter((n) => validNames.has(n));
    if (kept.length > 0) {
      nextCuratedOptions[group.id] = group.type === 'single' ? [kept[0]] : kept;
    }
  }

  return {
    itemStillAllowed: true,
    selectedPortion: nextPortion,
    selectedFlavors: nextFlavors,
    selectedExtras: nextExtras,
    selectedSingleExtras: nextSingleExtras,
    sweetness: nextSweetness,
    ice: nextIce,
    note: nextNote,
    selectedCuratedOptions: nextCuratedOptions,
  };
}

export function validateCuratedOrderSubmission(params: {
  item: MenuItem;
  restaurant: Restaurant | null | undefined;
  restaurantExtras: Extra[];
  curatedMenu: CuratedMenuConfig | null;
  isDrink: boolean;
  selectedPortion: string;
  selectedFlavors: string[];
  selectedExtras: string[];
  selectedSingleExtras: Record<string, string>;
  sweetness: string;
  ice: string;
  selectedCuratedOptions: Record<string, string[]>;
}): { ok: true } | { ok: false; error: string } {
  const {
    item,
    restaurant,
    restaurantExtras,
    curatedMenu,
    isDrink,
    selectedPortion,
    selectedFlavors,
    selectedExtras,
    selectedSingleExtras,
    sweetness,
    ice,
    selectedCuratedOptions,
  } = params;

  if (!curatedMenu?.enabled) return { ok: true };

  if (item.isCustom) {
    if (!curatedMenu.allowCustomItem) {
      return { ok: false, error: '目前為特製菜單模式，未開放自行輸入餐點' };
    }
  } else {
    const allowedIds = new Set((curatedMenu.allowedItemIds || []).map(String));
    if (!allowedIds.has(String(item.id))) {
      return { ok: false, error: '此餐點不在今日特製菜單開放範圍內' };
    }
  }

  const effPortions = getEffectiveItemPortions(item, curatedMenu);
  if (
    effPortions.length > 0 &&
    selectedPortion &&
    !effPortions.some((p) => p.name === selectedPortion)
  ) {
    return {
      ok: false,
      error: `份量「${selectedPortion}」未在此特製菜單開放範圍內`,
    };
  }

  const effFlavors = getEffectiveItemFlavors(item, curatedMenu);
  if (
    effFlavors.length > 0 &&
    selectedFlavors.some((f) => !effFlavors.includes(f))
  ) {
    return { ok: false, error: '所選口味未在此特製菜單開放範圍內' };
  }

  if (Array.isArray(curatedMenu.allowedExtraIds)) {
    const allowedExtrasSet = new Set(curatedMenu.allowedExtraIds.map(String));
    const restExtraIds = new Set(restaurantExtras.map((e) => String(e.id)));
    for (const eid of selectedExtras) {
      if (restExtraIds.has(String(eid)) && !allowedExtrasSet.has(String(eid))) {
        return { ok: false, error: '所選加點項目未在此特製菜單開放範圍內' };
      }
    }
    for (const eid of Object.values(selectedSingleExtras)) {
      if (
        eid &&
        restExtraIds.has(String(eid)) &&
        !allowedExtrasSet.has(String(eid))
      ) {
        return { ok: false, error: '所選單選配餐未在此特製菜單開放範圍內' };
      }
    }
  }

  if (isDrink) {
    const drinkOpts = getEffectiveDrinkOptions(restaurant, curatedMenu);
    if (sweetness && !drinkOpts.sweetness.includes(sweetness)) {
      return { ok: false, error: `甜度「${sweetness}」未在此特製菜單開放範圍內` };
    }
    if (ice && !drinkOpts.ice.includes(ice)) {
      return { ok: false, error: `冰塊「${ice}」未在此特製菜單開放範圍內` };
    }
  }

  for (const group of curatedMenu.customOptionGroups || []) {
    if (!group.required) continue;
    const picked = selectedCuratedOptions?.[group.id] || [];
    const validSet = new Set(group.options.map((o) => o.name));
    const hasValid = picked.some((name) => validSet.has(name));
    if (!hasValid) {
      return { ok: false, error: `請先選擇必選項目「${group.name}」` };
    }
  }

  return { ok: true };
}
