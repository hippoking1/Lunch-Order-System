import { useEffect, useId, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import {
  Bookmark,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  ListChecks,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useStore, isDrinkItem } from '../../store';
import { useToast } from '../../hooks/useToast';
import { CATEGORIES, SWEETNESS_OPTIONS, ICE_OPTIONS } from '../../constants';
import { getTodayDateString } from '../../services/firestoreApi';
import { dedupePortions } from '../../utils/normalize';
import {
  parseItemFlavors,
  isoToDateTimeLocalInput,
  dateTimeLocalInputToIso,
  formatDateWithWeekday,
} from '../../utils/curatedMenu';
import type {
  Category,
  CuratedCustomOptionGroup,
  CuratedItemRule,
  CuratedMenuConfig,
  CuratedMenuPreset,
  Extra,
  MenuItem,
} from '../../types';

interface CuratedMenuEditorModalProps {
  open: boolean;
  onClose: () => void;
  category: string;
  restaurantId: string;
  /** 目標訂餐日（預設為目前 store.date；預約模式可自由調整） */
  targetDate?: string;
  /** 是否允許在彈窗內切換目標訂餐日、分類與餐廳（預約建立模式） */
  allowPickTarget?: boolean;
}

type ExtrasMode = 'all' | 'none' | 'custom';

function shiftDateString(dateStr: string, deltaDays: number): string {
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateStr;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  d.setDate(d.getDate() + deltaDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function buildInitialDraft(
  existing: CuratedMenuConfig | null | undefined,
  baseSweetness: string[],
  baseIce: string[],
) {
  const allowedIds = new Set((existing?.allowedItemIds || []).map(String));
  const itemRules: Record<string, CuratedItemRule> = {};
  if (existing?.itemRules) {
    Object.entries(existing.itemRules).forEach(([k, v]) => {
      itemRules[k] = {
        ...(v.allowedPortions ? { allowedPortions: [...v.allowedPortions] } : {}),
        ...(v.allowedFlavors ? { allowedFlavors: [...v.allowedFlavors] } : {}),
      };
    });
  }

  let extrasMode: ExtrasMode = 'all';
  let selectedExtraIds = new Set<string>();
  if (existing && Array.isArray(existing.allowedExtraIds)) {
    if (existing.allowedExtraIds.length === 0) {
      extrasMode = 'none';
    } else {
      extrasMode = 'custom';
      selectedExtraIds = new Set(existing.allowedExtraIds.map(String));
    }
  }

  const selectedSweetness = new Set<string>(
    existing?.allowedSweetness && existing.allowedSweetness.length > 0
      ? existing.allowedSweetness
      : baseSweetness,
  );
  const selectedIce = new Set<string>(
    existing?.allowedIce && existing.allowedIce.length > 0
      ? existing.allowedIce
      : baseIce,
  );

  const customOptionGroups: CuratedCustomOptionGroup[] = (
    existing?.customOptionGroups || []
  ).map((g) => ({
    ...g,
    options: g.options.map((o) => ({ ...o })),
  }));

  const startLocal = isoToDateTimeLocalInput(existing?.orderStartAt);
  const endLocal = isoToDateTimeLocalInput(existing?.orderEndAt);

  return {
    title: existing?.title || '',
    announcement: existing?.announcement || '',
    useTimeWindow: Boolean(startLocal || endLocal),
    orderStartLocal: startLocal,
    orderEndLocal: endLocal,
    selectedItemIds: allowedIds,
    itemRules,
    extrasMode,
    selectedExtraIds,
    selectedSweetness,
    selectedIce,
    allowCustomItem: existing?.allowCustomItem ?? false,
    allowNote: existing?.allowNote ?? true,
    customOptionGroups,
    presetName: existing?.presetName || '',
  };
}

export default function CuratedMenuEditorModal(
  props: CuratedMenuEditorModalProps,
) {
  if (!props.open) return null;
  return <CuratedMenuEditorModalContent {...props} />;
}

function CuratedMenuEditorModalContent({
  onClose,
  category: initialCategory,
  restaurantId: initialRestaurantId,
  targetDate: initialTargetDate,
  allowPickTarget = false,
}: CuratedMenuEditorModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const todayStr = useMemo(() => getTodayDateString(), []);
  const storeDate = useStore((s) => s.date);
  const menuPayload = useStore((s) => s.menuPayload);
  const locks = useStore((s) => s.locks);
  const scheduledCuratedMenus = useStore((s) => s.scheduledCuratedMenus);
  const curatedPresetsMap = useStore((s) => s.curatedPresets);
  const updateCategoryCuratedMenu = useStore((s) => s.updateCategoryCuratedMenu);
  const deleteScheduledCuratedMenu = useStore(
    (s) => s.deleteScheduledCuratedMenu,
  );
  const fetchCuratedPresets = useStore((s) => s.fetchCuratedPresets);
  const saveCuratedPreset = useStore((s) => s.saveCuratedPreset);
  const deleteCuratedPreset = useStore((s) => s.deleteCuratedPreset);
  const addToast = useToast((s) => s.addToast);

  const [targetDate, setTargetDate] = useState(
    () => initialTargetDate || storeDate || todayStr,
  );
  const [category, setCategory] = useState<string>(
    () => initialCategory || '正餐',
  );

  const restaurantsInCategory = useMemo(
    () =>
      (menuPayload?.restaurants || []).filter((r) => r.category === category),
    [menuPayload, category],
  );

  const [restaurantId, setRestaurantId] = useState<string>(() => {
    if (initialRestaurantId) return initialRestaurantId;
    const first = (menuPayload?.restaurants || []).find(
      (r) => r.category === (initialCategory || '正餐'),
    );
    return first?.id || '';
  });

  const restaurant = useMemo(
    () => menuPayload?.restaurants.find((r) => r.id === restaurantId) || null,
    [menuPayload, restaurantId],
  );

  const restaurantItems = useMemo(
    () =>
      (menuPayload?.items || []).filter((i) => i.restaurantId === restaurantId),
    [menuPayload, restaurantId],
  );

  const restaurantExtras = useMemo(
    () =>
      (menuPayload?.extras || []).filter((e) => e.restaurantId === restaurantId),
    [menuPayload, restaurantId],
  );

  const groupedExtras = useMemo(() => {
    const single: Record<string, Extra[]> = {};
    const multiple: Extra[] = [];
    restaurantExtras.forEach((e) => {
      if (e.type === 'single') {
        if (!single[e.group]) single[e.group] = [];
        single[e.group].push(e);
      } else {
        multiple.push(e);
      }
    });
    return { single, multiple };
  }, [restaurantExtras]);

  const baseSweetness = useMemo(
    () =>
      restaurant?.sweetnessOptions && restaurant.sweetnessOptions.length > 0
        ? [...restaurant.sweetnessOptions]
        : [...SWEETNESS_OPTIONS],
    [restaurant],
  );

  const baseIce = useMemo(
    () =>
      restaurant?.iceOptions && restaurant.iceOptions.length > 0
        ? [...restaurant.iceOptions]
        : [...ICE_OPTIONS],
    [restaurant],
  );

  // 尋找該 (targetDate, category, restaurantId) 是否已有特製菜單設定
  const existingCurated = useMemo(() => {
    if (targetDate === storeDate) {
      const lock = locks?.[category];
      if (lock && lock.restaurantId === restaurantId && lock.curatedMenu?.enabled) {
        return lock.curatedMenu;
      }
    }
    const sched = scheduledCuratedMenus.find(
      (s) =>
        s.date === targetDate &&
        s.category === category &&
        s.restaurantId === restaurantId,
    );
    return sched?.curatedMenu || null;
  }, [locks, scheduledCuratedMenus, targetDate, storeDate, category, restaurantId]);

  const presets = curatedPresetsMap[restaurantId] || [];

  const initialDraft = useMemo(
    () => buildInitialDraft(existingCurated, baseSweetness, baseIce),
    // 只在掛載時計算初始草稿，避免遠端 onSnapshot 更新蓋掉編輯中的內容
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Draft form state
  const [title, setTitle] = useState(initialDraft.title);
  const [announcement, setAnnouncement] = useState(initialDraft.announcement);
  const [useTimeWindow, setUseTimeWindow] = useState(
    () => initialDraft.useTimeWindow || (allowPickTarget && targetDate > todayStr),
  );
  const [orderStartLocal, setOrderStartLocal] = useState(
    initialDraft.orderStartLocal,
  );
  const [orderEndLocal, setOrderEndLocal] = useState(initialDraft.orderEndLocal);
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(
    () => initialDraft.selectedItemIds,
  );
  const [itemRules, setItemRules] = useState<Record<string, CuratedItemRule>>(
    () => initialDraft.itemRules,
  );
  const [expandedItemIds, setExpandedItemIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [extrasMode, setExtrasMode] = useState<ExtrasMode>(
    initialDraft.extrasMode,
  );
  const [selectedExtraIds, setSelectedExtraIds] = useState<Set<string>>(
    () => initialDraft.selectedExtraIds,
  );
  const [selectedSweetness, setSelectedSweetness] = useState<Set<string>>(
    () => initialDraft.selectedSweetness,
  );
  const [selectedIce, setSelectedIce] = useState<Set<string>>(
    () => initialDraft.selectedIce,
  );
  const [allowCustomItem, setAllowCustomItem] = useState(
    initialDraft.allowCustomItem,
  );
  const [allowNote, setAllowNote] = useState(initialDraft.allowNote);
  const [customOptionGroups, setCustomOptionGroups] = useState<
    CuratedCustomOptionGroup[]
  >(() => initialDraft.customOptionGroups);
  const [appliedPresetName, setAppliedPresetName] = useState(
    initialDraft.presetName,
  );

  // UI helpers
  const [itemSearch, setItemSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [presetsLoading, setPresetsLoading] = useState(true);
  const [presetsError, setPresetsError] = useState('');
  const [showSavePreset, setShowSavePreset] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [optionDrafts, setOptionDrafts] = useState<
    Record<string, { name: string; price: string }>
  >({});

  // 當在預約建立模式切換餐廳時，重置勾選品項與載入新餐廳範本
  const handleSelectTargetRestaurant = (nextRestId: string) => {
    setRestaurantId(nextRestId);
    const nextRest = menuPayload?.restaurants.find((r) => r.id === nextRestId);
    const nextSweet =
      nextRest?.sweetnessOptions && nextRest.sweetnessOptions.length > 0
        ? [...nextRest.sweetnessOptions]
        : [...SWEETNESS_OPTIONS];
    const nextIce =
      nextRest?.iceOptions && nextRest.iceOptions.length > 0
        ? [...nextRest.iceOptions]
        : [...ICE_OPTIONS];
    const matchedSched = scheduledCuratedMenus.find(
      (s) =>
        s.date === targetDate &&
        s.category === category &&
        s.restaurantId === nextRestId,
    );
    const draft = buildInitialDraft(
      matchedSched?.curatedMenu || null,
      nextSweet,
      nextIce,
    );
    setSelectedItemIds(draft.selectedItemIds);
    setItemRules(draft.itemRules);
    setExtrasMode(draft.extrasMode);
    setSelectedExtraIds(draft.selectedExtraIds);
    setSelectedSweetness(draft.selectedSweetness);
    setSelectedIce(draft.selectedIce);
    setExpandedItemIds(new Set());
    setAppliedPresetName(draft.presetName);
    if (matchedSched?.curatedMenu) {
      setTitle(draft.title);
      setAnnouncement(draft.announcement);
      setUseTimeWindow(draft.useTimeWindow);
      setOrderStartLocal(draft.orderStartLocal);
      setOrderEndLocal(draft.orderEndLocal);
      setAllowCustomItem(draft.allowCustomItem);
      setAllowNote(draft.allowNote);
      setCustomOptionGroups(draft.customOptionGroups);
    }
  };

  const handleSelectTargetCategory = (nextCat: Category) => {
    setCategory(nextCat);
    const firstRest = (menuPayload?.restaurants || []).find(
      (r) => r.category === nextCat,
    );
    handleSelectTargetRestaurant(firstRest?.id || '');
  };

  // Fetch presets whenever restaurantId changes
  useEffect(() => {
    if (!restaurantId) return;
    let active = true;
    fetchCuratedPresets(restaurantId).then((res) => {
      if (!active) return;
      setPresetsLoading(false);
      if (!res.ok && res.error) {
        setPresetsError(res.error);
      } else {
        setPresetsError('');
      }
    });
    return () => {
      active = false;
    };
  }, [restaurantId, fetchCuratedPresets]);

  // Open native <dialog> on mount
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    return () => {
      if (dialog?.open) {
        dialog.close();
      }
    };
  }, []);

  const groupedItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    const map: Record<string, MenuItem[]> = {};
    restaurantItems.forEach((item) => {
      if (q && !item.name.toLowerCase().includes(q)) return;
      const sub = item.subCategory || '其他';
      if (!map[sub]) map[sub] = [];
      map[sub].push(item);
    });
    return map;
  }, [restaurantItems, itemSearch]);

  const hasDrinkEligibleItem = useMemo(() => {
    if (restaurant?.category === '飲料') return true;
    return restaurantItems.some(
      (i) =>
        selectedItemIds.has(String(i.id)) &&
        isDrinkItem(i, restaurant, category),
    );
  }, [restaurant, restaurantItems, selectedItemIds, category]);

  const toggleItem = (itemId: string) => {
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const toggleSubCategory = (items: MenuItem[]) => {
    const ids = items.map((i) => String(i.id));
    const allSelected = ids.every((id) => selectedItemIds.has(id));
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (allSelected) ids.forEach((id) => next.delete(id));
      else ids.forEach((id) => next.add(id));
      return next;
    });
  };

  const toggleExpandItem = (itemId: string) => {
    setExpandedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const toggleItemPortion = (item: MenuItem, portionName: string) => {
    const allPortions = dedupePortions(item.portions).map((p) => p.name);
    if (allPortions.length <= 1) return;
    setItemRules((prev) => {
      const currentRule = prev[item.id] || {};
      const currentAllowed = currentRule.allowedPortions
        ? [...currentRule.allowedPortions]
        : [...allPortions];

      const exists = currentAllowed.includes(portionName);
      let nextAllowed: string[];
      if (exists) {
        if (currentAllowed.length <= 1) return prev;
        nextAllowed = currentAllowed.filter((n) => n !== portionName);
      } else {
        nextAllowed = allPortions.filter(
          (n) => currentAllowed.includes(n) || n === portionName,
        );
      }

      const nextRule: CuratedItemRule = { ...currentRule };
      if (nextAllowed.length >= allPortions.length) {
        delete nextRule.allowedPortions;
      } else {
        nextRule.allowedPortions = nextAllowed;
      }

      const nextMap = { ...prev };
      if (!nextRule.allowedPortions && !nextRule.allowedFlavors) {
        delete nextMap[item.id];
      } else {
        nextMap[item.id] = nextRule;
      }
      return nextMap;
    });
  };

  const toggleItemFlavor = (item: MenuItem, flavorName: string) => {
    const allFlavors = parseItemFlavors(item.flavors);
    if (allFlavors.length <= 1) return;
    setItemRules((prev) => {
      const currentRule = prev[item.id] || {};
      const currentAllowed = currentRule.allowedFlavors
        ? [...currentRule.allowedFlavors]
        : [...allFlavors];

      const exists = currentAllowed.includes(flavorName);
      let nextAllowed: string[];
      if (exists) {
        if (currentAllowed.length <= 1) return prev;
        nextAllowed = currentAllowed.filter((n) => n !== flavorName);
      } else {
        nextAllowed = allFlavors.filter(
          (n) => currentAllowed.includes(n) || n === flavorName,
        );
      }

      const nextRule: CuratedItemRule = { ...currentRule };
      if (nextAllowed.length >= allFlavors.length) {
        delete nextRule.allowedFlavors;
      } else {
        nextRule.allowedFlavors = nextAllowed;
      }

      const nextMap = { ...prev };
      if (!nextRule.allowedPortions && !nextRule.allowedFlavors) {
        delete nextMap[item.id];
      } else {
        nextMap[item.id] = nextRule;
      }
      return nextMap;
    });
  };

  const toggleExtraId = (eid: string) => {
    setSelectedExtraIds((prev) => {
      const next = new Set(prev);
      if (next.has(eid)) next.delete(eid);
      else next.add(eid);
      return next;
    });
  };

  const toggleDrinkOption = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    val: string,
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(val)) {
        if (next.size <= 1) return prev;
        next.delete(val);
      } else {
        next.add(val);
      }
      return next;
    });
  };

  const addCustomGroup = () => {
    const id = 'cg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    setCustomOptionGroups((prev) => [
      ...prev,
      { id, name: '', type: 'single', required: false, options: [] },
    ]);
  };

  const updateCustomGroup = (
    id: string,
    patch: Partial<CuratedCustomOptionGroup>,
  ) => {
    setCustomOptionGroups((prev) =>
      prev.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    );
  };

  const removeCustomGroup = (id: string) => {
    setCustomOptionGroups((prev) => prev.filter((g) => g.id !== id));
  };

  const addOptionToGroup = (groupId: string) => {
    const draft = optionDrafts[groupId] || { name: '', price: '' };
    const rawName = draft.name.trim();
    if (!rawName) return;
    const parsedPrice = draft.price.trim() === '' ? 0 : Number(draft.price);
    const price = Number.isNaN(parsedPrice) || parsedPrice < 0 ? 0 : parsedPrice;

    const parts = rawName
      .split(/[,，、]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;

    setCustomOptionGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        const existingNames = new Set(g.options.map((o) => o.name));
        const additions = parts
          .filter((name) => !existingNames.has(name))
          .map((name) => (price > 0 ? { name, price } : { name }));
        return { ...g, options: [...g.options, ...additions] };
      }),
    );

    setOptionDrafts((prev) => ({
      ...prev,
      [groupId]: { name: '', price: '' },
    }));
  };

  const removeOptionFromGroup = (groupId: string, optName: string) => {
    setCustomOptionGroups((prev) =>
      prev.map((g) =>
        g.id === groupId
          ? { ...g, options: g.options.filter((o) => o.name !== optName) }
          : g,
      ),
    );
  };

  const applyQuickWindowPreset = (
    presetType: 'prevDay17' | 'targetDay1030' | 'plus2Hours',
  ) => {
    setUseTimeWindow(true);
    const nowIso = new Date().toISOString();
    const nowLocal = isoToDateTimeLocalInput(nowIso);
    if (presetType === 'prevDay17') {
      const prevDay = shiftDateString(targetDate, -1);
      setOrderStartLocal(nowLocal);
      setOrderEndLocal(`${prevDay}T17:00`);
    } else if (presetType === 'targetDay1030') {
      setOrderStartLocal(nowLocal);
      setOrderEndLocal(`${targetDate}T10:30`);
    } else {
      const twoHoursLater = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
      setOrderStartLocal(nowLocal);
      setOrderEndLocal(isoToDateTimeLocalInput(twoHoursLater));
    }
  };

  const buildConfigPayload = (): CuratedMenuConfig | null => {
    if (!restaurantId) {
      addToast('error', '請先選擇餐廳');
      return null;
    }
    const validItemIdSet = new Set(restaurantItems.map((i) => String(i.id)));
    const allowedItemIds = Array.from(selectedItemIds).filter((id) =>
      validItemIdSet.has(id),
    );
    if (allowedItemIds.length === 0) {
      addToast('error', '請至少勾選 1 項開放餐點');
      return null;
    }

    // 驗證時間區間
    let orderStartAt: string | undefined;
    let orderEndAt: string | undefined;
    if (useTimeWindow) {
      const sIso = dateTimeLocalInputToIso(orderStartLocal);
      const eIso = dateTimeLocalInputToIso(orderEndLocal);
      if (!sIso && !eIso) {
        addToast('error', '已開啟訂餐時間區間，請至少設定開始時間或截止時間');
        return null;
      }
      if (sIso && eIso && Date.parse(eIso) <= Date.parse(sIso)) {
        addToast('error', '截止時間必須晚於開放開始時間');
        return null;
      }
      if (sIso) orderStartAt = sIso;
      if (eIso) orderEndAt = eIso;
    }

    const cleanedRules: Record<string, CuratedItemRule> = {};
    for (const id of allowedItemIds) {
      const rule = itemRules[id];
      if (
        rule &&
        ((rule.allowedPortions && rule.allowedPortions.length > 0) ||
          (rule.allowedFlavors && rule.allowedFlavors.length > 0))
      ) {
        cleanedRules[id] = rule;
      }
    }

    let allowedExtraIds: string[] | undefined = undefined;
    if (restaurantExtras.length > 0) {
      if (extrasMode === 'none') {
        allowedExtraIds = [];
      } else if (extrasMode === 'custom') {
        allowedExtraIds = Array.from(selectedExtraIds);
      }
    }

    let allowedSweetness: string[] | undefined = undefined;
    let allowedIce: string[] | undefined = undefined;
    if (hasDrinkEligibleItem) {
      const sweetArr = baseSweetness.filter((s) => selectedSweetness.has(s));
      if (sweetArr.length > 0 && sweetArr.length < baseSweetness.length) {
        allowedSweetness = sweetArr;
      }
      const iceArr = baseIce.filter((i) => selectedIce.has(i));
      if (iceArr.length > 0 && iceArr.length < baseIce.length) {
        allowedIce = iceArr;
      }
    }

    const cleanedGroups: CuratedCustomOptionGroup[] = [];
    for (const g of customOptionGroups) {
      const cleanName = g.name.trim();
      if (!cleanName && g.options.length === 0) continue;
      if (!cleanName) {
        addToast('error', '尚有臨時特製選項群組未填寫名稱');
        return null;
      }
      if (g.options.length === 0) {
        addToast('error', `特製選項「${cleanName}」至少需要 1 個選項`);
        return null;
      }
      cleanedGroups.push({
        id: g.id,
        name: cleanName,
        type: g.type,
        required: Boolean(g.required),
        options: g.options.map((o) =>
          o.price && o.price > 0
            ? { name: o.name, price: Number(o.price) }
            : { name: o.name },
        ),
      });
    }

    const config: CuratedMenuConfig = {
      enabled: true,
      allowedItemIds,
      allowCustomItem,
      allowNote,
    };
    if (title.trim()) config.title = title.trim();
    if (announcement.trim()) config.announcement = announcement.trim();
    if (orderStartAt) config.orderStartAt = orderStartAt;
    if (orderEndAt) config.orderEndAt = orderEndAt;
    if (Object.keys(cleanedRules).length > 0) config.itemRules = cleanedRules;
    if (allowedExtraIds !== undefined) config.allowedExtraIds = allowedExtraIds;
    if (allowedSweetness) config.allowedSweetness = allowedSweetness;
    if (allowedIce) config.allowedIce = allowedIce;
    if (cleanedGroups.length > 0) config.customOptionGroups = cleanedGroups;
    if (appliedPresetName) config.presetName = appliedPresetName;

    return config;
  };

  const handleApply = async () => {
    const config = buildConfigPayload();
    if (!config) return;
    setSaving(true);
    const res = await updateCategoryCuratedMenu(
      category,
      restaurantId,
      config,
      targetDate,
    );
    setSaving(false);
    if (res.ok) {
      const dateTag =
        targetDate !== todayStr ? `（目標訂餐日 ${formatDateWithWeekday(targetDate)}）` : '';
      addToast(
        'success',
        `已啟用特製菜單${dateTag}，開放 ${config.allowedItemIds.length} 項餐點`,
      );
      onClose();
    } else {
      addToast('error', res.error || '套用特製菜單失敗');
    }
  };

  const handleRestoreFullMenu = async () => {
    setSaving(true);
    const res = await updateCategoryCuratedMenu(
      category,
      restaurantId,
      null,
      targetDate,
    );
    setSaving(false);
    if (res.ok) {
      addToast('success', '已恢復此餐廳完整菜單（仍維持餐廳鎖定）');
      onClose();
    } else {
      addToast('error', res.error || '恢復完整菜單失敗');
    }
  };

  const handleCancelScheduledLock = async () => {
    setSaving(true);
    const res = await deleteScheduledCuratedMenu(targetDate, category);
    setSaving(false);
    if (res.ok) {
      addToast('success', `已取消 ${formatDateWithWeekday(targetDate)}「${category}」預約特製菜單`);
      onClose();
    } else {
      addToast('error', res.error || '取消預約失敗');
    }
  };

  const handleApplyPreset = (preset: CuratedMenuPreset) => {
    const hydrated = buildInitialDraft(
      { ...preset.config, enabled: true, presetName: preset.name },
      baseSweetness,
      baseIce,
    );
    setTitle(hydrated.title);
    setAnnouncement(hydrated.announcement);
    setSelectedItemIds(hydrated.selectedItemIds);
    setItemRules(hydrated.itemRules);
    setExtrasMode(hydrated.extrasMode);
    setSelectedExtraIds(hydrated.selectedExtraIds);
    setSelectedSweetness(hydrated.selectedSweetness);
    setSelectedIce(hydrated.selectedIce);
    setAllowCustomItem(hydrated.allowCustomItem);
    setAllowNote(hydrated.allowNote);
    setCustomOptionGroups(hydrated.customOptionGroups);
    setAppliedPresetName(preset.name);
    addToast('info', `已載入範本「${preset.name}」，確認時間與品項後點擊套用即可`);
  };

  const handleSavePreset = async () => {
    const name = newPresetName.trim();
    if (!name) {
      addToast('error', '請輸入範本名稱');
      return;
    }
    const config = buildConfigPayload();
    if (!config) return;
    // 範本不保存一次性日期時間區間，避免日後套用時直接顯示已截止
    const {
      updatedBy: _u,
      updatedAt: _t,
      presetName: _p,
      orderStartAt: _s,
      orderEndAt: _e,
      ...presetConfig
    } = config;
    void _u;
    void _t;
    void _p;
    void _s;
    void _e;

    setSavingPreset(true);
    const res = await saveCuratedPreset({
      restaurantId,
      name,
      config: presetConfig,
    });
    setSavingPreset(false);
    if (res.ok) {
      addToast('success', `已儲存範本「${name}」（時間區間不寫入範本）`);
      setAppliedPresetName(name);
      setNewPresetName('');
      setShowSavePreset(false);
    } else {
      addToast('error', res.error || '儲存範本失敗');
    }
  };

  const handleDeletePreset = async (preset: CuratedMenuPreset) => {
    const res = await deleteCuratedPreset(restaurantId, preset.id);
    if (res.ok) {
      addToast('success', `已刪除範本「${preset.name}」`);
    } else {
      addToast('error', res.error || '刪除範本失敗');
    }
  };

  const selectedCount = selectedItemIds.size;
  const totalCount = restaurantItems.length;
  const isFutureTarget = targetDate > todayStr;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="native-modal curated-editor-modal"
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="curated-editor-shell">
        {/* Header */}
        <div className="curated-editor-header">
          <div style={{ minWidth: 0 }}>
            <h2 id={titleId} className="modal-title flex items-center gap-2">
              <SlidersHorizontal size={18} strokeWidth={1.75} style={{ color: 'var(--primary)' }} />
              {allowPickTarget ? '建立預約／限時特製菜單' : '設定特製菜單'}
            </h2>
            <p className="caption modal-subtitle">
              {restaurant?.name || '請選擇餐廳'}（{category}）· 目標訂餐日{' '}
              <span className="mono">{formatDateWithWeekday(targetDate)}</span>
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="關閉視窗"
            onClick={onClose}
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="curated-editor-body">
          {/* 0. Target Date / Category / Restaurant Picker (when creating scheduled menu) */}
          {allowPickTarget && (
            <section className="curated-section">
              <div className="caption mb-2 font-semibold" style={{ color: 'var(--text-primary)' }}>
                預約目標設定（目標日訂餐彙總與日常午餐完全獨立）
              </div>
              <div className="flex gap-2 flex-wrap">
                <div style={{ flex: '1 1 150px' }}>
                  <label className="label mb-1" style={{ display: 'block' }}>
                    預計訂餐／叫餐日 *
                  </label>
                  <input
                    type="date"
                    min={todayStr}
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value || todayStr)}
                    className="mono"
                  />
                </div>
                <div style={{ flex: '0 0 110px' }}>
                  <label className="label mb-1" style={{ display: 'block' }}>
                    分類 *
                  </label>
                  <select
                    value={category}
                    onChange={(e) =>
                      handleSelectTargetCategory(e.target.value as Category)
                    }
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ flex: '2 1 180px' }}>
                  <label className="label mb-1" style={{ display: 'block' }}>
                    指定餐廳 *
                  </label>
                  <select
                    value={restaurantId}
                    onChange={(e) => handleSelectTargetRestaurant(e.target.value)}
                  >
                    {restaurantsInCategory.length === 0 && (
                      <option value="">此分類尚無上架餐廳</option>
                    )}
                    {restaurantsInCategory.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {isFutureTarget && (
                <div className="label mt-2" style={{ color: 'var(--primary)' }}>
                  將建立於 {targetDate}（不影響今日 {todayStr} 的日常點餐）；同事點擊頂部預約入口即可提前點餐，所有訂單自動彙總至 {targetDate}。
                </div>
              )}
            </section>
          )}

          {/* 1. Order Time Window Section */}
          <section className="curated-section">
            <div className="flex justify-between items-center gap-2 flex-wrap mb-2">
              <label
                className="curated-toggle-row"
                style={{ fontWeight: 600, fontSize: 13 }}
              >
                <input
                  type="checkbox"
                  checked={useTimeWindow}
                  onChange={(e) => setUseTimeWindow(e.target.checked)}
                />
                <CalendarClock
                  size={15}
                  strokeWidth={1.75}
                  style={{ color: 'var(--primary)' }}
                />
                <span>限定點餐時間區間</span>
              </label>

              {useTimeWindow && (
                <div className="flex gap-1 flex-wrap">
                  {isFutureTarget && (
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={() => applyQuickWindowPreset('prevDay17')}
                    >
                      前一天 17:00 截止
                    </button>
                  )}
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() => applyQuickWindowPreset('targetDay1030')}
                  >
                    目標日 10:30 截止
                  </button>
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() => applyQuickWindowPreset('plus2Hours')}
                  >
                    2 小時後截止
                  </button>
                </div>
              )}
            </div>

            {useTimeWindow ? (
              <div className="flex flex-col gap-2">
                <div className="flex gap-3 flex-wrap">
                  <div style={{ flex: '1 1 210px' }}>
                    <label className="label mb-1" style={{ display: 'block' }}>
                      開放開始時間（留空＝立即開放）
                    </label>
                    <input
                      type="datetime-local"
                      value={orderStartLocal}
                      onChange={(e) => setOrderStartLocal(e.target.value)}
                      className="mono"
                    />
                  </div>
                  <div style={{ flex: '1 1 210px' }}>
                    <label className="label mb-1" style={{ display: 'block' }}>
                      點餐截止時間（留空＝手動解除前皆可點）
                    </label>
                    <input
                      type="datetime-local"
                      value={orderEndLocal}
                      onChange={(e) => setOrderEndLocal(e.target.value)}
                      className="mono"
                    />
                  </div>
                </div>
                <div className="label">
                  未開始前同事可預覽菜單但不可送單；超過截止時間自動鎖單（可隨時回來延長截止時間重開）。
                </div>
              </div>
            ) : (
              <div className="label">
                未開啟時間區間限制：啟用特製菜單後立即開放，直到手動解除鎖定或確認收單為止。
              </div>
            )}
          </section>

          {/* 2. Presets Bar */}
          <section className="curated-section">
            <div className="flex justify-between items-center gap-2 flex-wrap mb-2">
              <div className="caption flex items-center gap-1" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                <Bookmark size={14} strokeWidth={1.75} style={{ color: 'var(--primary)' }} />
                常用範本（{restaurant?.name || '-'}）
                {presetsLoading && <Loader2 size={12} className="animate-spin" />}
              </div>
              <button
                type="button"
                className="chip-btn"
                disabled={!restaurantId}
                onClick={() => setShowSavePreset((v) => !v)}
              >
                <Save size={12} strokeWidth={1.75} />
                另存目前設定為範本
              </button>
            </div>

            {presetsError && (
              <div className="label mb-2" style={{ color: 'var(--warning)' }}>
                {presetsError}
              </div>
            )}

            {showSavePreset && (
              <div className="flex gap-2 items-center flex-wrap mb-2">
                <input
                  type="text"
                  placeholder="輸入範本名稱（例如：會議便當精選）"
                  className="flex-1"
                  style={{ minWidth: '180px' }}
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                      e.preventDefault();
                      void handleSavePreset();
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={savingPreset}
                  onClick={() => void handleSavePreset()}
                >
                  {savingPreset ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  儲存範本
                </button>
              </div>
            )}

            {presets.length > 0 ? (
              <div className="flex gap-2 flex-wrap">
                {presets.map((p) => (
                  <div
                    key={p.id}
                    className={classNames('curated-preset-chip', {
                      active: appliedPresetName === p.name,
                    })}
                  >
                    <button
                      type="button"
                      className="curated-preset-apply"
                      onClick={() => handleApplyPreset(p)}
                    >
                      <span>{p.name}</span>
                      <span className="mono label">
                        {p.config.allowedItemIds?.length || 0}項
                      </span>
                    </button>
                    <button
                      type="button"
                      className="curated-preset-del"
                      aria-label={`刪除範本 ${p.name}`}
                      onClick={() => void handleDeletePreset(p)}
                    >
                      <Trash2 size={12} strokeWidth={1.75} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              !presetsLoading &&
              !presetsError && (
                <div className="label">尚無已儲存的範本，設定完成後可點右上角另存供下次一鍵套用。</div>
              )
            )}
          </section>

          {/* 3. Title, Announcement & Switches */}
          <section className="curated-section">
            <div className="caption mb-2" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
              公告與點餐規則
            </div>
            <div className="flex flex-col gap-2">
              <input
                type="text"
                placeholder="特製菜單標題（選填，預設顯示「今日特製菜單」）"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <textarea
                rows={2}
                placeholder="公告／點餐說明（選填，例如：12/17 部門會議便當，請於 12/16 17:00 前完成預訂）"
                value={announcement}
                onChange={(e) => setAnnouncement(e.target.value)}
                style={{ resize: 'vertical' }}
              />
              <div className="flex gap-3 flex-wrap mt-1">
                <label className="curated-toggle-row">
                  <input
                    type="checkbox"
                    checked={allowCustomItem}
                    onChange={(e) => setAllowCustomItem(e.target.checked)}
                  />
                  <span>允許自行輸入餐點</span>
                </label>
                <label className="curated-toggle-row">
                  <input
                    type="checkbox"
                    checked={allowNote}
                    onChange={(e) => setAllowNote(e.target.checked)}
                  />
                  <span>允許填寫自由備註</span>
                </label>
              </div>
            </div>
          </section>

          {/* 4. Select Allowed Menu Items & Per-item Portion/Flavor rules */}
          <section className="curated-section">
            <div className="flex justify-between items-center gap-2 flex-wrap mb-2">
              <div className="caption flex items-center gap-2" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                <ListChecks size={15} strokeWidth={1.75} style={{ color: 'var(--primary)' }} />
                選擇開放餐點
                <span className="badge badge-primary mono">
                  已選 {selectedCount} / {totalCount}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() =>
                    setSelectedItemIds(
                      new Set(restaurantItems.map((i) => String(i.id))),
                    )
                  }
                >
                  全選
                </button>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => setSelectedItemIds(new Set())}
                >
                  全不選
                </button>
              </div>
            </div>

            <div className="search-bar mb-3">
              <Search size={15} strokeWidth={1.5} className="search-icon" />
              <input
                type="text"
                placeholder="搜尋餐點名稱快速勾選"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
              />
            </div>

            <div className="curated-items-list">
              {Object.keys(groupedItems).length === 0 ? (
                <div className="label text-center" style={{ padding: '16px 0' }}>
                  找不到符合的餐點
                </div>
              ) : (
                Object.entries(groupedItems).map(([sub, items]) => {
                  const subSelectedCount = items.filter((i) =>
                    selectedItemIds.has(String(i.id)),
                  ).length;
                  const allSubSelected =
                    items.length > 0 && subSelectedCount === items.length;
                  return (
                    <div key={sub} className="mb-3">
                      <div className="flex justify-between items-center mb-1">
                        <span className="label" style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                          {sub}（{subSelectedCount}/{items.length}）
                        </span>
                        <button
                          type="button"
                          className="chip-btn"
                          style={{ padding: '2px 8px', fontSize: '11px' }}
                          onClick={() => toggleSubCategory(items)}
                        >
                          {allSubSelected ? '取消本類' : '全選本類'}
                        </button>
                      </div>

                      <div className="flex flex-col gap-1">
                        {items.map((item) => {
                          const id = String(item.id);
                          const isChecked = selectedItemIds.has(id);
                          const allPortions = dedupePortions(item.portions);
                          const allFlavors = parseItemFlavors(item.flavors);
                          const hasSubOptions =
                            allPortions.length > 1 || allFlavors.length > 1;
                          const rule = itemRules[id];
                          const isExpanded = expandedItemIds.has(id);
                          const restrictedPortions = rule?.allowedPortions;
                          const restrictedFlavors = rule?.allowedFlavors;

                          return (
                            <div
                              key={id}
                              className={classNames('curated-item-row', {
                                selected: isChecked,
                              })}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <label
                                  className="flex items-center gap-2 flex-1"
                                  style={{ cursor: 'pointer', minWidth: 0 }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => toggleItem(id)}
                                  />
                                  <span
                                    className="truncate"
                                    style={{
                                      color: 'var(--text-primary)',
                                      fontWeight: isChecked ? 600 : 400,
                                    }}
                                  >
                                    {item.name}
                                  </span>
                                  <span className="mono label" style={{ flexShrink: 0 }}>
                                    ${item.price}
                                  </span>
                                </label>

                                {isChecked && hasSubOptions && (
                                  <button
                                    type="button"
                                    className={classNames('chip-btn', {
                                      'curated-rule-active':
                                        !!restrictedPortions || !!restrictedFlavors,
                                    })}
                                    style={{ padding: '2px 8px', fontSize: '11px', flexShrink: 0 }}
                                    onClick={() => toggleExpandItem(id)}
                                  >
                                    {restrictedPortions || restrictedFlavors
                                      ? [
                                          restrictedPortions
                                            ? `份量 ${restrictedPortions.length}/${allPortions.length}`
                                            : '',
                                          restrictedFlavors
                                            ? `口味 ${restrictedFlavors.length}/${allFlavors.length}`
                                            : '',
                                        ]
                                          .filter(Boolean)
                                          .join(' · ')
                                      : '細調規格'}
                                    {isExpanded ? (
                                      <ChevronUp size={12} />
                                    ) : (
                                      <ChevronDown size={12} />
                                    )}
                                  </button>
                                )}
                              </div>

                              {isChecked && hasSubOptions && isExpanded && (
                                <div className="curated-subrules">
                                  {allPortions.length > 1 && (
                                    <div>
                                      <div className="label mb-1">開放份量（至少保留 1 項）</div>
                                      <div className="spec-pill-group">
                                        {allPortions.map((p) => {
                                          const active =
                                            !restrictedPortions ||
                                            restrictedPortions.includes(p.name);
                                          return (
                                            <button
                                              key={p.name}
                                              type="button"
                                              className={classNames('spec-pill', {
                                                selected: active,
                                              })}
                                              onClick={() =>
                                                toggleItemPortion(item, p.name)
                                              }
                                            >
                                              {active && <Check size={12} strokeWidth={2.5} />}
                                              {p.name} ${p.price}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}

                                  {allFlavors.length > 1 && (
                                    <div>
                                      <div className="label mb-1">開放口味（至少保留 1 種）</div>
                                      <div className="spec-pill-group">
                                        {allFlavors.map((fl) => {
                                          const active =
                                            !restrictedFlavors ||
                                            restrictedFlavors.includes(fl);
                                          return (
                                            <button
                                              key={fl}
                                              type="button"
                                              className={classNames('spec-pill', {
                                                selected: active,
                                              })}
                                              onClick={() =>
                                                toggleItemFlavor(item, fl)
                                              }
                                            >
                                              {active && <Check size={12} strokeWidth={2.5} />}
                                              {fl}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* 5. Restaurant Extras Restriction */}
          {restaurantExtras.length > 0 && (
            <section className="curated-section">
              <div className="flex justify-between items-center gap-2 flex-wrap mb-2">
                <div className="caption" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                  餐廳加點與配餐開放
                </div>
                <div className="flex gap-1">
                  {(
                    [
                      ['all', '全部開放'],
                      ['none', '全部關閉'],
                      ['custom', '自選開放項目'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      className={classNames('chip-btn', {
                        'curated-rule-active': extrasMode === mode,
                      })}
                      onClick={() => {
                        setExtrasMode(mode);
                        if (mode === 'custom' && selectedExtraIds.size === 0) {
                          setSelectedExtraIds(
                            new Set(restaurantExtras.map((e) => String(e.id))),
                          );
                        }
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {extrasMode === 'none' && (
                <div className="label">點餐時將隱藏所有單選套餐與複選加點項目。</div>
              )}

              {extrasMode === 'custom' && (
                <div className="flex flex-col gap-2 mt-2">
                  {Object.entries(groupedExtras.single).map(([group, list]) => (
                    <div key={group}>
                      <div className="label mb-1">{group}（單選群組）</div>
                      <div className="spec-pill-group">
                        {list.map((e) => {
                          const active = selectedExtraIds.has(String(e.id));
                          return (
                            <button
                              key={e.id}
                              type="button"
                              className={classNames('spec-pill', {
                                selected: active,
                              })}
                              onClick={() => toggleExtraId(String(e.id))}
                            >
                              {active && <Check size={12} strokeWidth={2.5} />}
                              {e.name} +${e.price}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  {groupedExtras.multiple.length > 0 && (
                    <div>
                      <div className="label mb-1">加點項目（複選）</div>
                      <div className="spec-pill-group">
                        {groupedExtras.multiple.map((e) => {
                          const active = selectedExtraIds.has(String(e.id));
                          return (
                            <button
                              key={e.id}
                              type="button"
                              className={classNames('spec-pill', {
                                selected: active,
                              })}
                              onClick={() => toggleExtraId(String(e.id))}
                            >
                              {active && <Check size={12} strokeWidth={2.5} />}
                              {e.name} +${e.price}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 6. Drink Sweetness / Ice Restriction */}
          {hasDrinkEligibleItem && (
            <section className="curated-section">
              <div className="caption mb-2" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                飲品甜度／冰塊開放範圍（每組至少保留 1 項）
              </div>
              <div className="flex flex-col gap-2">
                <div>
                  <div className="label mb-1">甜度</div>
                  <div className="spec-pill-group">
                    {baseSweetness.map((s) => {
                      const active = selectedSweetness.has(s);
                      return (
                        <button
                          key={s}
                          type="button"
                          className={classNames('spec-pill', {
                            selected: active,
                          })}
                          onClick={() => toggleDrinkOption(setSelectedSweetness, s)}
                        >
                          {active && <Check size={12} strokeWidth={2.5} />}
                          {s}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <div className="label mb-1">冰塊</div>
                  <div className="spec-pill-group">
                    {baseIce.map((i) => {
                      const active = selectedIce.has(i);
                      return (
                        <button
                          key={i}
                          type="button"
                          className={classNames('spec-pill', {
                            selected: active,
                          })}
                          onClick={() => toggleDrinkOption(setSelectedIce, i)}
                        >
                          {active && <Check size={12} strokeWidth={2.5} />}
                          {i}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 7. Custom Temporary Option Groups */}
          <section className="curated-section">
            <div className="flex justify-between items-center gap-2 flex-wrap mb-2">
              <div>
                <div className="caption" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                  臨時特製選項／備註快選（選填）
                </div>
                <div className="label">
                  新增原菜單沒有的臨時選項（如：附餐飲料選紅茶/綠茶、主食、辣度），結果將自動併入訂單備註與總價。
                </div>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={addCustomGroup}
              >
                <Plus size={14} strokeWidth={2} />
                新增選項群組
              </button>
            </div>

            {customOptionGroups.length > 0 && (
              <div className="flex flex-col gap-3 mt-2">
                {customOptionGroups.map((group) => {
                  const draft = optionDrafts[group.id] || { name: '', price: '' };
                  return (
                    <div key={group.id} className="curated-group-card">
                      <div className="flex items-center gap-2 flex-wrap mb-2">
                        <input
                          type="text"
                          placeholder="群組名稱（例如：附餐飲料）"
                          className="flex-1"
                          style={{ minWidth: '150px' }}
                          value={group.name}
                          onChange={(e) =>
                            updateCustomGroup(group.id, { name: e.target.value })
                          }
                        />
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            className={classNames('chip-btn', {
                              'curated-rule-active': group.type === 'single',
                            })}
                            onClick={() =>
                              updateCustomGroup(group.id, { type: 'single' })
                            }
                          >
                            單選
                          </button>
                          <button
                            type="button"
                            className={classNames('chip-btn', {
                              'curated-rule-active': group.type === 'multi',
                            })}
                            onClick={() =>
                              updateCustomGroup(group.id, { type: 'multi' })
                            }
                          >
                            複選
                          </button>
                        </div>
                        <label className="curated-toggle-row" style={{ fontSize: '12px' }}>
                          <input
                            type="checkbox"
                            checked={Boolean(group.required)}
                            onChange={(e) =>
                              updateCustomGroup(group.id, {
                                required: e.target.checked,
                              })
                            }
                          />
                          <span>必選</span>
                        </label>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          aria-label="刪除此群組"
                          style={{ width: 28, height: 28, color: 'var(--error)' }}
                          onClick={() => removeCustomGroup(group.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      {group.options.length > 0 && (
                        <div className="flex gap-2 flex-wrap mb-2">
                          {group.options.map((opt) => (
                            <span key={opt.name} className="curated-opt-tag">
                              <span>
                                {opt.name}
                                {opt.price && opt.price > 0 ? ` +$${opt.price}` : ''}
                              </span>
                              <button
                                type="button"
                                aria-label={`移除 ${opt.name}`}
                                onClick={() =>
                                  removeOptionFromGroup(group.id, opt.name)
                                }
                              >
                                <X size={12} />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex gap-2 items-center flex-wrap">
                        <input
                          type="text"
                          placeholder="選項名稱（可用逗號批次輸入，如：紅茶, 綠茶）"
                          className="flex-1"
                          style={{ minWidth: '170px' }}
                          value={draft.name}
                          onChange={(e) =>
                            setOptionDrafts((prev) => ({
                              ...prev,
                              [group.id]: { ...draft, name: e.target.value },
                            }))
                          }
                          onKeyDown={(e) => {
                            if (
                              e.key === 'Enter' &&
                              !e.nativeEvent.isComposing &&
                              e.keyCode !== 229
                            ) {
                              e.preventDefault();
                              addOptionToGroup(group.id);
                            }
                          }}
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="加價($0)"
                          style={{ width: '92px', flexShrink: 0 }}
                          value={draft.price}
                          onChange={(e) =>
                            setOptionDrafts((prev) => ({
                              ...prev,
                              [group.id]: { ...draft, price: e.target.value },
                            }))
                          }
                          onKeyDown={(e) => {
                            if (
                              e.key === 'Enter' &&
                              !e.nativeEvent.isComposing &&
                              e.keyCode !== 229
                            ) {
                              e.preventDefault();
                              addOptionToGroup(group.id);
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ flexShrink: 0 }}
                          onClick={() => addOptionToGroup(group.id)}
                        >
                          加入
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Sticky Footer */}
        <div className="curated-editor-footer">
          <div className="flex items-center gap-2 flex-wrap">
            {existingCurated && !isFutureTarget && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: 'var(--error)' }}
                disabled={saving}
                onClick={() => void handleRestoreFullMenu()}
              >
                <RotateCcw size={14} strokeWidth={1.75} />
                恢復完整菜單
              </button>
            )}
            {existingCurated && isFutureTarget && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: 'var(--error)' }}
                disabled={saving}
                onClick={() => void handleCancelScheduledLock()}
              >
                <Trash2 size={14} strokeWidth={1.75} />
                取消此預約活動
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={saving}
              onClick={onClose}
            >
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving || selectedCount === 0 || !restaurantId}
              onClick={() => void handleApply()}
            >
              {saving && <Loader2 size={15} className="animate-spin" />}
              {isFutureTarget
                ? `建立 ${formatDateWithWeekday(targetDate)} 預約菜單（${selectedCount} 項）`
                : `套用特製菜單（${selectedCount} 項）`}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
