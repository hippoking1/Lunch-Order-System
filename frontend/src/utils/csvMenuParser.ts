import type {
  Extra,
  FieldDiff,
  MenuItem,
  OptionGroupConfig,
  ParsedExtraItem,
  ParsedFullMenuBundle,
  ParsedMenuItem,
  Portion,
  Restaurant,
} from '../types';
import { parseMenuText } from './menuParser.ts';
import {
  normalizeName,
  getBaseItemName,
  dedupePortions,
  formatPortionsSummary,
} from './normalize.ts';

interface CsvItemRow {
  restaurantId: string;
  itemId: string;
  subCategory: string;
  itemName: string;
  flavors: string;
  price: number;
}

interface CsvPortionRow {
  restaurantId: string;
  itemId: string;
  portionName: string;
  price: number;
}

interface CsvExtraRow {
  restaurantId: string;
  group: string;
  type: 'single' | 'extra';
  name: string;
  price: number;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if ((char === ',' || char === '\t') && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCsvMenuText(
  text: string,
  existingItems: MenuItem[],
  selectedRestaurantId?: string,
  defaultCategory: string = '正餐',
): ParsedMenuItem[] {
  return parseFullCsvMenuBundle({
    text,
    existingItems,
    existingExtras: [],
    selectedRestaurantId,
    defaultCategory,
    fullSync: false,
  }).items;
}

function escapeCsvCell(val: string | number | boolean | undefined): string {
  const s = val === undefined || val === null ? '' : String(val);
  if (/[,"\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * 將單一餐廳現有菜單、份量、加點/套餐與規格群組規則匯出為標準四表 CSV，
 * 方便直接貼給 AI（Gemini）比對新菜單做增量更新或備份。
 */
export function exportRestaurantToCsv(params: {
  restaurant: Restaurant;
  items: MenuItem[];
  extras: Extra[];
}): string {
  const { restaurant, items, extras } = params;
  const restItems = items.filter((i) => i.restaurantId === restaurant.id);
  const restExtras = extras.filter((e) => e.restaurantId === restaurant.id);

  const lines: string[] = [];
  lines.push('RestaurantID,ItemID,SubCategory,ItemName,Flavors,Price');

  const portionLines: string[] = [];
  restItems.forEach((item, idx) => {
    const csvItemId = String(101 + idx);
    lines.push(
      [
        escapeCsvCell(restaurant.id),
        escapeCsvCell(csvItemId),
        escapeCsvCell(item.subCategory || ''),
        escapeCsvCell(item.name),
        escapeCsvCell(item.flavors || ''),
        escapeCsvCell(item.price),
      ].join(','),
    );
    const deduped = dedupePortions(item.portions);
    deduped.forEach((p) => {
      portionLines.push(
        [
          escapeCsvCell(restaurant.id),
          escapeCsvCell(csvItemId),
          escapeCsvCell(p.name),
          escapeCsvCell(p.price),
        ].join(','),
      );
    });
  });

  if (portionLines.length > 0) {
    lines.push('');
    lines.push('RestaurantID,ItemID,PortionName,Price');
    lines.push(...portionLines);
  }

  if (restExtras.length > 0) {
    lines.push('');
    lines.push('RestaurantID,Group,Type,OptionName,Price');
    restExtras.forEach((ex) => {
      lines.push(
        [
          escapeCsvCell(restaurant.id),
          escapeCsvCell(ex.group || (ex.type === 'single' ? '套餐' : '加點')),
          escapeCsvCell(ex.type),
          escapeCsvCell(ex.name),
          escapeCsvCell(ex.price),
        ].join(','),
      );
    });
  }

  const groupConfigs = restaurant.optionGroupConfigs || {};
  const groupKeys = Object.keys(groupConfigs);
  if (groupKeys.length > 0) {
    lines.push('');
    lines.push(
      'Group,ApplicableSubCategories,DependsOnGroup,Required,MaxSelect,FreeSelectCount,SortOrder',
    );
    groupKeys.forEach((group) => {
      const cfg = groupConfigs[group];
      if (!cfg) return;
      lines.push(
        [
          escapeCsvCell(group),
          escapeCsvCell((cfg.applicableSubCategories || []).join('|')),
          escapeCsvCell(cfg.dependsOnGroup || ''),
          escapeCsvCell(cfg.required ? 'true' : 'false'),
          escapeCsvCell(cfg.maxSelect ?? ''),
          escapeCsvCell(cfg.freeSelectCount ?? ''),
          escapeCsvCell(cfg.sortOrder ?? ''),
        ].join(','),
      );
    });
  }

  return lines.join('\n');
}

/**
 * 完整四表 CSV 解析引擎：
 * 1. MenuItems（品項）
 * 2. ItemPortions（獨立份量）
 * 3. Extras（單選套餐／複選加點）
 * 4. OptionGroups（規格群組作用域、依賴、必選、上限、免費折抵與排序）
 * 並支援 fullSync（完整同步模式：自動偵測舊有未出現品項標記為下架，保護期間限定品項）
 */
export function parseFullCsvMenuBundle(params: {
  text: string;
  existingItems: MenuItem[];
  existingExtras?: Extra[];
  selectedRestaurantId?: string;
  defaultCategory?: string;
  fullSync?: boolean;
}): ParsedFullMenuBundle {
  const {
    text,
    existingItems,
    existingExtras = [],
    selectedRestaurantId,
    defaultCategory = '正餐',
    fullSync = false,
  } = params;

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) {
    return {
      items: [],
      extras: [],
      optionGroupConfigs: {},
      hasExtrasSection: false,
      hasOptionGroupsSection: false,
    };
  }

  // Check if CSV format (has any recognized CSV header)
  const isCsvFormat = lines.some((l) => {
    const norm = l.toLowerCase().replace(/\s+/g, '');
    return (
      norm.includes('restaurantid') ||
      norm.includes('itemid') ||
      norm.includes('itemname') ||
      norm.includes('portionname') ||
      norm.includes('optionname') ||
      norm.includes('applicablesubcategories') ||
      norm.includes('dependsongroup')
    );
  });

  if (!isCsvFormat) {
    return {
      items: parseMenuText(
        text,
        existingItems,
        selectedRestaurantId || '__NONE__',
        defaultCategory,
      ),
      extras: [],
      optionGroupConfigs: {},
      hasExtrasSection: false,
      hasOptionGroupsSection: false,
    };
  }

  const csvItemRows: CsvItemRow[] = [];
  const csvPortionRows: CsvPortionRow[] = [];
  const csvExtraRows: CsvExtraRow[] = [];
  const parsedGroupConfigs: Record<string, OptionGroupConfig> = {};

  let currentMode: 'item' | 'portion' | 'extra' | 'optionGroup' | 'unknown' =
    'unknown';
  let hasItemSection = false;
  let hasPortionSection = false;
  let hasExtrasSection = false;
  let hasOptionGroupsSection = false;

  for (const line of lines) {
    const cols = parseCsvLine(line);
    const headerCompact = cols.join(',').toLowerCase().replace(/\s+/g, '');

    if (
      headerCompact.includes('applicablesubcategories') ||
      headerCompact.includes('dependsongroup')
    ) {
      currentMode = 'optionGroup';
      hasOptionGroupsSection = true;
      continue;
    }
    if (
      headerCompact.includes('optionname') ||
      headerCompact.includes('extraname') ||
      (headerCompact.includes('group') &&
        headerCompact.includes('type') &&
        headerCompact.includes('price'))
    ) {
      currentMode = 'extra';
      hasExtrasSection = true;
      continue;
    }
    if (headerCompact.includes('portionname')) {
      currentMode = 'portion';
      hasPortionSection = true;
      continue;
    }
    if (
      headerCompact.includes('itemname') ||
      headerCompact.includes('subcategory')
    ) {
      currentMode = 'item';
      hasItemSection = true;
      continue;
    }

    if (currentMode === 'optionGroup') {
      // Group,ApplicableSubCategories,DependsOnGroup,Required,MaxSelect,FreeSelectCount,SortOrder
      const groupName = (cols[0] || '').trim();
      if (!groupName) continue;
      const subsRaw = (cols[1] || '').trim();
      const depGroup = (cols[2] || '').trim();
      const reqRaw = (cols[3] || '').trim().toLowerCase();
      const maxSel = Number(cols[4]);
      const freeCnt = Number(cols[5]);
      const sortOrd = cols[6] !== undefined && cols[6].trim() !== '' ? Number(cols[6]) : NaN;

      const cfg: OptionGroupConfig = {};
      if (subsRaw) {
        const subs = subsRaw
          .split(/[|、/]/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (subs.length > 0) cfg.applicableSubCategories = subs;
      }
      if (depGroup && depGroup !== groupName) {
        cfg.dependsOnGroup = depGroup;
      }
      if (reqRaw === 'true' || reqRaw === '1' || reqRaw === 'yes' || reqRaw === '是') {
        cfg.required = true;
      }
      if (!Number.isNaN(maxSel) && maxSel > 0) cfg.maxSelect = maxSel;
      if (!Number.isNaN(freeCnt) && freeCnt > 0) cfg.freeSelectCount = freeCnt;
      if (!Number.isNaN(sortOrd)) cfg.sortOrder = sortOrd;

      parsedGroupConfigs[groupName] = cfg;
      continue;
    }

    if (cols.length < 3) continue;

    if (currentMode === 'item') {
      const lastCol = cols[cols.length - 1];
      const lastPrice = parseFloat(lastCol);

      if (cols.length > 6 && cols[0] && cols[3] && !isNaN(lastPrice)) {
        // 未加雙引號的多逗號 Flavors 欄位（例：1,201,1+1星級點,50元星級點-麥香鷄,可樂,雪碧,熱紅茶,50）
        const mergedFlavors = cols
          .slice(4, cols.length - 1)
          .map((s) => s.trim())
          .filter(Boolean)
          .join(', ');
        csvItemRows.push({
          restaurantId: cols[0],
          itemId: cols[1] || '',
          subCategory: cols[2] || '',
          itemName: cols[3] || '',
          flavors: mergedFlavors,
          price: lastPrice,
        });
      } else {
        const [rId, iId, subCat, name, flav, prStr] = cols;
        const price = parseFloat(prStr);
        if (rId && name && !isNaN(price)) {
          csvItemRows.push({
            restaurantId: rId,
            itemId: iId || '',
            subCategory: subCat || '',
            itemName: name,
            flavors: flav || '',
            price,
          });
        } else if (cols.length >= 4 && !isNaN(lastPrice)) {
          const mergedFlavors =
            cols.length >= 5
              ? cols
                  .slice(4, cols.length - 1)
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .join(', ')
              : '';
          csvItemRows.push({
            restaurantId: cols[0],
            itemId: cols[1] || '',
            subCategory: cols[2] || '',
            itemName: cols[3] || '',
            flavors: mergedFlavors,
            price: lastPrice,
          });
        }
      }
    } else if (currentMode === 'portion') {
      const [rId, iId, pName, prStr] = cols;
      const price = parseFloat(prStr);
      if (rId && pName && !isNaN(price)) {
        csvPortionRows.push({
          restaurantId: rId,
          itemId: iId || '',
          portionName: pName,
          price,
        });
      }
    } else if (currentMode === 'extra') {
      // RestaurantID,Group,Type,OptionName,Price
      const [rId, groupRaw, typeRaw, optName, prStr] = cols;
      const price = parseFloat(prStr);
      if (rId && optName && !isNaN(price)) {
        const typeNorm = (typeRaw || '').trim().toLowerCase();
        const type: 'single' | 'extra' =
          typeNorm === 'single' || typeNorm === '單選' ? 'single' : 'extra';
        const group = (groupRaw || '').trim() || (type === 'single' ? '套餐' : '加點');
        csvExtraRows.push({
          restaurantId: rId,
          group,
          type,
          name: optName.trim(),
          price,
        });
      }
    }
  }

  const hasSelectedRest = Boolean(
    selectedRestaurantId &&
      selectedRestaurantId !== '__ALL__' &&
      selectedRestaurantId !== '__NONE__',
  );

  // ── 1. Diff MenuItems + Portions ──
  const portionsByFullKey = new Map<string, Portion[]>();
  const portionsByItemIdOnly = new Map<string, Portion[]>();
  for (const p of csvPortionRows) {
    const entry = { name: p.portionName, price: p.price };
    const fullKey = `${p.restaurantId}_${p.itemId}`;
    const fullList = portionsByFullKey.get(fullKey) || [];
    fullList.push(entry);
    portionsByFullKey.set(fullKey, fullList);

    if (p.itemId) {
      const itemList = portionsByItemIdOnly.get(p.itemId) || [];
      itemList.push(entry);
      portionsByItemIdOnly.set(p.itemId, itemList);
    }
  }

  const existingByKey = new Map<string, MenuItem>();
  const existingByNameKey = new Map<string, MenuItem>();
  const existingByBaseNameKey = new Map<string, MenuItem>();

  for (const item of existingItems) {
    existingByKey.set(`${item.restaurantId}_${item.id}`, item);
    existingByNameKey.set(
      `${item.restaurantId}_${normalizeName(item.name)}`,
      item,
    );
    const base = getBaseItemName(item.name);
    if (base) {
      existingByBaseNameKey.set(
        `${item.restaurantId}_${normalizeName(base)}`,
        item,
      );
    }
  }

  const results: ParsedMenuItem[] = [];
  const matchedExistingItemIds = new Set<string>();
  const touchedRestIds = new Set<string>();

  for (const row of csvItemRows) {
    const targetRestId = hasSelectedRest
      ? (selectedRestaurantId as string)
      : row.restaurantId;
    touchedRestIds.add(targetRestId);

    const key = `${targetRestId}_${row.itemId}`;
    const rawCsvFullKey = `${row.restaurantId}_${row.itemId}`;
    const nameKey = `${targetRestId}_${normalizeName(row.itemName)}`;
    const baseName = getBaseItemName(row.itemName);
    const baseKey = `${targetRestId}_${normalizeName(baseName)}`;

    const existing =
      existingByNameKey.get(nameKey) ||
      existingByBaseNameKey.get(baseKey) ||
      existingByKey.get(key);

    const rawMatchedPortions =
      portionsByFullKey.get(rawCsvFullKey) ||
      (hasSelectedRest && row.itemId
        ? portionsByItemIdOnly.get(row.itemId)
        : undefined) ||
      [];
    const csvPortions = dedupePortions(rawMatchedPortions);

    const isSubDrink = /^(飲料|飲品)$/.test((row.subCategory || '').trim());
    const resolvedCategory =
      defaultCategory === '飲料' || isSubDrink
        ? '飲料'
        : defaultCategory || '正餐';

    if (!existing) {
      results.push({
        itemId: row.itemId,
        restaurantId: targetRestId,
        name: row.itemName,
        price: row.price,
        category: resolvedCategory,
        subCategory: row.subCategory,
        flavors: row.flavors,
        portions: csvPortions,
        changeType: 'add',
      });
    } else {
      matchedExistingItemIds.add(String(existing.id));
      const diffs: FieldDiff[] = [];

      if (existing.price !== row.price) {
        diffs.push({
          field: 'price',
          label: '基礎價格',
          oldVal: `$${existing.price}`,
          newVal: `$${row.price}`,
        });
      }

      if (existing.name.trim() !== row.itemName.trim()) {
        diffs.push({
          field: 'name',
          label: '品項名稱',
          oldVal: existing.name,
          newVal: row.itemName,
        });
      }

      if ((existing.category || '').trim() !== resolvedCategory) {
        diffs.push({
          field: 'category',
          label: '主分類',
          oldVal: existing.category || '(無)',
          newVal: resolvedCategory,
        });
      }

      if (
        row.subCategory &&
        (existing.subCategory || '').trim() !== row.subCategory.trim()
      ) {
        diffs.push({
          field: 'subCategory',
          label: '子分類',
          oldVal: existing.subCategory || '(無)',
          newVal: row.subCategory,
        });
      }

      if (
        row.flavors &&
        (existing.flavors || '').trim() !== row.flavors.trim()
      ) {
        diffs.push({
          field: 'flavors',
          label: '風味標籤',
          oldVal: existing.flavors || '(無)',
          newVal: row.flavors,
        });
      }

      const existingRawStr = formatPortionsSummary(existing.portions, {
        dedupe: false,
      });
      const nextPortions = hasPortionSection
        ? csvPortions
        : dedupePortions(existing.portions);
      const nextPortionsStr = formatPortionsSummary(nextPortions);

      if (existingRawStr !== nextPortionsStr) {
        diffs.push({
          field: 'portions',
          label: '份量規格',
          oldVal: existingRawStr || '(無份量)',
          newVal: nextPortionsStr || '(無份量 / 單一價)',
        });
      }

      results.push({
        itemId: existing.id,
        matchedItemId: existing.id,
        restaurantId: targetRestId,
        name: row.itemName,
        price: row.price,
        category: resolvedCategory,
        subCategory: row.subCategory || existing.subCategory,
        flavors: row.flavors || existing.flavors,
        portions: nextPortions,
        changeType: diffs.length > 0 ? 'update' : 'unchanged',
        oldPrice: existing.price,
        oldSubCategory: existing.subCategory,
        oldFlavors: existing.flavors,
        oldPortions: existing.portions,
        fieldDiffs: diffs,
      });
    }
  }

  // Full Sync: 自動標記未出現於新版 CSV 的常規品項為停售（保護期間限定商品）
  if (fullSync && hasItemSection) {
    const syncRestIds = hasSelectedRest
      ? new Set([selectedRestaurantId as string])
      : touchedRestIds;

    for (const item of existingItems) {
      if (!syncRestIds.has(item.restaurantId)) continue;
      if (matchedExistingItemIds.has(String(item.id))) continue;
      if (item.limitedType && item.limitedType.trim() !== '') continue;
      results.push({
        itemId: item.id,
        matchedItemId: item.id,
        restaurantId: item.restaurantId,
        name: item.name,
        price: item.price,
        category: item.category,
        subCategory: item.subCategory,
        flavors: item.flavors,
        portions: item.portions || [],
        changeType: 'remove',
        oldPrice: item.price,
      });
    }
  }

  // ── 2. Diff Extras (Single Combos / Multi Add-ons) ──
  const extraResults: ParsedExtraItem[] = [];
  const matchedExtraIds = new Set<string>();

  if (hasExtrasSection) {
    const existingExtraByGroupNorm = new Map<string, Extra>();
    const existingExtraByNorm = new Map<string, Extra>();
    existingExtras.forEach((ex) => {
      const gKey = `${ex.restaurantId}_${normalizeName(ex.group)}_${normalizeName(ex.name)}`;
      existingExtraByGroupNorm.set(gKey, ex);
      const nKey = `${ex.restaurantId}_${normalizeName(ex.name)}`;
      if (!existingExtraByNorm.has(nKey)) {
        existingExtraByNorm.set(nKey, ex);
      }
    });

    const extraTouchedRestIds = new Set<string>();
    for (const row of csvExtraRows) {
      const targetRestId = hasSelectedRest
        ? (selectedRestaurantId as string)
        : row.restaurantId;
      extraTouchedRestIds.add(targetRestId);

      const gKey = `${targetRestId}_${normalizeName(row.group)}_${normalizeName(row.name)}`;
      const nKey = `${targetRestId}_${normalizeName(row.name)}`;
      const existing =
        existingExtraByGroupNorm.get(gKey) || existingExtraByNorm.get(nKey);

      if (!existing) {
        extraResults.push({
          restaurantId: targetRestId,
          name: row.name,
          price: row.price,
          group: row.group,
          type: row.type,
          changeType: 'add',
        });
      } else {
        matchedExtraIds.add(String(existing.id));
        const diffs: FieldDiff[] = [];
        if (existing.price !== row.price) {
          diffs.push({
            field: 'price',
            label: '加購價',
            oldVal: `$${existing.price}`,
            newVal: `$${row.price}`,
          });
        }
        if ((existing.group || '').trim() !== row.group.trim()) {
          diffs.push({
            field: 'group',
            label: '群組',
            oldVal: existing.group || '(無)',
            newVal: row.group,
          });
        }
        if (existing.type !== row.type) {
          diffs.push({
            field: 'type',
            label: '類型',
            oldVal: existing.type === 'single' ? '單選' : '複選',
            newVal: row.type === 'single' ? '單選' : '複選',
          });
        }
        extraResults.push({
          id: existing.id,
          matchedExtraId: existing.id,
          restaurantId: targetRestId,
          name: row.name,
          price: row.price,
          group: row.group,
          type: row.type,
          changeType: diffs.length > 0 ? 'update' : 'unchanged',
          oldPrice: existing.price,
          oldGroup: existing.group,
          oldType: existing.type,
          fieldDiffs: diffs,
        });
      }
    }

    if (fullSync) {
      const syncRestIds = hasSelectedRest
        ? new Set([selectedRestaurantId as string])
        : extraTouchedRestIds;

      for (const ex of existingExtras) {
        if (!syncRestIds.has(ex.restaurantId)) continue;
        if (matchedExtraIds.has(String(ex.id))) continue;
        extraResults.push({
          id: ex.id,
          matchedExtraId: ex.id,
          restaurantId: ex.restaurantId,
          name: ex.name,
          price: ex.price,
          group: ex.group,
          type: ex.type,
          changeType: 'remove',
          oldPrice: ex.price,
        });
      }
    }
  }

  return {
    items: results,
    extras: extraResults,
    optionGroupConfigs: parsedGroupConfigs,
    hasExtrasSection,
    hasOptionGroupsSection,
  };
}
