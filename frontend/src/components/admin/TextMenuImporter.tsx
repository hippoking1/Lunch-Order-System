import { useState, useMemo } from 'react';
import {
  FileText,
  Check,
  X,
  Zap,
  AlertTriangle,
  Sparkles,
  RefreshCw,
  Copy,
  Download,
  SlidersHorizontal,
} from 'lucide-react';
import classNames from 'classnames';
import { useStore } from '../../store';
import { useToast } from '../../hooks/useToast';
import {
  parseFullCsvMenuBundle,
  exportRestaurantToCsv,
} from '../../utils/csvMenuParser';
import type {
  OptionGroupConfig,
  ParsedExtraItem,
  ParsedMenuItem,
} from '../../types';

const SAMPLE_CSV = `RestaurantID,ItemID,SubCategory,ItemName,Flavors,Price
4,101,蘋果系列,蘋果香青,,70
4,102,蘋果系列,蘋果烏龍,,70
4,103,蘋果系列,蘋果青凍飲,,75
4,104,蘋果系列,奶蓋蘋果青,,80
4,201,草莓系列,草莓青茶,,75
4,202,草莓系列,烤糖奶蓋草莓奶綠,,80
4,203,草莓系列,烤糖奶蓋草莓紅,,80
4,204,草莓系列,草莓奶綠,,90
4,301,奶蓋系列,烤糖奶蓋紅,,60
4,302,奶蓋系列,海鹽奶蓋香綠・青・烏,,60
4,303,奶蓋系列,海鹽奶蓋紅茶,,70
4,304,奶蓋系列,烤糖奶蓋綠,,70
4,401,老賴招牌,老賴紅茶,,40
4,402,老賴招牌,手工豆漿,,55
4,403,老賴招牌,豆香紅茶,,60
4,404,老賴招牌,太后牛乳,,65
4,405,老賴招牌,珍珠紅茶,,45
4,406,老賴招牌,珍珠奶茶,,55
4,407,老賴招牌,烏梅紅茶,,50
4,408,老賴招牌,冬瓜檸檬,,55
4,501,醇原茶,醇原茶,,40
4,502,醇原茶,冷香青茶,,40
4,503,醇原茶,茉翠香綠,,40
4,504,醇原茶,青霧綠茶,,40
4,505,醇原茶,文清烏龍,,40
4,601,穀麥系列,冬檸穀麥,,40
4,602,穀麥系列,玄米穀麥茶,,40
4,603,穀麥系列,穀麥豆香,,55
4,604,穀麥系列,穀麥奶茶,,55
4,605,穀麥系列,穀麥太后牛乳,,65
4,701,醇茶調飲,鮮檸紅茶,,55
4,702,醇茶調飲,鮮檸青霧綠,,55
4,703,醇茶調飲,鮮檸香綠・青,,55
4,704,醇茶調飲,鮮檸珍珠奶茶,,65
4,705,醇茶調飲,樂多香綠・青,,55
4,801,醇冬瓜,熬煮冬瓜茶,,40
4,802,醇冬瓜,冬瓜冷香青,,40
4,803,醇冬瓜,冬瓜青霧,,40
4,804,醇冬瓜,冬瓜紅茶,,40
4,805,醇冬瓜,冬瓜香綠,,40
4,806,醇冬瓜,冬瓜太后牛乳,,65
4,807,醇冬瓜,香綠太后牛乳,,65
4,901,醇奶茶,珍珠太后牛乳,,70
4,902,醇奶茶,布丁太后牛乳,,75
4,903,醇奶茶,招牌奶茶,,55
4,904,醇奶茶,胚芽奶茶,,65
4,905,醇奶茶,椰果奶茶,,65
4,906,醇奶茶,布丁奶茶,,65
4,907,醇奶茶,香綠奶茶,,55
4,908,醇奶茶,珍珠奶綠,,55
4,909,醇奶茶,布丁綠奶,,65
4,910,醇奶茶,珍珠胚芽奶茶,,65
4,911,醇奶茶,冷香青茶,,40
4,912,醇奶茶,冷香青,,40
4,913,醇奶茶,茉翠香綠,,40
4,914,醇奶茶,青霧綠茶,,40
4,915,醇奶茶,文清烏龍,,40
4,1001,醇烏龍,冬瓜烏龍,,40
4,1002,醇烏龍,冰淇淋烏龍,,60
4,1003,醇烏龍,烏龍奶茶,,55
4,1004,醇烏龍,鮮檸烏龍,,55
4,1005,醇烏龍,樂多烏龍,,55
4,1006,醇烏龍,珍珠烏龍奶茶,,55
4,1007,醇烏龍,烏龍太后牛乳,,65
4,1008,醇烏龍,珍珠布丁奶茶,,70
4,1101,醇芝麻,黑芝麻豆漿,,65
4,1102,醇芝麻,黑芝麻奶茶,,65
4,1103,醇芝麻,黑芝麻珍珠奶茶,,70
4,1104,醇芝麻,黑芝麻胚芽奶茶,,75
4,1105,醇芝麻,黑芝麻太后牛乳,,80
4,1106,醇芝麻,黑芝麻珍珠太后牛乳,,85
4,1201,醇鮮果,鮮三果茶,,70
4,1202,醇鮮果,鮮百香雙Q,,70
4,1203,醇鮮果,鮮百香果綠,,65
4,1204,醇鮮果,鮮百香樂多,,65
4,1205,醇柳橙樂多,,70
4,1301,老賴冰粿室,冬檸冰粿飲,,65
4,1302,老賴冰粿室,烏龍冰粿奶茶,,65
4,1303,老賴冰粿室,珍珠冰粿奶茶,,65
4,1401,蜂蜜系列,蜂蜜冷香青,,55
4,1402,蜂蜜系列,蜂蜜香綠,,55
4,1403,蜂蜜系列,蜂蜜烏龍,,55
4,1404,蜂蜜系列,蜂蜜奶茶,,65
4,1501,冰淇淋系列,冰淇淋紅茶,,60
4,1502,冰淇淋系列,凍香冰淇淋紅茶,,65
4,1503,冰淇淋系列,冰淇淋奶茶,,70
4,1504,冰淇淋系列,凍香冰淇淋奶茶,,75
4,1601,醇茶包,茶後茶包－台灣精選紅茶,,99

RestaurantID,ItemID,PortionName,Price
4,401,杯,40
4,401,瓶,130
4,402,杯,55
4,402,瓶,175
4,403,杯,60
4,403,瓶,190
4,404,杯,65
4,404,瓶,205
4,408,杯,55
4,408,瓶,175
4,501,杯,40
4,501,瓶,130
4,502,杯,40
4,502,瓶,130
4,503,杯,40
4,503,瓶,130
4,504,杯,40
4,504,瓶,130
4,505,杯,40
4,505,瓶,130
4,601,杯,40
4,601,瓶,130
4,602,杯,40
4,602,瓶,130
4,603,杯,55
4,603,瓶,175
4,604,杯,55
4,604,瓶,175
4,605,杯,65
4,605,瓶,205
4,701,杯,55
4,701,瓶,175
4,702,杯,55
4,702,瓶,175
4,703,杯,55
4,703,瓶,175
4,704,杯,65
4,704,瓶,175
4,801,杯,40
4,801,瓶,130
4,802,杯,40
4,802,瓶,130
4,803,杯,40
4,803,瓶,130
4,804,杯,40
4,804,瓶,130
4,805,杯,40
4,805,瓶,130
4,806,杯,65
4,806,瓶,205
4,807,杯,65
4,807,瓶,205
4,901,杯,70
4,901,瓶,175
4,903,杯,55
4,903,瓶,175
4,907,杯,55
4,907,瓶,175
4,1001,杯,40
4,1001,瓶,130
4,1003,杯,55
4,1003,瓶,175
4,1004,杯,55
4,1004,瓶,175
4,1007,杯,65
4,1007,瓶,205`;

