import { useMemo, useState } from 'react';
import classNames from 'classnames';
import { ChevronDown, ChevronUp, Loader2, Save, SlidersHorizontal } from 'lucide-react';
import { useStore } from '../../store';
import { useToast } from '../../hooks/useToast';
import type { OptionGroupConfig } from '../../types';

interface Props {
  restaurantId: string;
}

export default function OptionGroupRulesPanel({ restaurantId }: Props) {
  const menuPayload = useStore((s) => s.menuPayload);
  const allRestaurants = useStore((s) => s.allRestaurants);
  const adminUpdateRestaurantOptionGroups = useStore(
    (s) => s.adminUpdateRestaurantOptionGroups,
  );
  const addToast = useToast((s) => s.addToast);

  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);

  const restaurant = useMemo(
    () =>
      allRestaurants.find((r) => r.id === restaurantId) ||
      menuPayload?.restaurants.find((r) => r.id === restaurantId) ||
      null,
    [allRestaurants, menuPayload, restaurantId],
  );

  const restaurantExtras = useMemo(
    () =>
      (menuPayload?.extras || []).filter((e) => e.restaurantId === restaurantId),
    [menuPayload, restaurantId],
  );

  const subCategories = useMemo(() => {
    const set = new Set<string>();
    (menuPayload?.items || [])
      .filter((i) => i.restaurantId === restaurantId)
      .forEach((i) => {
        const sub = (i.subCategory || '').trim();
        if (sub) set.add(sub);
      });
    return Array.from(set);
  }, [menuPayload, restaurantId]);

  const groupMetaList = useMemo(() => {
    const map = new Map<string, { group: string; type: 'single' | 'extra'; count: number }>();
    restaurantExtras.forEach((e) => {
      const g = (e.group || (e.type === 'single' ? '套餐' : '加點')).trim();
      const prev = map.get(g);
      if (prev) {
        prev.count += 1;
        if (e.type === 'single') prev.type = 'single';
      } else {
        map.set(g, { group: g, type: e.type, count: 1 });
      }
    });
    return Array.from(map.values());
  }, [restaurantExtras]);

  const singleGroupNames = useMemo(
    () => groupMetaList.filter((g) => g.type === 'single').map((g) => g.group),
    [groupMetaList],
  );

  // Local draft keyed by restaurantId so switching restaurants resets cleanly without useEffect setState
  const [draftState, setDraftState] = useState<{
    restId: string;
    configs: Record<string, OptionGroupConfig>;
  }>(() => ({
    restId: restaurantId,
    configs: restaurant?.optionGroupConfigs
      ? { ...restaurant.optionGroupConfigs }
      : {},
  }));

  const currentConfigs = useMemo(() => {
    if (draftState.restId === restaurantId) return draftState.configs;
    return restaurant?.optionGroupConfigs
      ? { ...restaurant.optionGroupConfigs }
      : {};
  }, [draftState, restaurantId, restaurant]);

  const updateGroupConfig = (
    group: string,
    patch: Partial<OptionGroupConfig>,
  ) => {
    const base =
      draftState.restId === restaurantId
        ? draftState.configs
        : restaurant?.optionGroupConfigs
          ? { ...restaurant.optionGroupConfigs }
          : {};
    const prevRule = base[group] || {};
    const nextRule: OptionGroupConfig = { ...prevRule, ...patch };
    setDraftState({
      restId: restaurantId,
      configs: { ...base, [group]: nextRule },
    });
  };

  const toggleSubCat = (group: string, sub: string) => {
    const rule = currentConfigs[group] || {};
    const prev = rule.applicableSubCategories || [];
    const next = prev.includes(sub)
      ? prev.filter((s) => s !== sub)
      : [...prev, sub];
    updateGroupConfig(group, {
      applicableSubCategories: next.length > 0 ? next : undefined,
    });
  };

  const handleSave = async () => {
    const cleaned: Record<string, OptionGroupConfig> = {};
    for (const meta of groupMetaList) {
      const r = currentConfigs[meta.group];
      if (!r) continue;
      const entry: OptionGroupConfig = {};
      if (r.applicableSubCategories && r.applicableSubCategories.length > 0) {
        entry.applicableSubCategories = r.applicableSubCategories;
      }
      if (r.dependsOnGroup && r.dependsOnGroup !== meta.group) {
        entry.dependsOnGroup = r.dependsOnGroup;
      }
      if (r.required) entry.required = true;
      if (typeof r.maxSelect === 'number' && r.maxSelect > 0) {
        entry.maxSelect = r.maxSelect;
      }
      if (typeof r.freeSelectCount === 'number' && r.freeSelectCount > 0) {
        entry.freeSelectCount = r.freeSelectCount;
      }
      if (typeof r.sortOrder === 'number' && !Number.isNaN(r.sortOrder)) {
        entry.sortOrder = r.sortOrder;
      }
      if (Object.keys(entry).length > 0) {
        cleaned[meta.group] = entry;
      }
    }

    setSaving(true);
    const res = await adminUpdateRestaurantOptionGroups(restaurantId, cleaned);
    setSaving(false);
    if (res.ok) {
      addToast('success', '已儲存規格群組作用域與依賴規則');
    } else {
      addToast('error', res.error || '儲存失敗');
    }
  };

  if (groupMetaList.length === 0) return null;

  const configuredCount = Object.keys(restaurant?.optionGroupConfigs || {}).length;

  return (
    <div className="card" style={{ border: '1px solid var(--glass-border-hover)' }}>
      <div
        className="flex justify-between items-center gap-2 flex-wrap"
        style={{ cursor: 'pointer' }}
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <SlidersHorizontal size={16} style={{ color: 'var(--primary)' }} />
          <span className="font-semibold" style={{ fontSize: 14 }}>
            規格群組作用域與條件依賴（速食／複雜套餐專用）
          </span>
          {configuredCount > 0 && (
            <span className="badge badge-primary" style={{ fontSize: 11 }}>
              已設定 {configuredCount} 組
            </span>
          )}
        </div>
        <button type="button" className="btn btn-ghost btn-sm">
          {expanded ? (
            <>
              收合 <ChevronUp size={15} />
            </>
          ) : (
            <>
              展開設定 <ChevronDown size={15} />
            </>
          )}
        </button>
      </div>

      {expanded && (
        <div className="flex flex-col gap-3 mt-3" style={{ borderTop: '1px solid var(--divider)', paddingTop: 12 }}>
          <p className="caption">
            可限定某群組（如「配餐」）只在特定子分類（如「超值全餐主餐」）顯示，或設定「套餐飲料」依賴「配餐」且必選——點蘋果派或單點漢堡時將自動隱藏，不干擾點餐。
          </p>

          {groupMetaList.map((meta) => {
            const rule = currentConfigs[meta.group] || {};
            const selectedSubs = rule.applicableSubCategories || [];
            const depCandidates = singleGroupNames.filter((n) => n !== meta.group);

            return (
              <div key={meta.group} className="curated-group-card">
                <div className="flex justify-between items-center gap-2 flex-wrap mb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {meta.group}
                    </span>
                    <span className="badge badge-default" style={{ fontSize: 11 }}>
                      {meta.type === 'single' ? '單選' : '複選'} · {meta.count} 項
                    </span>
                  </div>
                  <div className="flex items-center gap-3 flex-wrap">
                    <label className="curated-toggle-row" style={{ fontSize: 12 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(rule.required)}
                        onChange={(e) =>
                          updateGroupConfig(meta.group, {
                            required: e.target.checked || undefined,
                          })
                        }
                      />
                      <span>必選</span>
                    </label>
                    <label className="flex items-center gap-1 label">
                      排序
                      <input
                        type="number"
                        placeholder="預設"
                        value={rule.sortOrder ?? ''}
                        onChange={(e) => {
                          const v = e.target.value.trim();
                          updateGroupConfig(meta.group, {
                            sortOrder: v === '' ? undefined : Number(v),
                          });
                        }}
                        style={{ width: 64, padding: '4px 6px', fontSize: 12 }}
                      />
                    </label>
                  </div>
                </div>

                {/* Applicable SubCategories */}
                {subCategories.length > 0 && (
                  <div className="mb-2">
                    <div className="label mb-1">
                      適用子分類（未勾選＝全餐廳適用）：
                    </div>
                    <div className="spec-pill-group">
                      {subCategories.map((sub) => {
                        const active = selectedSubs.includes(sub);
                        return (
                          <button
                            key={sub}
                            type="button"
                            className={classNames('spec-pill', {
                              selected: active,
                            })}
                            onClick={() => toggleSubCat(meta.group, sub)}
                          >
                            {sub}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Conditional dependency + Multi-select limits */}
                <div className="flex gap-3 items-center flex-wrap mt-2">
                  {depCandidates.length > 0 && (
                    <label className="flex items-center gap-2 label">
                      依賴群組（選了才顯示）：
                      <select
                        value={rule.dependsOnGroup || ''}
                        onChange={(e) =>
                          updateGroupConfig(meta.group, {
                            dependsOnGroup: e.target.value || undefined,
                          })
                        }
                        style={{ width: 'auto', minWidth: 130, padding: '4px 8px', fontSize: 12 }}
                      >
                        <option value="">無依賴（直接顯示）</option>
                        {depCandidates.map((n) => (
                          <option key={n} value={n}>
                            已選「{n}」時才展開
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {meta.type === 'extra' && (
                    <>
                      <label className="flex items-center gap-1 label">
                        最多選
                        <input
                          type="number"
                          min={0}
                          placeholder="不限"
                          value={rule.maxSelect ?? ''}
                          onChange={(e) => {
                            const v = e.target.value.trim();
                            updateGroupConfig(meta.group, {
                              maxSelect: v === '' ? undefined : Number(v),
                            });
                          }}
                          style={{ width: 66, padding: '4px 6px', fontSize: 12 }}
                        />
                        項
                      </label>
                      <label className="flex items-center gap-1 label">
                        免費折抵前
                        <input
                          type="number"
                          min={0}
                          placeholder="0"
                          value={rule.freeSelectCount ?? ''}
                          onChange={(e) => {
                            const v = e.target.value.trim();
                            updateGroupConfig(meta.group, {
                              freeSelectCount: v === '' ? undefined : Number(v),
                            });
                          }}
                          style={{ width: 66, padding: '4px 6px', fontSize: 12 }}
                        />
                        項
                      </label>
                    </>
                  )}
                </div>
              </div>
            );
          })}

          <div className="flex justify-end">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              儲存群組規則
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
