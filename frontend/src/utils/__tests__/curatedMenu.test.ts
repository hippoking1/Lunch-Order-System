import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getActiveCuratedMenu,
  filterCuratedMenuItems,
  getEffectiveItemPortions,
  getEffectiveItemFlavors,
  getDisplayPriceForCuratedItem,
  filterCuratedExtras,
  getEffectiveDrinkOptions,
  filterFrequentOrdersForCuratedMenu,
  calculateCuratedOptionsResult,
  sanitizeSelectionForCuratedMenu,
  validateCuratedOrderSubmission,
  evaluateCuratedOrderWindow,
  isoToDateTimeLocalInput,
  dateTimeLocalInputToIso,
  formatDateWithWeekday,
} from '../curatedMenu.ts';
import type {
  CuratedMenuConfig,
  Extra,
  FrequentOrderEntry,
  LockRecord,
  MenuItem,
  Restaurant,
} from '../../types';

const sampleRestaurant: Restaurant = {
  id: 'rest_1',
  name: '示範飲料便當',
  category: '飲料',
  sweetnessOptions: ['正常', '半糖', '微糖', '無糖'],
  iceOptions: ['正常', '少冰', '去冰', '溫'],
};

const sampleItems: MenuItem[] = [
  {
    id: 'item_1',
    restaurantId: 'rest_1',
    name: '招牌雞腿飯',
    price: 110,
    category: '正餐',
    image: '',
    subCategory: '便當',
    flavors: '原味, 辣味, 黑胡椒',
    portions: [
      { name: '中份', price: 110 },
      { name: '大份', price: 130 },
    ],
  },
  {
    id: 'item_2',
    restaurantId: 'rest_1',
    name: '招牌奶茶',
    price: 55,
    category: '飲料',
    image: '',
    subCategory: '飲料',
    flavors: '',
    portions: [
      { name: '杯', price: 55 },
      { name: '瓶', price: 175 },
    ],
  },
  {
    id: 'item_3',
    restaurantId: 'rest_1',
    name: '滷排骨飯',
    price: 100,
    category: '正餐',
    image: '',
    subCategory: '便當',
    flavors: '',
    portions: [],
  },
];

const sampleExtras: Extra[] = [
  { id: 'ex_1', restaurantId: 'rest_1', name: '加滷蛋', price: 15, type: 'extra', group: '加點' },
  { id: 'ex_2', restaurantId: 'rest_1', name: '加起司', price: 20, type: 'extra', group: '加點' },
  { id: 'sg_1', restaurantId: 'rest_1', name: 'A套餐', price: 40, type: 'single', group: '套餐' },
  { id: 'sg_2', restaurantId: 'rest_1', name: 'B套餐', price: 60, type: 'single', group: '套餐' },
];

const baseCurated: CuratedMenuConfig = {
  enabled: true,
  title: '廠商會議精選',
  announcement: '僅開放以下品項',
  allowedItemIds: ['item_1', 'item_2'],
  itemRules: {
    item_1: {
      allowedPortions: ['大份'],
      allowedFlavors: ['原味', '黑胡椒'],
    },
    item_2: {
      allowedPortions: ['瓶'],
    },
  },
  allowedExtraIds: ['ex_1', 'sg_1'],
  allowedSweetness: ['微糖', '無糖'],
  allowedIce: ['去冰'],
  allowCustomItem: false,
  allowNote: false,
  customOptionGroups: [
    {
      id: 'grp_drink',
      name: '附餐飲料',
      type: 'single',
      required: true,
      options: [
        { name: '紅茶', price: 0 },
        { name: '拿鐵', price: 25 },
      ],
    },
    {
      id: 'grp_req',
      name: '客製快選',
      type: 'multi',
      required: false,
      options: [
        { name: '飯少', price: 0 },
        { name: '不要蔥', price: 0 },
      ],
    },
  ],
};

test('getActiveCuratedMenu 僅於該分類鎖定同一餐廳且 enabled 時回傳設定', () => {
  const locks: Record<string, LockRecord> = {
    正餐: {
      restaurantId: 'rest_1',
      lockedBy: '小明',
      lockedAt: '2026-12-11T00:00:00Z',
      curatedMenu: baseCurated,
    },
  };
  assert.ok(getActiveCuratedMenu(locks, '正餐', 'rest_1'));
  assert.equal(getActiveCuratedMenu(locks, '正餐', 'rest_2'), null);
  assert.equal(getActiveCuratedMenu(locks, '飲料', 'rest_1'), null);
  assert.equal(
    getActiveCuratedMenu(
      { 正餐: { ...locks['正餐'], curatedMenu: { ...baseCurated, enabled: false } } },
      '正餐',
      'rest_1',
    ),
    null,
  );
});

