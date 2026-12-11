import { useState, useMemo } from 'react';
import classNames from 'classnames';
import {
  Store,
  Plus,
  Search,
  Phone,
  Edit2,
  Check,
  X,
  FileText,
  ListFilter,
  Eye,
  Sparkles,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';
import { useStore } from '../../store';
import { useToast } from '../../hooks/useToast';
import { SWEETNESS_OPTIONS, ICE_OPTIONS } from '../../constants';
import type { Category, Restaurant, RestaurantOrderingMode } from '../../types';
import Modal from '../common/Modal';

function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  return /^https?:\/\/\S+/i.test(url.trim());
}

interface Props {
  onNavigateToImport: (restaurantId: string) => void;
  onNavigateToItems: (restaurantId: string) => void;
}

export default function RestaurantManager({
  onNavigateToImport,
  onNavigateToItems,
}: Props) {
  const menuPayload = useStore((s) => s.menuPayload);
  const allRestaurantsFromStore = useStore((s) => s.allRestaurants);
  const adminAddRestaurant = useStore((s) => s.adminAddRestaurant);
  const adminUpdateRestaurant = useStore((s) => s.adminUpdateRestaurant);
  const adminToggleRestaurantActive = useStore(
    (s) => s.adminToggleRestaurantActive,
  );
  const adminUpdateRestaurantCustomOptions = useStore(
    (s) => s.adminUpdateRestaurantCustomOptions,
  );
  const addToast = useToast((s) => s.addToast);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('__ALL__');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'all'>('active');
  const [addingRest, setAddingRest] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form states
  const [newRest, setNewRest] = useState<{
    name: string;
    category: Category;
    telephone: string;
    menuUrl: string;
    menuNote: string;
    orderingMode: RestaurantOrderingMode;
  }>({
    name: '',
    category: '正餐',
    telephone: '',
    menuUrl: '',
    menuNote: '',
    orderingMode: 'standard',
  });

  const [editForm, setEditForm] = useState<{
    name: string;
    category: Category;
    telephone: string;
    menuUrl: string;
    menuNote: string;
    orderingMode: RestaurantOrderingMode;
  }>({
    name: '',
    category: '正餐',
    telephone: '',
    menuUrl: '',
    menuNote: '',
    orderingMode: 'standard',
  });

  // Success guide modal after adding
  const [createdRestInfo, setCreatedRestInfo] = useState<{
    id: string;
    name: string;
  } | null>(null);

  // Drink options modal state
  const [customizingDrinkRest, setCustomizingDrinkRest] = useState<Restaurant | null>(null);
  const [sweetnessList, setSweetnessList] = useState<string[]>([]);
  const [iceList, setIceList] = useState<string[]>([]);
  const [newSweetItem, setNewSweetItem] = useState('');
  const [newIceItem, setNewIceItem] = useState('');
  const [dragSweetIdx, setDragSweetIdx] = useState<number | null>(null);
  const [dragIceIdx, setDragIceIdx] = useState<number | null>(null);

  const moveSweetness = (index: number, direction: 'left' | 'right') => {
    const targetIndex = direction === 'left' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= sweetnessList.length) return;
    const next = [...sweetnessList];
    const temp = next[index];
    next[index] = next[targetIndex];
    next[targetIndex] = temp;
    setSweetnessList(next);
  };

  const moveIce = (index: number, direction: 'left' | 'right') => {
    const targetIndex = direction === 'left' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= iceList.length) return;
    const next = [...iceList];
    const temp = next[index];
    next[index] = next[targetIndex];
    next[targetIndex] = temp;
    setIceList(next);
  };

  const handleOpenDrinkOptions = (r: Restaurant) => {
    setCustomizingDrinkRest(r);
    setSweetnessList(
      r.sweetnessOptions && r.sweetnessOptions.length > 0
        ? [...r.sweetnessOptions]
        : [...SWEETNESS_OPTIONS],
    );
    setIceList(
      r.iceOptions && r.iceOptions.length > 0
        ? [...r.iceOptions]
        : [...ICE_OPTIONS],
    );
    setNewSweetItem('');
    setNewIceItem('');
    setDragSweetIdx(null);
    setDragIceIdx(null);
  };

  const handleSaveDrinkOptions = async () => {
    if (!customizingDrinkRest) return;
    const res = await adminUpdateRestaurantCustomOptions({
      restaurantId: customizingDrinkRest.id,
      sweetnessOptions: sweetnessList,
      iceOptions: iceList,
    });
    if (res.ok) {
      addToast('success', `已儲存「${customizingDrinkRest.name}」的甜度冰塊規格！`);
      setCustomizingDrinkRest(null);
    } else {
      addToast('error', res.error || '儲存失敗');
    }
  };

  const handleResetDrinkDefaults = () => {
    setSweetnessList([...SWEETNESS_OPTIONS]);
    setIceList([...ICE_OPTIONS]);
    addToast('info', '已重置為系統預設選項，請點擊「儲存規格」生效');
  };

  const restaurants = useMemo(() => {
    if (allRestaurantsFromStore && allRestaurantsFromStore.length > 0) {
      return allRestaurantsFromStore;
    }
    return menuPayload?.restaurants || [];
  }, [allRestaurantsFromStore, menuPayload]);

  const activeCount = useMemo(
    () => restaurants.filter((r) => (r as any).isActive !== false).length,
    [restaurants]
  );
  const inactiveCount = useMemo(
    () => restaurants.filter((r) => (r as any).isActive === false).length,
    [restaurants]
  );

  const items = menuPayload?.items || [];

  // Count items per restaurant
  const itemCountMap = useMemo(() => {
    const map: Record<string, number> = {};
    items.forEach((item) => {
      map[item.restaurantId] = (map[item.restaurantId] || 0) + 1;
    });
    return map;
  }, [items]);

  // Filter restaurants
  const filteredRestaurants = useMemo(() => {
    return restaurants.filter((r) => {
      const matchStatus =
        statusFilter === 'all'
          ? true
          : statusFilter === 'active'
          ? (r as any).isActive !== false
          : (r as any).isActive === false;
      const matchCat =
        selectedCategory === '__ALL__' || r.category === selectedCategory;
      const matchSearch =
        !search ||
        r.name.toLowerCase().includes(search.toLowerCase()) ||
        (r.category && r.category.includes(search));
      return matchStatus && matchCat && matchSearch;
    });
  }, [restaurants, statusFilter, selectedCategory, search]);

  const handleAddRestaurant = async () => {
    if (!newRest.name.trim()) return;
    if (newRest.menuUrl.trim() && !isSafeHttpUrl(newRest.menuUrl)) {
      addToast('error', '外部菜單網址須以 http:// 或 https:// 開頭');
      return;
    }
    const res = await adminAddRestaurant({
      name: newRest.name.trim(),
      category: newRest.category,
      telephone: newRest.telephone.trim(),
      menuUrl: newRest.menuUrl.trim(),
      menuNote: newRest.menuNote.trim(),
      orderingMode: newRest.orderingMode,
    });

    if (res.ok) {
      addToast('success', `成功新增餐廳「${newRest.name.trim()}」`);
      setAddingRest(false);
      setCreatedRestInfo({
        id: res.restaurantId || '',
        name: newRest.name.trim(),
      });
      setNewRest({
        name: '',
        category: '正餐',
        telephone: '',
        menuUrl: '',
        menuNote: '',
        orderingMode: 'standard',
      });
    } else {
      addToast('error', res.error || '新增失敗');
    }
  };

  const handleStartEdit = (r: (typeof restaurants)[0]) => {
    setEditingId(r.id);
    setEditForm({
      name: r.name,
      category: r.category || '正餐',
      telephone: r.telephone || '',
      menuUrl: r.menuUrl || '',
      menuNote: r.menuNote || '',
      orderingMode: r.orderingMode === 'custom_only' ? 'custom_only' : 'standard',
    });
  };

  const handleSaveEdit = async (restaurantId: string) => {
    if (!editForm.name.trim()) return;
    if (editForm.menuUrl.trim() && !isSafeHttpUrl(editForm.menuUrl)) {
      addToast('error', '外部菜單網址須以 http:// 或 https:// 開頭');
      return;
    }
    const res = await adminUpdateRestaurant({
      restaurantId,
      name: editForm.name.trim(),
      category: editForm.category,
      telephone: editForm.telephone.trim(),
      menuUrl: editForm.menuUrl.trim(),
      menuNote: editForm.menuNote.trim(),
      orderingMode: editForm.orderingMode,
    });

    if (res.ok) {
      addToast('success', `已更新「${editForm.name.trim()}」資訊`);
      setEditingId(null);
    } else {
      addToast('error', res.error || '更新失敗');
    }
  };

  const handleToggleActive = async (restaurantId: string, currentActive: boolean) => {
    const res = await adminToggleRestaurantActive(restaurantId, !currentActive);
    if (res.ok) {
      addToast('info', !currentActive ? '餐廳已啟用上架' : '餐廳已下架停用');
    } else {
      addToast('error', res.error || '操作失敗');
    }
  };

  return (
    <div className="flex flex-col gap-4 animate-fade-in">
      {/* Top Toolbar */}
      <div className="card">
        <div className="flex flex-wrap gap-3 items-center justify-between">
          <div className="flex items-center gap-2">
            <Store size={22} style={{ color: 'var(--primary)' }} />
            <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>
              餐廳管理與維護
            </h2>
            <span
              className="badge badge-default"
              style={{ fontSize: 12, marginLeft: 4 }}
            >
              共 {restaurants.length} 家 (上架中 {activeCount}，已下架 {inactiveCount})
            </span>
          </div>

          <button
            className="btn btn-primary flex items-center gap-2"
            onClick={() => {
              setAddingRest(!addingRest);
              setCreatedRestInfo(null);
            }}
          >
            <Plus size={16} /> 新增餐廳
          </button>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3 items-center mt-4">
          {/* Status Tabs */}
          <div className="segmented-control" style={{ maxWidth: 320 }}>
            <button
              type="button"
              className={classNames('segmented-item', {
                active: statusFilter === 'active',
              })}
              onClick={() => setStatusFilter('active')}
              style={{ fontSize: 13, padding: '6px 12px' }}
            >
              上架中 ({activeCount})
            </button>
            <button
              type="button"
              className={classNames('segmented-item', {
                active: statusFilter === 'inactive',
              })}
              onClick={() => setStatusFilter('inactive')}
              style={{ fontSize: 13, padding: '6px 12px' }}
            >
              已下架 ({inactiveCount})
            </button>
            <button
              type="button"
              className={classNames('segmented-item', {
                active: statusFilter === 'all',
              })}
              onClick={() => setStatusFilter('all')}
              style={{ fontSize: 13, padding: '6px 12px' }}
            >
              全部 ({restaurants.length})
            </button>
          </div>

          {/* Category tabs */}
          <div className="segmented-control" style={{ maxWidth: 340 }}>
            {['__ALL__', '正餐', '飲料', '甜點'].map((cat) => (
              <button
                key={cat}
                type="button"
                className={classNames('segmented-item', {
                  active: selectedCategory === cat,
                })}
                onClick={() => setSelectedCategory(cat)}
                style={{ fontSize: 13, padding: '6px 14px' }}
              >
                {cat === '__ALL__' ? '全部分類' : cat}
              </button>
            ))}
          </div>

          {/* Search bar */}
          <div className="search-bar flex-1" style={{ minWidth: 180 }}>
            <Search size={16} className="search-icon" />
            <input
              type="text"
              placeholder="搜尋餐廳名稱..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Add Restaurant Form */}
      {addingRest && (
        <div className="card card-section animate-slide-up" style={{ border: '1.5px solid var(--primary-muted)' }}>
          <div className="flex items-center justify-between mb-3">
            <div className="h3 flex items-center gap-2" style={{ color: 'var(--primary)' }}>
              <Plus size={18} /> 新增合作餐廳
            </div>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => setAddingRest(false)}
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex flex-wrap gap-3">
            <div style={{ flex: 2, minWidth: 180 }}>
              <label className="caption mb-1 block" style={{ color: 'var(--text-secondary)' }}>
                餐廳名稱 *
              </label>
              <input
                placeholder="例如：大同小館、五十嵐"
                value={newRest.name}
                onChange={(e) => setNewRest({ ...newRest, name: e.target.value })}
                autoFocus
              />
            </div>

            <div style={{ width: 140 }}>
              <label className="caption mb-1 block" style={{ color: 'var(--text-secondary)' }}>
                分類 *
              </label>
              <select
                value={newRest.category}
                onChange={(e) =>
                  setNewRest({ ...newRest, category: e.target.value as Category })
                }
              >
                <option value="正餐">正餐</option>
                <option value="飲料">飲料</option>
                <option value="甜點">甜點</option>
              </select>
            </div>

            <div style={{ flex: 1.5, minWidth: 160 }}>
              <label className="caption mb-1 block" style={{ color: 'var(--text-secondary)' }}>
                叫餐電話 (選填)
              </label>
              <input
                placeholder="例如：02-12345678"
                value={newRest.telephone}
                onChange={(e) =>
                  setNewRest({ ...newRest, telephone: e.target.value })
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3 mt-3">
            <div style={{ flex: 2, minWidth: 200 }}>
              <label className="caption mb-1 block" style={{ color: 'var(--text-secondary)' }}>
                外部最新菜單連結 (選填，適合高頻換菜/官網菜單)
              </label>
              <input
                placeholder="https://...（官網、FB、LINE 或外送平台網址）"
                value={newRest.menuUrl}
                onChange={(e) => setNewRest({ ...newRest, menuUrl: e.target.value })}
              />
            </div>

            <div style={{ flex: 1.5, minWidth: 180 }}>
              <label className="caption mb-1 block" style={{ color: 'var(--text-secondary)' }}>
                點餐模式
              </label>
              <select
                value={newRest.orderingMode}
                onChange={(e) =>
                  setNewRest({
                    ...newRest,
                    orderingMode: e.target.value as RestaurantOrderingMode,
                  })
                }
              >
                <option value="standard">標準菜單模式</option>
                <option value="custom_only">高頻變動／外部菜單輕量模式（置頂自填＋今日跟單）</option>
              </select>
            </div>
          </div>

          <div className="mt-3">
            <label className="caption mb-1 block" style={{ color: 'var(--text-secondary)' }}>
              前台點餐公告 / 說明 (選填)
            </label>
            <input
              placeholder="例如：每日換菜，請先點上方連結確認今日主菜後自填或跟單"
              value={newRest.menuNote}
              onChange={(e) => setNewRest({ ...newRest, menuNote: e.target.value })}
            />
          </div>

          <div className="flex justify-end gap-3 mt-4">
            <button
              className="btn btn-ghost"
              onClick={() => setAddingRest(false)}
            >
              取消
            </button>
            <button
              className="btn btn-primary flex items-center gap-1"
              disabled={!newRest.name.trim()}
              onClick={handleAddRestaurant}
            >
              <Check size={16} /> 確認新增
            </button>
          </div>
        </div>
      )}

      {/* Success Next Steps Guide Banner */}
      {createdRestInfo && (
        <div
          className="card animate-slide-up"
          style={{
            background: 'var(--primary-muted)',
            border: '1px solid var(--primary)',
            padding: '20px 24px',
          }}
        >
          <div className="flex items-center gap-2 mb-2" style={{ color: 'var(--primary)', fontWeight: 600 }}>
            <Sparkles size={18} strokeWidth={1.5} /> 餐廳「{createdRestInfo.name}」已建立完成，接下來：
          </div>
          <p style={{ fontSize: 14, color: 'var(--text-primary)', margin: '0 0 16px 0' }}>
            你現在可以為這家新餐廳匯入菜單或新增餐點，請選擇操作方式：
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              className="btn btn-primary flex items-center gap-2"
              onClick={() => onNavigateToImport(createdRestInfo.id)}
            >
              <FileText size={16} strokeWidth={1.5} /> 立即文字/CSV匯入菜單
            </button>
            <button
              className="btn btn-outline flex items-center gap-2"
              onClick={() => onNavigateToItems(createdRestInfo.id)}
            >
              <ListFilter size={16} strokeWidth={1.5} /> 手動新增菜單品項
            </button>
            <button
              className="btn btn-ghost"
              onClick={() => setCreatedRestInfo(null)}
            >
              稍後再建
            </button>
          </div>
        </div>
      )}

      {/* Restaurant Cards Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
          gap: 16,
        }}
      >
        {filteredRestaurants.map((r) => {
          const isEditing = editingId === r.id;
          const count = itemCountMap[r.id] || 0;

          if (isEditing) {
            return (
              <div key={r.id} className="card animate-scale-up" style={{ border: '1.5px solid var(--primary)' }}>
                <div className="flex justify-between items-center mb-3">
                  <span className="font-bold text-sm">編輯餐廳資訊</span>
                  <button className="btn btn-ghost btn-xs" onClick={() => setEditingId(null)}>
                    <X size={14} />
                  </button>
                </div>
                <div className="flex flex-col gap-2">
                  <input
                    value={editForm.name}
                    placeholder="餐廳名稱"
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  />
                  <div className="flex gap-2">
                    <select
                      value={editForm.category}
                      onChange={(e) => setEditForm({ ...editForm, category: e.target.value as Category })}
                      style={{ flex: 1 }}
                    >
                      <option value="正餐">正餐</option>
                      <option value="飲料">飲料</option>
                      <option value="甜點">甜點</option>
                    </select>
                    <input
                      value={editForm.telephone}
                      placeholder="電話"
                      onChange={(e) => setEditForm({ ...editForm, telephone: e.target.value })}
                      style={{ flex: 1.5 }}
                    />
                  </div>
                  <input
                    value={editForm.menuUrl}
                    placeholder="外部最新菜單連結 (https://...)"
                    onChange={(e) => setEditForm({ ...editForm, menuUrl: e.target.value })}
                  />
                  <input
                    value={editForm.menuNote}
                    placeholder="前台點餐公告 / 更新說明（選填）"
                    onChange={(e) => setEditForm({ ...editForm, menuNote: e.target.value })}
                  />
                  <select
                    value={editForm.orderingMode}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        orderingMode: e.target.value as RestaurantOrderingMode,
                      })
                    }
                  >
                    <option value="standard">標準菜單模式</option>
                    <option value="custom_only">高頻變動／外部菜單輕量模式（置頂自填＋跟單）</option>
                  </select>
                  <div className="flex justify-end gap-2 mt-2">
                    <button className="btn btn-ghost btn-sm" onClick={() => setEditingId(null)}>
                      取消
                    </button>
                    <button className="btn btn-primary btn-sm" onClick={() => handleSaveEdit(r.id)}>
                      儲存
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div
              key={r.id}
              className="card flex flex-col justify-between"
              style={{
                padding: '18px 20px',
                border: (r as any).isActive === false ? '1px dashed var(--error)' : '1px solid var(--glass-border)',
                background: (r as any).isActive === false ? 'var(--bg-tertiary)' : 'var(--glass)',
                opacity: (r as any).isActive === false ? 0.78 : 1,
                transition: 'border-color 160ms var(--ease-out), opacity 160ms var(--ease-out)',
              }}
            >
              <div>
                <div className="flex justify-between items-start gap-2 mb-2">
                  <h3
                    className="font-bold truncate"
                    style={{
                      fontSize: 17,
                      margin: 0,
                      color: (r as any).isActive === false ? 'var(--text-secondary)' : 'var(--text-primary)',
                      textDecoration: (r as any).isActive === false ? 'line-through' : 'none',
                    }}
                    title={r.name}
                  >
                    {r.name}
                  </h3>
                  <div className="flex items-center gap-1">
                    {(r as any).isActive === false && (
                      <span
                        className="badge"
                        style={{
                          fontSize: 11,
                          background: 'rgba(239, 68, 68, 0.15)',
                          color: '#ef4444',
                          border: '1px solid rgba(239, 68, 68, 0.3)',
                        }}
                      >
                        已下架
                      </span>
                    )}
                    <span
                      className={classNames('badge', {
                        'badge-primary': r.category === '正餐',
                        'badge-accent': r.category === '飲料',
                        'badge-warning': r.category === '甜點',
                      })}
                      style={{ fontSize: 11 }}
                    >
                      {r.category || '正餐'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 text-sm mb-2 flex-wrap" style={{ color: 'var(--text-secondary)' }}>
                  <span className="flex items-center gap-1">
                    <Phone size={13} style={{ opacity: 0.7 }} />
                    {(r as any).telephone || '未設定電話'}
                  </span>
                  <span>•</span>
                  <span>{count} 項餐點</span>
                  {r.orderingMode === 'custom_only' && (
                    <span className="badge badge-warning" style={{ fontSize: 10 }}>
                      輕量自填模式
                    </span>
                  )}
                  {isSafeHttpUrl(r.menuUrl) && (
                    <a
                      href={r.menuUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1"
                      style={{ color: 'var(--primary)', fontSize: 12 }}
                    >
                      <ExternalLink size={12} /> 外部菜單
                    </a>
                  )}
                </div>
                {r.menuNote && (
                  <p className="label mb-3 truncate" title={r.menuNote}>
                    {r.menuNote}
                  </p>
                )}
              </div>

              {/* Action Buttons */}
              <div
                className="flex items-center justify-between pt-3"
                style={{ borderTop: '1px solid var(--glass-border)' }}
              >
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="btn btn-outline btn-xs flex items-center gap-1"
                    onClick={() => onNavigateToImport(r.id)}
                    title="匯入文字或CSV菜單"
                    style={{ padding: '4px 8px', fontSize: 12 }}
                  >
                    <FileText size={12} /> 匯入菜單
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs flex items-center gap-1"
                    onClick={() => onNavigateToItems(r.id)}
                    title="管理此餐廳菜單品項"
                    style={{ padding: '4px 8px', fontSize: 12 }}
                  >
                    <ListFilter size={12} /> 查品項
                  </button>
                  {r.category === '飲料' && (
                    <button
                      type="button"
                      className="btn btn-outline btn-xs flex items-center gap-1"
                      onClick={() => handleOpenDrinkOptions(r)}
                      title="自訂此飲料店的甜度與冰塊選項"
                      style={{ padding: '4px 8px', fontSize: 12 }}
                    >
                      規格選項
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={() => handleStartEdit(r)}
                    title="編輯名稱或電話"
                    style={{ padding: '4px 6px' }}
                  >
                    <Edit2 size={13} />
                  </button>
                  {(r as any).isActive === false ? (
                    <button
                      type="button"
                      className="btn btn-sm flex items-center gap-1"
                      onClick={() => handleToggleActive(r.id, false)}
                      title="點擊重新上架此餐廳"
                      style={{
                        padding: '4px 10px',
                        fontSize: 12,
                        background: 'rgba(34, 197, 94, 0.15)',
                        color: '#22c55e',
                        border: '1px solid #22c55e',
                        borderRadius: 6,
                        fontWeight: 600,
                      }}
                    >
                      <Eye size={13} /> 重新上架
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => handleToggleActive(r.id, true)}
                      title="點擊停用下架此餐廳"
                      style={{ padding: '4px 6px' }}
                    >
                      <Eye size={13} style={{ color: 'var(--success)' }} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filteredRestaurants.length === 0 && (
        <div className="card text-center py-8">
          <p style={{ color: 'var(--text-muted)' }}>
            {statusFilter === 'inactive' ? '目前沒有已下架的餐廳' : '查無符合的餐廳'}
          </p>
        </div>
      )}

      {/* Drink Options Customization Modal - Native <dialog> */}
      {customizingDrinkRest && (
        <Modal
          title="自訂飲料選項規格"
          subtitle={`${customizingDrinkRest.name}（飲料店專屬）`}
          onClose={() => setCustomizingDrinkRest(null)}
          maxWidth={580}
          actions={
            <div className="flex justify-between items-center w-full gap-2 flex-wrap">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleResetDrinkDefaults}
              >
                還原系統預設
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setCustomizingDrinkRest(null)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSaveDrinkOptions}
                >
                  儲存選項規格
                </button>
              </div>
            </div>
          }
        >
          {/* Sweetness section */}
          <div className="card-section mb-4">
            <div className="flex justify-between items-center flex-wrap gap-2 mb-2">
              <span className="font-semibold">甜度選項列表（{sweetnessList.length}）</span>
              <span className="label">可拖曳或用左右箭頭調整順序</span>
            </div>
            <div className="flex flex-wrap gap-2 mb-3">
              {sweetnessList.map((opt, idx) => (
                <div
                  key={`${opt}-${idx}`}
                  draggable
                  onDragStart={() => setDragSweetIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragSweetIdx === null || dragSweetIdx === idx) return;
                    const next = [...sweetnessList];
                    const item = next.splice(dragSweetIdx, 1)[0];
                    next.splice(idx, 0, item);
                    setSweetnessList(next);
                    setDragSweetIdx(null);
                  }}
                  className={classNames('chip-btn', { active: dragSweetIdx === idx })}
                  style={{ cursor: 'grab', userSelect: 'none', padding: '5px 8px' }}
                >
                  <button
                    type="button"
                    disabled={idx === 0}
                    aria-label={`將${opt}向左移`}
                    onClick={() => moveSweetness(idx, 'left')}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'inherit',
                      opacity: idx === 0 ? 0.3 : 0.8,
                      cursor: idx === 0 ? 'default' : 'pointer',
                      padding: 0,
                      display: 'inline-flex',
                    }}
                  >
                    <ArrowLeft size={12} strokeWidth={1.5} />
                  </button>
                  <span style={{ color: 'var(--text-primary)', margin: '0 2px' }}>{opt}</span>
                  <button
                    type="button"
                    disabled={idx === sweetnessList.length - 1}
                    aria-label={`將${opt}向右移`}
                    onClick={() => moveSweetness(idx, 'right')}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'inherit',
                      opacity: idx === sweetnessList.length - 1 ? 0.3 : 0.8,
                      cursor: idx === sweetnessList.length - 1 ? 'default' : 'pointer',
                      padding: 0,
                      display: 'inline-flex',
                    }}
                  >
                    <ArrowRight size={12} strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    aria-label={`刪除${opt}`}
                    onClick={() => setSweetnessList(sweetnessList.filter((_, i) => i !== idx))}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--error)',
                      cursor: 'pointer',
                      padding: 0,
                      marginLeft: 2,
                      display: 'inline-flex',
                    }}
                  >
                    <X size={13} strokeWidth={1.5} />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="新增自訂甜度 (例：固定甜度、二分糖)"
                value={newSweetItem}
                onChange={(e) => setNewSweetItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229 && newSweetItem.trim()) {
                    e.preventDefault();
                    setSweetnessList([...sweetnessList, newSweetItem.trim()]);
                    setNewSweetItem('');
                  }
                }}
                className="flex-1"
              />
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={!newSweetItem.trim()}
                onClick={() => {
                  if (newSweetItem.trim()) {
                    setSweetnessList([...sweetnessList, newSweetItem.trim()]);
                    setNewSweetItem('');
                  }
                }}
              >
                <Plus size={14} strokeWidth={1.5} /> 新增
              </button>
            </div>
          </div>

          {/* Ice section */}
          <div className="card-section">
            <div className="flex justify-between items-center flex-wrap gap-2 mb-2">
              <span className="font-semibold">冰塊選項列表（{iceList.length}）</span>
              <span className="label">可拖曳或用左右箭頭調整順序</span>
            </div>
            <div className="flex flex-wrap gap-2 mb-3">
              {iceList.map((opt, idx) => (
                <div
                  key={`${opt}-${idx}`}
                  draggable
                  onDragStart={() => setDragIceIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIceIdx === null || dragIceIdx === idx) return;
                    const next = [...iceList];
                    const item = next.splice(dragIceIdx, 1)[0];
                    next.splice(idx, 0, item);
                    setIceList(next);
                    setDragIceIdx(null);
                  }}
                  className={classNames('chip-btn', { active: dragIceIdx === idx })}
                  style={{ cursor: 'grab', userSelect: 'none', padding: '5px 8px' }}
                >
                  <button
                    type="button"
                    disabled={idx === 0}
                    aria-label={`將${opt}向左移`}
                    onClick={() => moveIce(idx, 'left')}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'inherit',
                      opacity: idx === 0 ? 0.3 : 0.8,
                      cursor: idx === 0 ? 'default' : 'pointer',
                      padding: 0,
                      display: 'inline-flex',
                    }}
                  >
                    <ArrowLeft size={12} strokeWidth={1.5} />
                  </button>
                  <span style={{ color: 'var(--text-primary)', margin: '0 2px' }}>{opt}</span>
                  <button
                    type="button"
                    disabled={idx === iceList.length - 1}
                    aria-label={`將${opt}向右移`}
                    onClick={() => moveIce(idx, 'right')}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'inherit',
                      opacity: idx === iceList.length - 1 ? 0.3 : 0.8,
                      cursor: idx === iceList.length - 1 ? 'default' : 'pointer',
                      padding: 0,
                      display: 'inline-flex',
                    }}
                  >
                    <ArrowRight size={12} strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    aria-label={`刪除${opt}`}
                    onClick={() => setIceList(iceList.filter((_, i) => i !== idx))}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--error)',
                      cursor: 'pointer',
                      padding: 0,
                      marginLeft: 2,
                      display: 'inline-flex',
                    }}
                  >
                    <X size={13} strokeWidth={1.5} />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="新增自訂冰塊 (例：完全去冰、常溫)"
                value={newIceItem}
                onChange={(e) => setNewIceItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229 && newIceItem.trim()) {
                    e.preventDefault();
                    setIceList([...iceList, newIceItem.trim()]);
                    setNewIceItem('');
                  }
                }}
                className="flex-1"
              />
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={!newIceItem.trim()}
                onClick={() => {
                  if (newIceItem.trim()) {
                    setIceList([...iceList, newIceItem.trim()]);
                    setNewIceItem('');
                  }
                }}
              >
                <Plus size={14} strokeWidth={1.5} /> 新增
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