export default function TextMenuImporter({ initialRestaurantId }: { initialRestaurantId?: string } = {}) {
  const [text, setText] = useState('');
  const [selectedRestaurant, setSelectedRestaurant] = useState(initialRestaurantId || '__NONE__');
  const [fullSync, setFullSync] = useState(false);
  const [parsedItems, setParsedItems] = useState<ParsedMenuItem[]>([]);
  const [checkedItems, setCheckedItems] = useState<Set<number>>(new Set());
  const [parsedExtras, setParsedExtras] = useState<ParsedExtraItem[]>([]);
  const [checkedExtras, setCheckedExtras] = useState<Set<number>>(new Set());
  const [parsedGroupConfigs, setParsedGroupConfigs] = useState<
    Record<string, OptionGroupConfig>
  >({});
  const [applyGroupConfigs, setApplyGroupConfigs] = useState(true);
  const menuPayload = useStore((s) => s.menuPayload);
  const allRestaurants = useStore((s) => s.allRestaurants);
  const adminApplyChanges = useStore((s) => s.adminApplyChanges);
  const adminCleanupDuplicates = useStore((s) => s.adminCleanupDuplicates);
  const addToast = useToast((s) => s.addToast);
  const [cleaning, setCleaning] = useState(false);
  const [showUnchanged, setShowUnchanged] = useState(false);

  const restaurants = useMemo(
    () => (allRestaurants && allRestaurants.length > 0 ? allRestaurants : (menuPayload?.restaurants || [])),
    [allRestaurants, menuPayload],
  );

  const handleCopyGemPrompt = () => {
    const selectedObj = restaurants.find((r) => r.id === selectedRestaurant);
    const restName = selectedObj ? selectedObj.name : '此餐廳';
    const promptText = `角色任務：
你是一位精準的餐飲資料處理專家，專精於菜單 OCR 辨識、聯網查價與結構化資料轉換。請整理「${restName}」的最新菜單與價格，轉換為適合匯入訂餐系統的 CSV 資料表格。

資料來源規則（請依實際輸入自動判斷）：
- 【有附菜單圖片或文字】：以我提供的內容為主；若局部模糊或缺漏價格，請上網搜尋「台灣 ${restName} 最新菜單價格」交叉確認並補齊。
- 【未附圖片或文字】：請主動上網搜尋「台灣 ${restName} 最新菜單 價目表」（優先採用台灣官網或門市內用／外帶價，避免混用外送平台加價），整理常駐主力菜單與最新價格。
- 若我同時貼上「現有舊菜單 CSV」，請比對最新資訊後輸出更新後的完整 CSV。

具體指令與欄位需求：

第一部分：請輸出 MenuItems 表格（CSV 格式）
欄位依序為：
RestaurantID,ItemID,SubCategory,ItemName,Flavors,Price
- RestaurantID：直接填入 1 即可（系統匯入時會自動對齊${restName}，無需手動修改）
- ItemID：請依照 SubCategory 類別從 101, 102... 201, 202... 依序編號
- SubCategory：菜單上的分類小標題（如：泰式系列、經典茶飲、超值便當）
- ItemName：餐點名稱
- Flavors：若有口味選擇請列出，以頓號分隔（如：辣、不辣）或用雙引號包住逗號（如："辣,不辣"）；若無則留空
- Price：純數字（勿加 $ 或元）；若有不同份量填「最低」單價，無份量之分則填固定單價

第二部分：請輸出 ItemPortions 表格（CSV 格式）
注意：僅針對同一個餐點有不同份量（如：大/中/小、瓶裝/杯裝）才填寫此表。
欄位依序為：
RestaurantID,ItemID,PortionName,Price
- RestaurantID：直接填入 1
- ItemID：必須與上方 MenuItems 對應的 ItemID 完全一致
- PortionName：份量名稱（如：大、小、杯、瓶）
- Price：純數字，該份量對應的價格

約束條件：
1. 確保 ItemID 在兩張表中能正確對應，這是我系統份量關聯的關鍵。
2. 忽略菜單中的裝飾性文字、電話、地址或廣告標語。
3. 請先輸出可直接複製貼上的純 CSV 區塊（兩張表以空行分隔），Price 欄位一律維持純數字。
4. 若有不確定價格、僅查到外送價或文字模糊待確認的品項，請在 CSV 區塊「之後」另列清單提醒我，勿把 [待確認] 寫進 Price 數字欄。`;

    navigator.clipboard.writeText(promptText);
    addToast('success', `已複製「${restName}」專用 Gem Prompt（支援無圖聯網查價）！`);
  };

  const handleCopyFastFoodPrompt = () => {
    const selectedObj = restaurants.find((r) => r.id === selectedRestaurant);
    const restName = selectedObj ? selectedObj.name : '速食／複雜套餐餐廳';
    const promptText = `角色任務：
你是一位精準的餐飲資料建模專家。請整理「${restName}」的最新菜單與價格，轉換為本系統支援的「四表 CSV」格式，特別處理主餐、獨立份量、配餐/飲料加點與作用域/條件依賴規則。

資料來源規則（請依實際輸入自動判斷）：
- 【有附菜單圖片或文字】：以我提供的內容為準，缺漏或模糊處再上網補查台灣最新官方價格。
- 【未附圖片或文字】：請直接主動上網搜尋「台灣 ${restName} 最新菜單 價目表 配餐價格」（優先採用台灣官網／門市價，避免混用外送平台價；若有早餐與一般時段之分，若我未特別指定請預設整理午晚餐一般時段菜單）。
- 若我同時貼上「現有舊菜單 CSV」，請比對官網最新菜單與配餐價格後輸出更新版四表 CSV。

第一部分：MenuItems（主餐與單品）
欄位：RestaurantID,ItemID,SubCategory,ItemName,Flavors,Price
- RestaurantID 固定填 1；ItemID 依 SubCategory 編號 101, 102, 201, 202...
- SubCategory 請區分清楚（例：超值全餐主餐、1+1星級點、點心、飲品），以便下方套用作用域
- Flavors 用頓號分隔（例：原味、辣味）或以雙引號包住逗號（例："可樂,雪碧,紅茶"），切勿在無引號情況下混用半形逗號；1+1 優惠組合可將白區飲料放 Flavors
- Price 填單點最低價（純數字，勿加 $ 或文字）

第二部分：ItemPortions（僅有不同份量/塊數時填寫，例：4塊/6塊/10塊、小/中/大）
欄位：RestaurantID,ItemID,PortionName,Price

第三部分：Extras（單選配餐、套餐飲料、選麵包/醬料或複選加點）
欄位：RestaurantID,Group,Type,OptionName,Price
- Group：群組名稱（例：配餐、套餐飲料、副餐升級、額外加點）
- Type：single（單選）或 extra（複選）。注意：系統已內建「不加XX」選項，單選群組請勿另外建「單點(不選配餐)」這類空選項，並將非強制加購群組（如「配餐」）的 Required 設為 false
- Price：純數字加價金額（無須加價填 0）

第四部分：OptionGroups（規格群組作用域與條件依賴規則）
欄位：Group,ApplicableSubCategories,DependsOnGroup,Required,MaxSelect,FreeSelectCount,SortOrder
- ApplicableSubCategories：適用子分類，多個以 | 分隔（例：超值全餐主餐；留空＝全店通用）
- DependsOnGroup：依賴的上層單選群組名稱（例：套餐飲料 填 配餐，代表選了配餐才顯示）
- Required：true 或 false
- MaxSelect / FreeSelectCount / SortOrder：選填數字（例：配菜5選3免費則 MaxSelect=3, FreeSelectCount=3）

約束條件：
1. 請將四張表放在同一個純 CSV 程式碼區塊內，各表以一個空行分隔，方便我一鍵複製貼上匯入。
2. 所有 Price 欄位皆須為純數字，不要加 $、元或 [待確認]。
3. 若為聯網搜尋取得，請在 CSV 區塊「之後」簡短附上資料年份/來源與任何不確定（或僅查到外送價）的品項備註。`;

    navigator.clipboard.writeText(promptText);
    addToast('success', `已複製「${restName}」速食四表 Prompt（支援無圖聯網查價）！`);
  };

  const handleExportCurrentCsv = () => {
    const rest = restaurants.find((r) => r.id === selectedRestaurant);
    if (!rest) {
      addToast('error', '請先在下方選擇要匯出的餐廳');
      return;
    }
    const csv = exportRestaurantToCsv({
      restaurant: rest,
      items: menuPayload?.items || [],
      extras: menuPayload?.extras || [],
    });
    navigator.clipboard.writeText(csv);
    addToast(
      'success',
      `已複製「${rest.name}」現有完整菜單 CSV！可連同新菜單丟給 Gemini 精準比對更新`,
    );
  };

  const handleCleanupDuplicates = async () => {
    setCleaning(true);
    const targetRest = selectedRestaurant === '__NONE__' ? undefined : selectedRestaurant;
    const res = await adminCleanupDuplicates(targetRest);
    setCleaning(false);
    if (res.ok) {
      addToast(
        'success',
        `清理完成：移除 ${res.deletedCount || 0} 筆重複品項、${res.deletedPortionsCount || 0} 筆重複/孤兒份量`,
      );
    } else {
      addToast('error', res.error || '清理失敗');
    }
  };

  const handleParse = () => {
    if (!text.trim()) return;
    const items = menuPayload?.items || [];
    const extras = menuPayload?.extras || [];
    const targetRestObj = restaurants.find((r) => r.id === selectedRestaurant);
    const defaultCat = targetRestObj?.category || '正餐';

    const isCsv =
      text.toLowerCase().includes('restaurantid') ||
      text.toLowerCase().includes('itemid') ||
      text.toLowerCase().includes('optionname') ||
      text.toLowerCase().includes('applicablesubcategories');

    if (!isCsv && selectedRestaurant === '__NONE__') {
      addToast('error', '請選擇目標餐廳');
      return;
    }

    let bundle = parseFullCsvMenuBundle({
      text,
      existingItems: items,
      existingExtras: extras,
      selectedRestaurantId: selectedRestaurant,
      defaultCategory: defaultCat,
      fullSync,
    });

    if (
      isCsv &&
      selectedRestaurant === '__NONE__' &&
      bundle.items.length > 0 &&
      bundle.items[0].restaurantId
    ) {
      const detectedId = bundle.items[0].restaurantId;
      const exists = restaurants.find((r) => r.id === detectedId);
      if (exists) {
        setSelectedRestaurant(detectedId);
        bundle = parseFullCsvMenuBundle({
          text,
          existingItems: items,
          existingExtras: extras,
          selectedRestaurantId: detectedId,
          defaultCategory: exists.category || '正餐',
          fullSync,
        });
      }
    }

    setParsedItems(bundle.items);
    const changedIndices = bundle.items
      .map((item, i) => (item.changeType !== 'unchanged' ? i : -1))
      .filter((i) => i !== -1);
    setCheckedItems(new Set(changedIndices));

    setParsedExtras(bundle.extras);
    const changedExtraIndices = bundle.extras
      .map((ex, i) => (ex.changeType !== 'unchanged' ? i : -1))
      .filter((i) => i !== -1);
    setCheckedExtras(new Set(changedExtraIndices));

    setParsedGroupConfigs(bundle.optionGroupConfigs);
    setApplyGroupConfigs(Object.keys(bundle.optionGroupConfigs).length > 0);

    const groupCount = Object.keys(bundle.optionGroupConfigs).length;
    if (bundle.items.length === 0 && bundle.extras.length === 0 && groupCount === 0) {
      addToast('info', '未找到可比對的品項、加點或群組規則內容');
    } else {
      const summaryParts = [
        bundle.items.length > 0
          ? `餐點 ${bundle.items.length} 項（${changedIndices.length} 異動）`
          : '',
        bundle.extras.length > 0
          ? `配餐/加點 ${bundle.extras.length} 項（${changedExtraIndices.length} 異動）`
          : '',
        groupCount > 0 ? `群組規則 ${groupCount} 組` : '',
      ].filter(Boolean);
      addToast('success', `解析完成：${summaryParts.join(' · ')}`);
    }
  };

  const toggleItem = (idx: number) => {
    setCheckedItems((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const selectAll = () => {
    const changed = parsedItems
      .map((item, i) => (item.changeType !== 'unchanged' ? i : -1))
      .filter((i) => i !== -1);
    setCheckedItems(new Set(changed));
  };

  const deselectAll = () => {
    setCheckedItems(new Set());
  };

  const handleApply = async () => {
    const selectedItems = parsedItems.filter((_, i) => checkedItems.has(i));
    const selectedEx = parsedExtras.filter((_, i) => checkedExtras.has(i));
    const hasGroups =
      applyGroupConfigs && Object.keys(parsedGroupConfigs).length > 0;
    if (selectedItems.length === 0 && selectedEx.length === 0 && !hasGroups) {
      return;
    }

    const fallbackRestId =
      selectedRestaurant !== '__NONE__' ? selectedRestaurant : '4';

    const changesByRest = new Map<string, Array<Record<string, unknown>>>();
    const pushChange = (rid: string, ch: Record<string, unknown>) => {
      const list = changesByRest.get(rid) || [];
      list.push(ch);
      changesByRest.set(rid, list);
    };

    selectedItems.forEach((item) => {
      const rid = item.restaurantId || fallbackRestId;
      pushChange(rid, {
        type: item.changeType === 'sale' ? 'update' : item.changeType,
        itemId: item.itemId || item.matchedItemId || '',
        itemName: item.name,
        price: item.price,
        category: item.category,
        subCategory: item.subCategory,
        flavors: item.flavors,
        limitedType: item.limitedType,
        portions: item.portions,
      });
    });

    selectedEx.forEach((ex) => {
      const rid = ex.restaurantId || fallbackRestId;
      pushChange(rid, {
        type: ex.changeType,
        isExtra: true,
        itemId: ex.id || ex.matchedExtraId || '',
        itemName: ex.name,
        price: ex.price,
        extraGroup: ex.group,
        extraType: ex.type,
      });
    });

    if (hasGroups && !changesByRest.has(fallbackRestId)) {
      changesByRest.set(fallbackRestId, []);
    }

    let totalApplied = 0;

    for (const [restId, changes] of changesByRest.entries()) {
      const groupPayload =
        hasGroups && restId === fallbackRestId ? parsedGroupConfigs : undefined;
      const result = await adminApplyChanges(restId, changes, groupPayload);
      if (result.ok) {
        totalApplied +=
          changes.length + (groupPayload ? Object.keys(groupPayload).length : 0);
      } else {
        addToast('error', `餐廳 (${restId}) 套用失敗: ${result.error || '未知錯誤'}`);
      }
    }

    if (totalApplied > 0) {
      addToast('success', `成功套用 ${totalApplied} 項變更至系統！`);
      setText('');
      setParsedItems([]);
      setCheckedItems(new Set());
      setParsedExtras([]);
      setCheckedExtras(new Set());
      setParsedGroupConfigs({});
    }
  };

  const grouped = useMemo(() => {
    const map: Record<string, ParsedMenuItem[]> = {
      update: [],
      add: [],
      remove: [],
      sale: [],
      unchanged: [],
    };
    parsedItems.forEach((item) => {
      const ct = item.changeType || 'add';
      if (!map[ct]) map[ct] = [];
      map[ct].push(item);
    });
    return map;
  }, [parsedItems]);

  const typeConfig: Record<string, any> = {
    update: {
      label: '待審變更 / 內容與價格異動 (UPDATE)',
      icon: Zap,
      color: 'var(--warning)',
      badge: 'badge-warning',
    },
    add: {
      label: '新增品項 (ADD)',
      icon: Check,
      color: 'var(--success)',
      badge: 'badge-success',
    },
    remove: {
      label: '停售品項 (REMOVE)',
      icon: X,
      color: 'var(--error)',
      badge: 'badge-error',
    },
    sale: {
      label: '特價設定 (SALE)',
      icon: AlertTriangle,
      color: 'var(--primary)',
      badge: 'badge-primary',
    },
    unchanged: {
      label: '內容完全一致 (無須變更)',
      icon: Check,
      color: 'var(--text-muted)',
      badge: 'badge-default',
    },
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Input Section */}
      <div className="card">
        <div className="flex justify-between items-center flex-wrap gap-2 mb-3">
          <div className="h3">
            <FileText size={16} strokeWidth={1.5} />
            貼上菜單內容 / 雙表格 CSV
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleCleanupDuplicates}
              disabled={cleaning}
              title="立即掃描並清理重複品項與重複/孤兒份量"
            >
              <RefreshCw size={14} strokeWidth={1.5} className={cleaning ? 'animate-spin' : undefined} />
              清理重複品項與份量
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setText(SAMPLE_CSV);
                setSelectedRestaurant('4');
                addToast('info', '已帶入老賴茶棧 CSV 測試範例');
              }}
            >
              <Sparkles size={14} strokeWidth={1.5} /> 帶入老賴 CSV 範例
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm flex items-center gap-1"
              onClick={handleCopyGemPrompt}
              title="複製一般餐廳雙表 CSV 分析 Prompt"
            >
              <Copy size={14} strokeWidth={1.5} /> 一般 Gem Prompt
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm flex items-center gap-1"
              onClick={handleCopyFastFoodPrompt}
              title="複製速食／複雜套餐四表 CSV（含配餐與作用域依賴）Prompt"
            >
              <SlidersHorizontal size={14} strokeWidth={1.5} /> 速食四表 Prompt
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm flex items-center gap-1"
              onClick={handleExportCurrentCsv}
              disabled={selectedRestaurant === '__NONE__'}
              title="匯出所選餐廳現有完整四表 CSV，方便貼給 AI 比對新菜單更新"
            >
              <Download size={14} strokeWidth={1.5} /> 匯出現有菜單 CSV
            </button>
          </div>
        </div>
        <p className="caption mb-2">
          支援四表 CSV（<code>MenuItems</code> / <code>ItemPortions</code> / <code>Extras</code> 套餐加點 / <code>OptionGroups</code> 作用域與依賴規則），也完全相容舊版雙表 CSV 與純文字菜單。
        </p>
        <div style={{ background: 'var(--primary-muted)', border: '1px solid var(--divider-strong)', padding: '8px 12px', borderRadius: 8, fontSize: 12, marginBottom: 12, color: 'var(--text-secondary)' }}>
          <b>智慧解耦提示</b>：只要在下方選單選好目標餐廳，CSV 內的 <code>RestaurantID</code>（無論填 1、30 或任意值）系統皆會<b>自動套用至該餐廳</b>，且份量以 <code>ItemID</code> 自動關聯，完全無需手動修改隨機 ID。
        </div>

        <div
          className="flex gap-3 mb-3 items-center"
          style={{ flexWrap: 'wrap' }}
        >
          <select
            value={selectedRestaurant}
            onChange={(e) => setSelectedRestaurant(e.target.value)}
            style={{ maxWidth: 280 }}
          >
            <option value="__NONE__">自動偵測 / 選擇餐廳...</option>
            {restaurants.map((r, idx) => (
              <option key={r.id} value={r.id}>
                #{idx + 1} {r.name} {(r as any).isActive === false ? '(已下架)' : ''} (ID: {r.id})
              </option>
            ))}
          </select>
          <button
            className="btn btn-primary"
            onClick={handleParse}
            disabled={!text.trim()}
          >
            <FileText size={16} /> 比對現有菜單 & 匯入待審變更
          </button>
          <label className="curated-toggle-row" style={{ fontSize: 12 }}>
            <input
              type="checkbox"
              checked={fullSync}
              onChange={(e) => setFullSync(e.target.checked)}
            />
            <span>完整換季同步（未出現的常規品項自動列為停售，保留期間限定）</span>
          </label>
        </div>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            '請貼上 CSV 文字或菜單列表...\n\n範例：\nRestaurantID,ItemID,SubCategory,ItemName,Flavors,Price\n4,101,蘋果系列,蘋果香青,,70\n...\n\nRestaurantID,ItemID,PortionName,Price\n4,401,杯,40\n4,401,瓶,130'
          }
          rows={10}
          style={{
            resize: 'vertical',
            minHeight: 220,
            fontFamily: 'var(--font-mono)',
            fontSize: 13,
            lineHeight: 1.5,
          }}
        />
      </div>

      {/* Pending Changes Review Section */}
      {(parsedItems.length > 0 ||
        parsedExtras.length > 0 ||
        Object.keys(parsedGroupConfigs).length > 0) && (
        <div className="card animate-slide-up" style={{ border: '1px solid var(--primary)' }}>
          <div className="flex justify-between items-center flex-wrap gap-3 mb-3">
            <div>
              <div className="h3 flex items-center gap-2" style={{ color: 'var(--primary)' }}>
                <RefreshCw size={16} strokeWidth={1.5} />
                待審變更審視面板 (Pending Changes)
              </div>
              <p className="caption mt-1">
                共有 <b>{parsedItems.length}</b> 項比對結果，勾選欲調整之內容後點擊下方按鈕以批次套用至資料庫。
              </p>
            </div>
            <div className="flex gap-2 items-center flex-wrap">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleCleanupDuplicates}
                disabled={cleaning}
                title="掃描同餐廳重複品項與重複/孤兒份量並一鍵清除"
              >
                {cleaning ? <RefreshCw size={14} className="animate-spin" /> : '一鍵清理重複品項與份量'}
              </button>
              <button className="btn btn-ghost btn-sm" onClick={selectAll}>
                全選異動
              </button>
              <button className="btn btn-ghost btn-sm" onClick={deselectAll}>
                取消全選
              </button>
              <span className="caption font-semibold">
                ({checkedItems.size} / {parsedItems.filter(p => p.changeType !== 'unchanged').length} 待更新)
              </span>
            </div>
          </div>

          {(['update', 'add', 'sale', 'remove'] as const).map((type) => {
            const items = grouped[type];
            if (!items || items.length === 0) return null;
            const config = typeConfig[type];
            const Icon = config.icon;

            return (
              <div key={type} className="mb-4">
                <div className="flex items-center gap-2 mb-2">
                  <Icon size={16} style={{ color: config.color }} />
                  <span
                    className="font-semibold"
                    style={{ color: config.color }}
                  >
                    {config.label}
                  </span>
                  <span className={classNames('badge', config.badge)}>
                    {items.length} 項
                  </span>
                </div>
                <div className="flex flex-col gap-2">
                  {items.map((item) => {
                    const globalIdx = parsedItems.indexOf(item);
                    const isChecked = checkedItems.has(globalIdx);
                    const hasDiffs = item.fieldDiffs && item.fieldDiffs.length > 0;

                    return (
                      <div
                        key={globalIdx}
                        className={classNames('parsed-item-row flex flex-col gap-1', {
                          checked: isChecked,
                        })}
                        style={{
                          padding: '10px 14px',
                          borderRadius: 8,
                          border: isChecked ? '1px solid var(--primary)' : '1px solid var(--glass-border)',
                          background: isChecked ? 'rgba(var(--primary-rgb), 0.05)' : 'transparent',
                        }}
                        onClick={() => toggleItem(globalIdx)}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleItem(globalIdx)}
                            className="checkbox-styled"
                            onClick={(e) => e.stopPropagation()}
                          />
                          {item.itemId && (
                            <span className="badge badge-outline mono" style={{ fontSize: 12 }}>
                              ID: {item.itemId}
                            </span>
                          )}
                          <span className="font-semibold flex-1 text-base">
                            {item.name}
                          </span>
                          {item.subCategory && (
                            <span className="badge badge-secondary" style={{ fontSize: 12 }}>
                              {item.subCategory}
                            </span>
                          )}
                          <span className="mono font-semibold" style={{ color: config.color }}>
                            ${item.price}
                          </span>
                        </div>

                        {/* Detailed Field Diffs */}
                        {hasDiffs ? (
                          <div className="flex flex-wrap gap-2 mt-1" style={{ paddingLeft: 28 }}>
                            {item.fieldDiffs?.map((diff, di) => (
                              <div
                                key={di}
                                className="flex items-center gap-1"
                                style={{
                                  background: 'var(--bg-tertiary)',
                                  border: '1px solid var(--divider-strong)',
                                  padding: '3px 10px',
                                  borderRadius: 'var(--radius-xs)',
                                  fontSize: 12,
                                }}
                              >
                                <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>
                                  {diff.label}:
                                </span>
                                <span className="mono" style={{ color: 'var(--error)', textDecoration: 'line-through', opacity: 0.85 }}>
                                  {diff.oldVal}
                                </span>
                                <span style={{ color: 'var(--text-muted)' }}>→</span>
                                <span className="mono" style={{ color: 'var(--success)', fontWeight: 600 }}>
                                  {diff.newVal}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : item.portions && item.portions.length > 0 ? (
                          <div className="caption text-muted" style={{ fontSize: 12, paddingLeft: 28 }}>
                            <b>獨立份量：</b>
                            <span className="mono">
                              {item.portions.map((p) => `${p.name} $${p.price}`).join(' · ')}
                            </span>
                          </div>
                        ) : null}

                        {/* Priority Tag Selection for New/Updated items */}
                        <div className="flex items-center gap-2 pl-7 mt-1" onClick={(e) => e.stopPropagation()}>
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>優先排序標記：</span>
                          {(['期間限定', '新品上市', '店長推薦'] as const).map((tag) => {
                            const isTagged = item.limitedType === tag;
                            return (
                              <button
                                key={tag}
                                type="button"
                                className={classNames('btn btn-xs', {
                                  'btn-primary': isTagged,
                                  'btn-ghost': !isTagged,
                                })}
                                style={{
                                  fontSize: 11,
                                  padding: '1px 6px',
                                  height: 20,
                                  borderRadius: 10,
                                  border: isTagged ? 'none' : '1px dashed var(--glass-border)',
                                }}
                                onClick={() => {
                                  setParsedItems((prev) =>
                                    prev.map((pi, idx) =>
                                      idx === globalIdx
                                        ? { ...pi, limitedType: isTagged ? '' : tag }
                                        : pi,
                                    ),
                                  );
                                }}
                              >
                                {tag}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Unchanged Items Accordion */}
          {grouped.unchanged && grouped.unchanged.length > 0 && (
            <div
              className="mb-4 p-3"
              style={{
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px dashed var(--glass-border)',
                borderRadius: 8,
              }}
            >
              <div
                className="flex justify-between items-center cursor-pointer"
                onClick={() => setShowUnchanged(!showUnchanged)}
              >
                <div className="flex items-center gap-2">
                  <Check size={16} style={{ color: 'var(--text-muted)' }} />
                  <span className="font-semibold text-sm" style={{ color: 'var(--text-muted)' }}>
                    內容完全一致 / 無須變更 (UNCHANGED)
                  </span>
                  <span className="badge badge-default" style={{ fontSize: 11 }}>
                    {grouped.unchanged.length} 項
                  </span>
                </div>
                <span className="caption" style={{ color: 'var(--primary)', cursor: 'pointer' }}>
                  {showUnchanged ? '點擊折疊 ▲' : '點擊展開查看 ▼'}
                </span>
              </div>

              {showUnchanged && (
                <div className="flex flex-col gap-1.5 mt-3 pt-3" style={{ borderTop: '1px solid var(--glass-border)' }}>
                  {grouped.unchanged.map((item, ui) => (
                    <div
                      key={ui}
                      className="flex items-center justify-between text-xs py-1 px-2"
                      style={{ opacity: 0.7 }}
                    >
                      <span className="mono">ID: {item.itemId || item.matchedItemId || '-'}</span>
                      <span className="font-medium flex-1 px-3">{item.name}</span>
                      <span>{item.subCategory || '-'}</span>
                      <span className="mono px-3 font-semibold">${item.price}</span>
                      <span className="badge badge-default" style={{ fontSize: 10 }}>完全一致</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Parsed Extras Diff Section */}
          {parsedExtras.filter((e) => e.changeType !== 'unchanged').length > 0 && (
            <div className="mb-4">
              <div className="flex items-center gap-2 mb-2">
                <SlidersHorizontal size={15} style={{ color: 'var(--primary)' }} />
                <span className="font-semibold text-sm">
                  配餐 / 加點項目異動 (Extras)
                </span>
                <span className="badge badge-primary" style={{ fontSize: 11 }}>
                  {parsedExtras.filter((e) => e.changeType !== 'unchanged').length} 項
                </span>
              </div>
              <div className="flex flex-col gap-2">
                {parsedExtras.map((ex, idx) => {
                  if (ex.changeType === 'unchanged') return null;
                  const isChecked = checkedExtras.has(idx);
                  const badgeCls =
                    ex.changeType === 'add'
                      ? 'badge-success'
                      : ex.changeType === 'remove'
                        ? 'badge-error'
                        : 'badge-warning';
                  return (
                    <div
                      key={`ex-${idx}-${ex.group}-${ex.name}`}
                      className="flex items-center justify-between gap-2 p-2"
                      style={{
                        borderRadius: 'var(--radius-sm)',
                        border: isChecked
                          ? '1px solid var(--primary)'
                          : '1px solid var(--divider)',
                        background: isChecked
                          ? 'var(--primary-muted)'
                          : 'var(--surface)',
                        cursor: 'pointer',
                      }}
                      onClick={() => {
                        setCheckedExtras((prev) => {
                          const next = new Set(prev);
                          if (next.has(idx)) next.delete(idx);
                          else next.add(idx);
                          return next;
                        });
                      }}
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          style={{ width: 16, height: 16, accentColor: 'var(--primary)' }}
                        />
                        <span className={classNames('badge', badgeCls)} style={{ fontSize: 10 }}>
                          {ex.changeType.toUpperCase()}
                        </span>
                        <span className="badge badge-default" style={{ fontSize: 11 }}>
                          {ex.group} · {ex.type === 'single' ? '單選' : '複選'}
                        </span>
                        <span className="font-semibold">{ex.name}</span>
                      </div>
                      <span className="mono font-semibold">
                        {ex.oldPrice !== undefined && ex.oldPrice !== ex.price ? (
                          <>
                            <s className="text-muted" style={{ marginRight: 6 }}>
                              +${ex.oldPrice}
                            </s>
                            <span style={{ color: 'var(--success)' }}>
                              +${ex.price}
                            </span>
                          </>
                        ) : (
                          `+$${ex.price}`
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Parsed OptionGroup Rules Preview */}
          {Object.keys(parsedGroupConfigs).length > 0 && (
            <div className="mb-4 p-3" style={{ borderRadius: 8, border: '1px solid var(--glass-border-hover)', background: 'var(--surface)' }}>
              <label className="curated-toggle-row mb-2" style={{ fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={applyGroupConfigs}
                  onChange={(e) => setApplyGroupConfigs(e.target.checked)}
                />
                <span>
                  同步套用 {Object.keys(parsedGroupConfigs).length} 組規格群組規則（作用域 / 依賴 / 必選）
                </span>
              </label>
              <div className="flex flex-col gap-1">
                {Object.entries(parsedGroupConfigs).map(([grp, cfg]) => (
                  <div key={grp} className="label flex items-center gap-2 flex-wrap">
                    <b style={{ color: 'var(--text-primary)' }}>{grp}</b>
                    {cfg.applicableSubCategories && cfg.applicableSubCategories.length > 0 && (
                      <span>· 限子分類：{cfg.applicableSubCategories.join('、')}</span>
                    )}
                    {cfg.dependsOnGroup && (
                      <span>· 依賴：{cfg.dependsOnGroup}</span>
                    )}
                    {cfg.required && <span style={{ color: 'var(--error)' }}>· 必選</span>}
                    {cfg.maxSelect && <span>· 最多 {cfg.maxSelect} 項</span>}
                    {cfg.freeSelectCount && <span>· 前 {cfg.freeSelectCount} 項免費</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          <hr className="divider" />
          <div className="flex gap-3 justify-end items-center flex-wrap">
            <span className="caption">
              即將套用 <b>{checkedItems.size}</b> 項餐點
              {checkedExtras.size > 0 ? ` + ${checkedExtras.size} 項配餐/加點` : ''}
              {applyGroupConfigs && Object.keys(parsedGroupConfigs).length > 0
                ? ` + ${Object.keys(parsedGroupConfigs).length} 組群組規則`
                : ''}
            </span>
            <button
              className="btn btn-ghost"
              onClick={() => {
                setParsedItems([]);
                setCheckedItems(new Set());
                setParsedExtras([]);
                setCheckedExtras(new Set());
                setParsedGroupConfigs({});
              }}
            >
              取消
            </button>
            <button
              className="btn btn-primary"
              onClick={handleApply}
              disabled={
                checkedItems.size === 0 &&
                checkedExtras.size === 0 &&
                !(applyGroupConfigs && Object.keys(parsedGroupConfigs).length > 0)
              }
            >
              <Check size={16} /> 確認並套用變更
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
