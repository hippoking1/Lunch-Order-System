import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveVisibleOptionGroups,
  pruneHiddenOptionSelections,
  validateVisibleOptionGroups,
  calculateMultipleExtrasCost,
} from '../optionGroups.ts';
import type { Extra, MenuItem, Restaurant } from '../../types';

const mcdRestaurant: Restaurant = {
  id: 'mcd',
  name: '麥當勞（午晚餐）',
  category: '正餐',
  optionGroupConfigs: {
    配餐: {
      applicableSubCategories: ['超值全餐主餐'],
      sortOrder: 1,
    },
    套餐飲料: {
      applicableSubCategories: ['超值全餐主餐'],
      dependsOnGroup: '配餐',
      required: true,
      sortOrder: 2,
    },
    配菜自選: {
      applicableSubCategories: ['健康餐盒'],
      required: true,
      maxSelect: 3,
      freeSelectCount: 2,
      sortOrder: 3,
    },
  },
};

const bigMac: MenuItem = {
  id: 'i1',
  restaurantId: 'mcd',
  name: '大麥克',
  price: 75,
  category: '正餐',
  image: '',
  subCategory: '超值全餐主餐',
  flavors: '',
  portions: [],
};

const applePie: MenuItem = {
  id: 'i2',
  restaurantId: 'mcd',
  name: '蘋果派',
  price: 40,
  category: '正餐',
  image: '',
  subCategory: '點心',
  flavors: '',
  portions: [],
};

const bentoBox: MenuItem = {
  id: 'i3',
  restaurantId: 'mcd',
  name: '嫩煎雞胸餐盒',
  price: 130,
  category: '正餐',
  image: '',
  subCategory: '健康餐盒',
  flavors: '',
  portions: [],
};

const extras: Extra[] = [
  { id: 'c1', restaurantId: 'mcd', name: 'A經典配餐', price: 65, type: 'single', group: '配餐' },
  { id: 'c2', restaurantId: 'mcd', name: 'B清爽配餐', price: 70, type: 'single', group: '配餐' },
  { id: 'd1', restaurantId: 'mcd', name: '中杯可樂', price: 0, type: 'single', group: '套餐飲料' },
  { id: 'd2', restaurantId: 'mcd', name: '玉米湯', price: 10, type: 'single', group: '套餐飲料' },
  { id: 'v1', restaurantId: 'mcd', name: '花椰菜', price: 15, type: 'extra', group: '配菜自選' },
  { id: 'v2', restaurantId: 'mcd', name: '溏心蛋', price: 25, type: 'extra', group: '配菜自選' },
  { id: 'v3', restaurantId: 'mcd', name: '地瓜泥', price: 20, type: 'extra', group: '配菜自選' },
  { id: 'v4', restaurantId: 'mcd', name: '杏鮑菇', price: 15, type: 'extra', group: '配菜自選' },
];

const availableExtras = {
  single: {
    配餐: extras.filter((e) => e.group === '配餐'),
    套餐飲料: extras.filter((e) => e.group === '套餐飲料'),
  },
  multiple: extras.filter((e) => e.type === 'extra'),
};

test('作用域過濾：點蘋果派（點心）不顯示配餐與套餐飲料', () => {
  const res = resolveVisibleOptionGroups({
    item: applePie,
    restaurant: mcdRestaurant,
    availableExtras,
    selectedSingleExtras: {},
    allRestaurantExtras: extras,
  });
  assert.equal(res.single.length, 0);
  assert.equal(res.multiple.length, 0);
});

