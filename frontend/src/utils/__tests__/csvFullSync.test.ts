import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseFullCsvMenuBundle,
  exportRestaurantToCsv,
} from '../csvMenuParser.ts';
import type { Extra, MenuItem, Restaurant } from '../../types';

const rest: Restaurant = {
  id: 'rest_mcd',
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
  },
};

const existingItems: MenuItem[] = [
  {
    id: 'm1',
    restaurantId: 'rest_mcd',
    name: '大麥克',
    price: 75,
    category: '正餐',
    image: '',
    subCategory: '超值全餐主餐',
    flavors: '',
    portions: [],
  },
  {
    id: 'm2',
    restaurantId: 'rest_mcd',
    name: '麥克雞塊',
    price: 49,
    category: '正餐',
    image: '',
    subCategory: '點心',
    flavors: '',
    portions: [
      { name: '4塊', price: 49 },
      { name: '6塊', price: 68 },
    ],
  },
  {
    id: 'm3',
    restaurantId: 'rest_mcd',
    name: '舊停售漢堡',
    price: 90,
    category: '正餐',
    image: '',
    subCategory: '超值全餐主餐',
    flavors: '',
    portions: [],
  },
  {
    id: 'm4',
    restaurantId: 'rest_mcd',
    name: '松露蕈菇安格斯黑牛堡',
    price: 129,
    category: '正餐',
    image: '',
    subCategory: '期間限定',
    flavors: '',
    portions: [],
    limitedType: '期間限定',
  },
];

const existingExtras: Extra[] = [
  { id: 'e1', restaurantId: 'rest_mcd', name: 'A經典配餐', price: 65, type: 'single', group: '配餐' },
  { id: 'e2', restaurantId: 'rest_mcd', name: '中杯可樂', price: 0, type: 'single', group: '套餐飲料' },
  { id: 'e3', restaurantId: 'rest_mcd', name: '已下架配餐', price: 99, type: 'single', group: '配餐' },
];

test('parseFullCsvMenuBundle 解析四表 CSV 並在 fullSync 下標記停售品項與保護期間限定', () => {
  const csv = `RestaurantID,ItemID,SubCategory,ItemName,Flavors,Price
1,101,超值全餐主餐,大麥克,,78
1,102,點心,麥克雞塊,,49
1,103,點心,蘋果派,,40

RestaurantID,ItemID,PortionName,Price
1,102,4塊,49
1,102,6塊,68
1,102,10塊,109

RestaurantID,Group,Type,OptionName,Price
1,配餐,single,A經典配餐,68
1,套餐飲料,single,中杯可樂,0
1,套餐飲料,single,玉米湯,10

Group,ApplicableSubCategories,DependsOnGroup,Required,MaxSelect,FreeSelectCount,SortOrder
配餐,超值全餐主餐,,false,,,1
套餐飲料,超值全餐主餐,配餐,true,,,2`;

  const bundle = parseFullCsvMenuBundle({
    text: csv,
    existingItems,
    existingExtras,
    selectedRestaurantId: 'rest_mcd',
    defaultCategory: '正餐',
    fullSync: true,
  });

  // Items: 大麥克 update($75->$78), 麥克雞塊 update(新增10塊), 蘋果派 add, 舊停售漢堡 remove, 期間限定不誤刪
  const byName = new Map(bundle.items.map((i) => [i.name, i]));
  assert.equal(byName.get('大麥克')?.changeType, 'update');
  assert.equal(byName.get('麥克雞塊')?.changeType, 'update');
  assert.equal(byName.get('蘋果派')?.changeType, 'add');
  assert.equal(byName.get('舊停售漢堡')?.changeType, 'remove');
  assert.equal(byName.has('松露蕈菇安格斯黑牛堡'), false);

  // Extras: A經典配餐 update($65->$68), 中杯可樂 unchanged, 玉米湯 add, 已下架配餐 remove
  const exByName = new Map(bundle.extras.map((e) => [e.name, e]));
  assert.equal(exByName.get('A經典配餐')?.changeType, 'update');
  assert.equal(exByName.get('中杯可樂')?.changeType, 'unchanged');
  assert.equal(exByName.get('玉米湯')?.changeType, 'add');
  assert.equal(exByName.get('已下架配餐')?.changeType, 'remove');

  // OptionGroups parsed properly
  assert.deepEqual(bundle.optionGroupConfigs['配餐'], {
    applicableSubCategories: ['超值全餐主餐'],
    sortOrder: 1,
  });
  assert.deepEqual(bundle.optionGroupConfigs['套餐飲料'], {
    applicableSubCategories: ['超值全餐主餐'],
    dependsOnGroup: '配餐',
    required: true,
    sortOrder: 2,
  });
});

test('exportRestaurantToCsv 匯出後再解析應為零異動 round-trip', () => {
  const exported = exportRestaurantToCsv({
    restaurant: rest,
    items: existingItems.slice(0, 2),
    extras: existingExtras.slice(0, 2),
  });

  const reParsed = parseFullCsvMenuBundle({
    text: exported,
    existingItems: existingItems.slice(0, 2),
    existingExtras: existingExtras.slice(0, 2),
    selectedRestaurantId: 'rest_mcd',
    defaultCategory: '正餐',
    fullSync: true,
  });

  assert.equal(
    reParsed.items.every((i) => i.changeType === 'unchanged'),
    true,
  );
  assert.equal(
    reParsed.extras.every((e) => e.changeType === 'unchanged'),
    true,
  );
  assert.deepEqual(reParsed.optionGroupConfigs, rest.optionGroupConfigs);
});

test('parseFullCsvMenuBundle 正確合併未加引號的多逗號 Flavors（如 1+1 星級點與麥脆鷄腿）', () => {
  const csv = `RestaurantID,ItemID,SubCategory,ItemName,Flavors,Price
1,112,超值全餐主餐,麥脆鷄腿(2塊),原味,辣味,126
1,201,1+1星級點,50元星級點-麥香鷄,可樂,可樂zero,雪碧,檸檬風味紅茶,無糖綠茶,無糖紅茶,熱紅茶,50`;

  const bundle = parseFullCsvMenuBundle({
    text: csv,
    existingItems: [],
    existingExtras: [],
    selectedRestaurantId: 'rest_mcd',
    defaultCategory: '正餐',
  });

  assert.equal(bundle.items.length, 2);
  assert.equal(bundle.items[0].price, 126);
  assert.equal(bundle.items[0].flavors, '原味, 辣味');
  assert.equal(bundle.items[1].price, 50);
  assert.equal(
    bundle.items[1].flavors,
    '可樂, 可樂zero, 雪碧, 檸檬風味紅茶, 無糖綠茶, 無糖紅茶, 熱紅茶',
  );
});