test('filterCuratedMenuItems 與品項份量／口味／顯示價過濾正確', () => {
  const filtered = filterCuratedMenuItems(sampleItems, baseCurated);
  assert.deepEqual(
    filtered.map((i) => i.id),
    ['item_1', 'item_2'],
  );

  assert.deepEqual(getEffectiveItemPortions(sampleItems[0], baseCurated), [
    { name: '大份', price: 130 },
  ]);
  assert.deepEqual(getEffectiveItemFlavors(sampleItems[0], baseCurated), [
    '原味',
    '黑胡椒',
  ]);

  const display = getDisplayPriceForCuratedItem(sampleItems[1], baseCurated);
  assert.equal(display.price, 175);
  assert.equal(display.lockedPortionHint, '瓶');
});

test('filterCuratedExtras 支援白名單、全部關閉([])與全部開放(undefined)', () => {
  const partial = filterCuratedExtras(sampleExtras, baseCurated);
  assert.deepEqual(
    partial.multiple.map((e) => e.id),
    ['ex_1'],
  );
  assert.deepEqual(
    partial.single['套餐'].map((e) => e.id),
    ['sg_1'],
  );

  const closedAll = filterCuratedExtras(sampleExtras, {
    ...baseCurated,
    allowedExtraIds: [],
  });
  assert.equal(closedAll.multiple.length, 0);
  assert.equal(Object.keys(closedAll.single).length, 0);

  const openAll = filterCuratedExtras(sampleExtras, {
    ...baseCurated,
    allowedExtraIds: undefined,
  });
  assert.equal(openAll.multiple.length, 2);
  assert.equal(openAll.single['套餐'].length, 2);
});

test('getEffectiveDrinkOptions 依餐廳自訂與特製菜單白名單取交集', () => {
  const opts = getEffectiveDrinkOptions(sampleRestaurant, baseCurated);
  assert.deepEqual(opts.sweetness, ['微糖', '無糖']);
  assert.deepEqual(opts.ice, ['去冰']);
});

test('filterFrequentOrdersForCuratedMenu 只保留特製菜單開放品項', () => {
  const fos: FrequentOrderEntry[] = [
    { itemId: 'item_1', itemName: '招牌雞腿飯', unitPrice: 110, note: '', sweetness: '', ice: '', count: 5 },
    { itemId: 'item_3', itemName: '滷排骨飯', unitPrice: 100, note: '', sweetness: '', ice: '', count: 3 },
  ];
  const kept = filterFrequentOrdersForCuratedMenu(fos, sampleItems, baseCurated);
  assert.deepEqual(
    kept.map((x) => x.itemId),
    ['item_1'],
  );
});

test('calculateCuratedOptionsResult 正確加總加價並產出格式化備註', () => {
  const res = calculateCuratedOptionsResult(baseCurated.customOptionGroups, {
    grp_drink: ['拿鐵'],
    grp_req: ['飯少', '不要蔥'],
  });
  assert.equal(res.total, 25);
  assert.deepEqual(res.noteSegments, ['附餐飲料:拿鐵', '客製快選:飯少、不要蔥']);
});

test('sanitizeSelectionForCuratedMenu 自動清理已失效的份量、口味、加點、甜冰與備註', () => {
  const clean = sanitizeSelectionForCuratedMenu({
    item: sampleItems[0],
    restaurant: sampleRestaurant,
    restaurantExtras: sampleExtras,
    curatedMenu: baseCurated,
    selectedPortion: '中份',
    selectedFlavors: ['辣味'],
    selectedExtras: ['ex_1', 'ex_2'],
    selectedSingleExtras: { 套餐: 'sg_2' },
    sweetness: '正常',
    ice: '少冰',
    note: '不要香菜',
    selectedCuratedOptions: { grp_drink: ['不存在飲料'] },
  });

  assert.equal(clean.itemStillAllowed, true);
  assert.equal(clean.selectedPortion, '大份');
  assert.deepEqual(clean.selectedFlavors, ['原味']);
  assert.deepEqual(clean.selectedExtras, ['ex_1']);
  assert.deepEqual(clean.selectedSingleExtras, {});
  assert.equal(clean.sweetness, '微糖');
  assert.equal(clean.ice, '去冰');
  assert.equal(clean.note, '');
  assert.deepEqual(clean.selectedCuratedOptions, {});
});