test('條件依賴：大麥克未選配餐時隱藏套餐飲料；選配餐後展開並強制必選', () => {
  const noCombo = resolveVisibleOptionGroups({
    item: bigMac,
    restaurant: mcdRestaurant,
    availableExtras,
    selectedSingleExtras: {},
    allRestaurantExtras: extras,
  });
  assert.deepEqual(
    noCombo.single.map((g) => g.group),
    ['配餐'],
  );
  assert.equal(
    validateVisibleOptionGroups({
      resolvedGroups: noCombo,
      selectedSingleExtras: {},
      selectedExtras: [],
    }).ok,
    true,
  );

  const withCombo = resolveVisibleOptionGroups({
    item: bigMac,
    restaurant: mcdRestaurant,
    availableExtras,
    selectedSingleExtras: { 配餐: 'c1' },
    allRestaurantExtras: extras,
  });
  assert.deepEqual(
    withCombo.single.map((g) => g.group),
    ['配餐', '套餐飲料'],
  );

  // 未選必選的套餐飲料應攔截
  const missingDrink = validateVisibleOptionGroups({
    resolvedGroups: withCombo,
    selectedSingleExtras: { 配餐: 'c1' },
    selectedExtras: [],
  });
  assert.equal(missingDrink.ok, false);
  assert.match(missingDrink.error, /套餐飲料/);

  // 選完飲料通過驗證
  const okDrink = validateVisibleOptionGroups({
    resolvedGroups: withCombo,
    selectedSingleExtras: { 配餐: 'c1', 套餐飲料: 'd2' },
    selectedExtras: [],
  });
  assert.equal(okDrink.ok, true);
});

test('pruneHiddenOptionSelections 取消上層配餐時級聯清除下游套餐飲料', () => {
  const pruned = pruneHiddenOptionSelections({
    item: bigMac,
    restaurant: mcdRestaurant,
    availableExtras,
    selectedSingleExtras: { 配餐: '', 套餐飲料: 'd2' },
    selectedExtras: [],
    allRestaurantExtras: extras,
  });
  assert.deepEqual(pruned.selectedSingleExtras, {});
});

test('複選上限 maxSelect 與群組免費折抵 freeSelectCount 計價正確', () => {
  const resolved = resolveVisibleOptionGroups({
    item: bentoBox,
    restaurant: mcdRestaurant,
    availableExtras,
    selectedSingleExtras: {},
    allRestaurantExtras: extras,
  });
  assert.equal(resolved.multiple.length, 1);

  // 必選但未選 -> 攔截
  assert.equal(
    validateVisibleOptionGroups({
      resolvedGroups: resolved,
      selectedSingleExtras: {},
      selectedExtras: [],
    }).ok,
    false,
  );

  // 超過 maxSelect=3 -> 攔截
  const overMax = validateVisibleOptionGroups({
    resolvedGroups: resolved,
    selectedSingleExtras: {},
    selectedExtras: ['v1', 'v2', 'v3', 'v4'],
  });
  assert.equal(overMax.ok, false);

  // 選 3 項（$15, $25, $20），前 2 項最貴免費（$25 + $20 免費），只收 $15
  const cost = calculateMultipleExtrasCost({
    selectedExtras: ['v1', 'v2', 'v3'],
    restaurantExtras: extras,
    optionGroupConfigs: mcdRestaurant.optionGroupConfigs,
    legacyItemFreeCount: null,
  });
  assert.equal(cost.total, 15);
  assert.deepEqual(cost.names, ['花椰菜', '溏心蛋', '地瓜泥']);
});

test('上層配餐若選到 0 元「單點(不選配餐)」不觸發展開下游必選套餐飲料', () => {
  const extrasWithNone: Extra[] = [
    { id: 'c0', restaurantId: 'mcd', name: '單點(不選配餐)', price: 0, type: 'single', group: '配餐' },
    ...extras,
  ];
  const availWithNone = {
    single: {
      配餐: extrasWithNone.filter((e) => e.group === '配餐'),
      套餐飲料: extrasWithNone.filter((e) => e.group === '套餐飲料'),
    },
    multiple: extrasWithNone.filter((e) => e.type === 'extra'),
  };
  const resolved = resolveVisibleOptionGroups({
    item: bigMac,
    restaurant: mcdRestaurant,
    availableExtras: availWithNone,
    selectedSingleExtras: { 配餐: 'c0' },
    allRestaurantExtras: extrasWithNone,
  });
  assert.deepEqual(
    resolved.single.map((g) => g.group),
    ['配餐'],
  );
});