test('validateCuratedOrderSubmission 確實攔截自填餐點、缺漏必選群組與禁用加點', () => {
  const customBlocked = validateCuratedOrderSubmission({
    item: { ...sampleItems[0], id: 'custom_1', isCustom: true },
    restaurant: sampleRestaurant,
    restaurantExtras: sampleExtras,
    curatedMenu: baseCurated,
    isDrink: false,
    selectedPortion: '',
    selectedFlavors: [],
    selectedExtras: [],
    selectedSingleExtras: {},
    sweetness: '',
    ice: '',
    selectedCuratedOptions: { grp_drink: ['紅茶'] },
  });
  assert.equal(customBlocked.ok, false);

  const missingRequired = validateCuratedOrderSubmission({
    item: sampleItems[0],
    restaurant: sampleRestaurant,
    restaurantExtras: sampleExtras,
    curatedMenu: baseCurated,
    isDrink: false,
    selectedPortion: '大份',
    selectedFlavors: ['原味'],
    selectedExtras: ['ex_1'],
    selectedSingleExtras: {},
    sweetness: '',
    ice: '',
    selectedCuratedOptions: {},
  });
  assert.equal(missingRequired.ok, false);
  assert.match(missingRequired.error, /附餐飲料/);

  const disallowedExtra = validateCuratedOrderSubmission({
    item: sampleItems[0],
    restaurant: sampleRestaurant,
    restaurantExtras: sampleExtras,
    curatedMenu: baseCurated,
    isDrink: false,
    selectedPortion: '大份',
    selectedFlavors: ['原味'],
    selectedExtras: ['ex_2'],
    selectedSingleExtras: {},
    sweetness: '',
    ice: '',
    selectedCuratedOptions: { grp_drink: ['紅茶'] },
  });
  assert.equal(disallowedExtra.ok, false);

  const validOrder = validateCuratedOrderSubmission({
    item: sampleItems[0],
    restaurant: sampleRestaurant,
    restaurantExtras: sampleExtras,
    curatedMenu: baseCurated,
    isDrink: false,
    selectedPortion: '大份',
    selectedFlavors: ['黑胡椒'],
    selectedExtras: ['ex_1'],
    selectedSingleExtras: { 套餐: 'sg_1' },
    sweetness: '',
    ice: '',
    selectedCuratedOptions: { grp_drink: ['拿鐵'], grp_req: ['飯少'] },
  });
  assert.equal(validOrder.ok, true);
});

test('evaluateCuratedOrderWindow 正確判定未開始、開放中、已截止與無時間限制狀態', () => {
  const noWindow = evaluateCuratedOrderWindow(baseCurated, Date.parse('2026-12-15T10:00:00+08:00'));
  assert.equal(noWindow.status, 'always');
  assert.equal(noWindow.canOrder, true);
  assert.equal(noWindow.hasWindow, false);

  const timedMenu: CuratedMenuConfig = {
    ...baseCurated,
    orderStartAt: '2026-12-14T14:00:00+08:00',
    orderEndAt: '2026-12-16T17:00:00+08:00',
  };

  const upcoming = evaluateCuratedOrderWindow(timedMenu, Date.parse('2026-12-14T12:00:00+08:00'));
  assert.equal(upcoming.status, 'upcoming');
  assert.equal(upcoming.canOrder, false);
  assert.match(upcoming.countdownText, /距開放/);

  const open = evaluateCuratedOrderWindow(timedMenu, Date.parse('2026-12-15T12:00:00+08:00'));
  assert.equal(open.status, 'open');
  assert.equal(open.canOrder, true);
  assert.match(open.countdownText, /剩餘/);

  const closed = evaluateCuratedOrderWindow(timedMenu, Date.parse('2026-12-16T17:00:01+08:00'));
  assert.equal(closed.status, 'closed');
  assert.equal(closed.canOrder, false);
  assert.equal(closed.countdownText, '已截止');
});

test('validateCuratedOrderSubmission 嚴格依訂餐時間區間攔截未開始與已截止送單', () => {
  const timedMenu: CuratedMenuConfig = {
    ...baseCurated,
    orderStartAt: '2026-12-14T14:00:00+08:00',
    orderEndAt: '2026-12-16T17:00:00+08:00',
  };
  const commonParams = {
    item: sampleItems[0],
    restaurant: sampleRestaurant,
    restaurantExtras: sampleExtras,
    curatedMenu: timedMenu,
    isDrink: false,
    selectedPortion: '大份',
    selectedFlavors: ['原味'],
    selectedExtras: ['ex_1'],
    selectedSingleExtras: { 套餐: 'sg_1' },
    sweetness: '',
    ice: '',
    selectedCuratedOptions: { grp_drink: ['紅茶'] },
  };

  const beforeStart = validateCuratedOrderSubmission({
    ...commonParams,
    nowMs: Date.parse('2026-12-14T13:59:59+08:00'),
  });
  assert.equal(beforeStart.ok, false);
  assert.match(beforeStart.error, /尚未開放/);

  const inside = validateCuratedOrderSubmission({
    ...commonParams,
    nowMs: Date.parse('2026-12-15T10:00:00+08:00'),
  });
  assert.equal(inside.ok, true);

  const afterEnd = validateCuratedOrderSubmission({
    ...commonParams,
    nowMs: Date.parse('2026-12-16T17:00:01+08:00'),
  });
  assert.equal(afterEnd.ok, false);
  assert.match(afterEnd.error, /截止/);
});

test('時間輸入與星期格式化工具對非法值安全降級', () => {
  assert.equal(isoToDateTimeLocalInput(''), '');
  assert.equal(isoToDateTimeLocalInput('not-a-date'), '');
  assert.equal(dateTimeLocalInputToIso(''), '');
  assert.equal(dateTimeLocalInputToIso('invalid'), '');
  const iso = dateTimeLocalInputToIso('2026-12-17T10:30');
  assert.ok(iso.endsWith('Z'));
  assert.equal(isoToDateTimeLocalInput(iso), '2026-12-17T10:30');
  assert.equal(formatDateWithWeekday('2026-12-17'), '12/17 (四)');
});
