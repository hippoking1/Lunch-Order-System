import { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import classNames from 'classnames';
import {
  Search,
  Flame,
  Zap,
  Loader2,
  UtensilsCrossed,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  ExternalLink,
  Users,
  Clock,
} from 'lucide-react';
import { useStore, isDrinkItem } from '../../store';
import { useToast } from '../../hooks/useToast';
import { useNowTick } from '../../hooks/useNowTick';
import {
  getActiveCuratedMenu,
  filterCuratedMenuItems,
  filterFrequentOrdersForCuratedMenu,
  getDisplayPriceForCuratedItem,
  evaluateCuratedOrderWindow,
} from '../../utils/curatedMenu';
import CuratedMenuEditorModal from './CuratedMenuEditorModal';
import type { MenuItem, FrequentOrderEntry } from '../../types';

export default function MenuItemGrid() {
  const menuPayload = useStore((s) => s.menuPayload);
  const selectedRestaurant = useStore((s) => s.selectedRestaurant);
  const selectedCategory = useStore((s) => s.selectedCategory);
  const selectedItem = useStore((s) => s.selectedItem);
  const setItem = useStore((s) => s.setItem);
  const customItemName = useStore((s) => s.customItemName);
  const customItemPrice = useStore((s) => s.customItemPrice);
  const setCustomItemName = useStore((s) => s.setCustomItemName);
  const setCustomItemPrice = useStore((s) => s.setCustomItemPrice);
  const frequentOrders = useStore((s) => s.frequentOrders);
  const frequentOrdersLoading = useStore((s) => s.frequentOrdersLoading);
  const applyFrequentOrder = useStore((s) => s.applyFrequentOrder);
  const newItemDisplayDays = useStore((s) => s.newItemDisplayDays);
  const locks = useStore((s) => s.locks);
  const summary = useStore((s) => s.summary);
  const selectedEmployee = useStore((s) => s.selectedEmployee);
  const addToast = useToast((s) => s.addToast);

  const [search, setSearch] = useState('');
  const [curatedEditorOpen, setCuratedEditorOpen] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isDraggingSubcat, setIsDraggingSubcat] = useState(false);

  const subcatNavRef = useRef<HTMLElement>(null);
  const dragStateRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  });
  const suppressClickUntilRef = useRef(0);
  const suppressSpyUntilRef = useRef(0);

  const handleFrequentOrder = useCallback(
    (fo: FrequentOrderEntry) => {
      applyFrequentOrder(fo);
    },
    [applyFrequentOrder],
  );

  const currentRestaurant = useMemo(
    () =>
      menuPayload?.restaurants.find((r) => r.id === selectedRestaurant) || null,
    [menuPayload, selectedRestaurant],
  );

  const safeMenuUrl = useMemo(() => {
    const raw = (currentRestaurant?.menuUrl || '').trim();
    return /^https?:\/\/\S+/i.test(raw) ? raw : '';
  }, [currentRestaurant]);

  const activeCuratedMenu = useMemo(
    () => getActiveCuratedMenu(locks, selectedCategory, selectedRestaurant),
    [locks, selectedCategory, selectedRestaurant],
  );

  const hasCuratedWindow = Boolean(
    activeCuratedMenu?.orderStartAt || activeCuratedMenu?.orderEndAt,
  );
  const nowMs = useNowTick(hasCuratedWindow, 15_000);
  const curatedWindowState = useMemo(
    () => evaluateCuratedOrderWindow(activeCuratedMenu, nowMs),
    [activeCuratedMenu, nowMs],
  );

  const restaurantAllItems = useMemo(() => {
    if (!menuPayload || !selectedRestaurant) return [];
    return menuPayload.items.filter((i) => i.restaurantId === selectedRestaurant);
  }, [menuPayload, selectedRestaurant]);

  const isCustomOnlyMode =
    currentRestaurant?.orderingMode === 'custom_only' ||
    (!activeCuratedMenu && restaurantAllItems.length === 0);

  // 今日同事於此餐廳已點品項（供高頻變動／輕量模式一鍵跟單，零額外 Firestore 讀取）
  const todayPeerOrders = useMemo(() => {
    if (!selectedRestaurant) return [];
    const map = new Map<
      string,
      {
        itemName: string;
        unitPrice: number;
        note: string;
        sweetness: string;
        ice: string;
        count: number;
        totalQty: number;
      }
    >();
    summary.forEach((o) => {
      if (o.restaurantId !== selectedRestaurant) return;
      const name = (o.item || '').trim();
      if (!name) return;
      const key = `${name}|${o.unitPrice}|${(o.note || '').trim()}|${o.sweetness || ''}|${o.ice || ''}`;
      const prev = map.get(key);
      if (prev) {
        prev.count += 1;
        prev.totalQty += o.quantity || 1;
      } else {
        map.set(key, {
          itemName: name,
          unitPrice: Number(o.unitPrice || 0),
          note: (o.note || '').trim(),
          sweetness: o.sweetness || '',
          ice: o.ice || '',
          count: 1,
          totalQty: o.quantity || 1,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => b.totalQty - a.totalQty);
  }, [summary, selectedRestaurant]);

  const handleFollowPeerOrder = (peer: (typeof todayPeerOrders)[number]) => {
    const matched = restaurantAllItems.find((i) => i.name === peer.itemName);
    if (matched) {
      if (
        activeCuratedMenu &&
        !activeCuratedMenu.allowedItemIds.map(String).includes(String(matched.id))
      ) {
        addToast('error', '此品項不在今日特製菜單開放範圍內');
        return;
      }
      applyFrequentOrder({
        itemId: matched.id,
        itemName: matched.name,
        unitPrice: peer.unitPrice,
        note: peer.note,
        sweetness: peer.sweetness,
        ice: peer.ice,
        count: peer.totalQty,
      });
      return;
    }
    if (activeCuratedMenu && !activeCuratedMenu.allowCustomItem) {
      addToast('error', '特製菜單模式未開放自行輸入餐點');
      return;
    }
    setItem({
      id: 'custom_peer_' + Date.now(),
      name: peer.itemName,
      price: peer.unitPrice,
      restaurantId: selectedRestaurant,
      isCustom: true,
      customName: peer.itemName,
      customPrice: peer.unitPrice,
      category: currentRestaurant?.category || selectedCategory || '正餐',
      image: '',
      subCategory: '',
      flavors: '',
      portions: [],
    });
    if (peer.note && (!activeCuratedMenu || activeCuratedMenu.allowNote)) {
      useStore.getState().setOption('note', peer.note);
    }
    if (peer.sweetness) {
      useStore.getState().setOption('sweetness', peer.sweetness);
    }
    if (peer.ice) {
      useStore.getState().setOption('ice', peer.ice);
    }
  };

  const curatedBaseItems = useMemo(
    () => filterCuratedMenuItems(restaurantAllItems, activeCuratedMenu),
    [restaurantAllItems, activeCuratedMenu],
  );

  const menuItems = useMemo(() => {
    if (!search.trim()) return curatedBaseItems;
    const q = search.trim().toLowerCase();
    return curatedBaseItems.filter((i) => i.name.toLowerCase().includes(q));
  }, [curatedBaseItems, search]);

  const visibleFrequentOrders = useMemo(
    () =>
      filterFrequentOrdersForCuratedMenu(
        frequentOrders,
        restaurantAllItems,
        activeCuratedMenu,
      ),
    [frequentOrders, restaurantAllItems, activeCuratedMenu],
  );

  const specialPrices = useMemo(() => {
    if (!menuPayload?.specialPrices) {
      return new Map<string, { specialPrice: number; label: string; originalPrice: number }>();
    }
    const itemsById = new Map(menuPayload.items.map((it) => [`${it.restaurantId}-${it.id}`, it]));
    const map = new Map<string, { specialPrice: number; label: string; originalPrice: number }>();
    menuPayload.specialPrices.forEach((sp) => {
      const key = `${sp.restaurantId}-${sp.itemId}`;
      const matchedItem = itemsById.get(key);
      const firstPortionName = matchedItem?.portions?.[0]?.name || '';
      // 僅套用全品項特價或對應預設第一份量的特價至品項卡片，避免大瓶特價覆蓋單杯標價
      if (!sp.portionName || sp.portionName === firstPortionName) {
        map.set(key, {
          specialPrice: sp.specialPrice,
          label: sp.label,
          originalPrice: sp.originalPrice,
        });
      }
    });
    return map;
  }, [menuPayload]);

  const FEATURED_KEY = '__FEATURED__';

  const groupedItems = useMemo(() => {
    const map: Record<string, MenuItem[]> = {};
    const specialOrLimited: MenuItem[] = [];
    const now = Date.now();
    const msThreshold = newItemDisplayDays * 86400000;

    menuItems.forEach((m) => {
      const isSpecial = specialPrices.has(`${m.restaurantId}-${m.id}`);
      const isLimited = !!m.limitedType;
      const isNew = !!(m.createdAt && now - new Date(m.createdAt).getTime() < msThreshold);

      if (isSpecial || isLimited || isNew) {
        specialOrLimited.push(m);
      }

      const sub = m.subCategory || '其他';
      if (!map[sub]) map[sub] = [];
      map[sub].push(m);
    });

    const finalMap: Record<string, MenuItem[]> = {};
    if (specialOrLimited.length > 0) {
      const uniqueFeatured = Array.from(
        new Map(specialOrLimited.map((item) => [item.id, item])).values(),
      );
      finalMap[FEATURED_KEY] = uniqueFeatured;
    }

    Object.keys(map).forEach((sub) => {
      const items = [...map[sub]];
      items.sort((a, b) => {
        const aIsSpecial = specialPrices.has(`${a.restaurantId}-${a.id}`);
        const aIsLimited = !!a.limitedType;
        const aIsNew = !!(a.createdAt && now - new Date(a.createdAt).getTime() < msThreshold);
        const aPriority = aIsLimited || aIsSpecial || aIsNew ? 0 : 1;

        const bIsSpecial = specialPrices.has(`${b.restaurantId}-${b.id}`);
        const bIsLimited = !!b.limitedType;
        const bIsNew = !!(b.createdAt && now - new Date(b.createdAt).getTime() < msThreshold);
        const bPriority = bIsLimited || bIsSpecial || bIsNew ? 0 : 1;

        return aPriority - bPriority;
      });
      finalMap[sub] = items;
    });

    return finalMap;
  }, [menuItems, specialPrices, newItemDisplayDays]);

  const subKeys = useMemo(() => Object.keys(groupedItems), [groupedItems]);
  const showSubcatNav = !!selectedRestaurant && subKeys.length >= 3 && !search.trim();

  const updateSubcatScrollState = useCallback(() => {
    const el = subcatNavRef.current;
    if (!el) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(maxScrollLeft - el.scrollLeft > 2);
  }, []);

  const revealChipInNav = useCallback((chipEl: HTMLElement) => {
    const nav = subcatNavRef.current;
    if (!nav) return;
    const pad = 44;
    const chipLeft = chipEl.offsetLeft;
    const chipRight = chipLeft + chipEl.offsetWidth;
    if (chipLeft - pad < nav.scrollLeft) {
      nav.scrollTo({ left: Math.max(0, chipLeft - pad), behavior: 'smooth' });
    } else if (chipRight + pad > nav.scrollLeft + nav.clientWidth) {
      nav.scrollTo({ left: chipRight + pad - nav.clientWidth, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    const el = subcatNavRef.current;
    if (!el || !showSubcatNav) return;

    el.scrollLeft = 0;

    let cancelled = false;
    const rafId = requestAnimationFrame(() => {
      if (!cancelled) updateSubcatScrollState();
    });

    const onScroll = () => updateSubcatScrollState();
    el.addEventListener('scroll', onScroll, { passive: true });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => updateSubcatScrollState())
        : null;
    resizeObserver?.observe(el);

    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;

      const delta = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
      const atStart = el.scrollLeft <= 1;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
      if ((delta < 0 && atStart) || (delta > 0 && atEnd)) return;

      e.preventDefault();
      el.scrollLeft += delta;
    };
    el.addEventListener('wheel', onWheel, { passive: false });

    document.fonts?.ready.then(() => {
      if (!cancelled) updateSubcatScrollState();
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('wheel', onWheel);
      resizeObserver?.disconnect();
    };
  }, [showSubcatNav, selectedRestaurant, subKeys, updateSubcatScrollState]);

  useEffect(() => {
    const nav = subcatNavRef.current;
    if (!nav || !showSubcatNav) return;

    const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a.chip-btn'));
    if (links.length === 0) return;

    const supportsScrollTargetGroup =
      typeof CSS !== 'undefined' && CSS.supports('scroll-target-group: auto');

    if (supportsScrollTargetGroup) {
      let lastCurrentLink: HTMLAnchorElement | null = null;

      const syncNativeScrollSpy = (shouldReveal: boolean) => {
        const currentLink = nav.querySelector<HTMLAnchorElement>('a.chip-btn:target-current');
        links.forEach((link) => {
          link.classList.remove('target-current');
          link.setAttribute('aria-current', link === currentLink ? 'true' : 'false');
        });
        if (shouldReveal && currentLink && currentLink !== lastCurrentLink) {
          revealChipInNav(currentLink);
        }
        lastCurrentLink = currentLink;
      };

      const rafId = requestAnimationFrame(() => syncNativeScrollSpy(false));

      const onScrollEnd = () => syncNativeScrollSpy(true);
      let scrollTimer: number | null = null;
      const onScrollFallback = () => {
        if (scrollTimer !== null) window.clearTimeout(scrollTimer);
        scrollTimer = window.setTimeout(() => syncNativeScrollSpy(true), 120);
      };

      const hasScrollEnd = 'onscrollend' in window;
      if (hasScrollEnd) {
        document.addEventListener('scrollend', onScrollEnd, { passive: true });
      } else {
        window.addEventListener('scroll', onScrollFallback, { passive: true });
      }

      return () => {
        cancelAnimationFrame(rafId);
        if (scrollTimer !== null) window.clearTimeout(scrollTimer);
        if (hasScrollEnd) {
          document.removeEventListener('scrollend', onScrollEnd);
        } else {
          window.removeEventListener('scroll', onScrollFallback);
        }
      };
    }

    // Fallback for browsers without CSS scroll-target-group: IntersectionObserver
    const sections = subKeys
      .map((_, idx) => document.getElementById(`menu-sub-${idx}`))
      .filter((el): el is HTMLElement => el !== null);
    if (sections.length === 0) return;

    const visibleIds = new Set<string>();

    const setActiveById = (id: string, shouldReveal: boolean) => {
      const currentActive = nav.querySelector<HTMLAnchorElement>('a.chip-btn.target-current');
      if (currentActive?.getAttribute('href') === `#${id}`) return;

      let activeLink: HTMLAnchorElement | null = null;
      links.forEach((link) => {
        const isActive = link.getAttribute('href') === `#${id}`;
        link.classList.toggle('target-current', isActive);
        link.setAttribute('aria-current', isActive ? 'true' : 'false');
        if (isActive) activeLink = link;
      });
      if (shouldReveal && activeLink) {
        revealChipInNav(activeLink);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const id = entry.target.getAttribute('id');
          if (!id) return;
          if (entry.isIntersecting) {
            visibleIds.add(id);
          } else {
            visibleIds.delete(id);
          }
        });

        if (performance.now() < suppressSpyUntilRef.current) return;

        const firstVisible = sections.find((sec) => visibleIds.has(sec.id));
        if (firstVisible) {
          setActiveById(firstVisible.id, true);
        }
      },
      { rootMargin: '-64px 0px -65% 0px', threshold: 0 },
    );

    sections.forEach((sec) => observer.observe(sec));

    const onScrollBottomCheck = () => {
      if (performance.now() < suppressSpyUntilRef.current) return;
      const nearBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 24;
      if (nearBottom) {
        const lastSec = sections[sections.length - 1];
        if (lastSec) setActiveById(lastSec.id, true);
      }
    };
    window.addEventListener('scroll', onScrollBottomCheck, { passive: true });

    setActiveById(sections[0].id, false);

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScrollBottomCheck);
    };
  }, [showSubcatNav, selectedRestaurant, subKeys, revealChipInNav]);

  const scrollSubcatBy = useCallback((direction: -1 | 1) => {
    const el = subcatNavRef.current;
    if (!el) return;
    const step = Math.max(160, Math.round(el.clientWidth * 0.7));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  }, []);

  const handleSubcatPointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = subcatNavRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 1) return;

    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };
  }, []);

  const handleSubcatPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const state = dragStateRef.current;
    if (!state.active || state.pointerId !== e.pointerId) return;
    const el = subcatNavRef.current;
    if (!el) return;

    const dx = e.clientX - state.startX;
    if (!state.moved && Math.abs(dx) > 5) {
      state.moved = true;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
      setIsDraggingSubcat(true);
    }

    if (state.moved) {
      el.scrollLeft = state.startScrollLeft - dx;
    }
  }, []);

  const handleSubcatPointerEnd = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const state = dragStateRef.current;
    if (!state.active || state.pointerId !== e.pointerId) return;

    const wasMoved = state.moved;
    state.active = false;
    state.moved = false;

    const el = subcatNavRef.current;
    if (el && el.hasPointerCapture(e.pointerId)) {
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release errors
      }
    }

    setIsDraggingSubcat(false);
    if (wasMoved) {
      suppressClickUntilRef.current = performance.now() + 120;
    }
  }, []);

  const handleSubcatClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, idx: number) => {
      e.preventDefault();
      if (performance.now() < suppressClickUntilRef.current) return;

      const chipEl = e.currentTarget;
      revealChipInNav(chipEl);

      const supportsScrollTargetGroup =
        typeof CSS !== 'undefined' && CSS.supports('scroll-target-group: auto');
      if (!supportsScrollTargetGroup) {
        suppressSpyUntilRef.current = performance.now() + 700;
        const nav = subcatNavRef.current;
        if (nav) {
          nav.querySelectorAll<HTMLAnchorElement>('a.chip-btn').forEach((link) => {
            const isActive = link === chipEl;
            link.classList.toggle('target-current', isActive);
            link.setAttribute('aria-current', isActive ? 'true' : 'false');
          });
        }
      }

      const targetSection = document.getElementById(`menu-sub-${idx}`);
      if (targetSection) {
        targetSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        targetSection.focus({ preventScroll: true });
      }
    },
    [revealChipInNav],
  );

  const handleCustomItem = () => {
    const price = Number(customItemPrice);
    if (customItemName.trim() && !isNaN(price) && customItemPrice !== '') {
      setItem({
        id: 'custom_item_' + Date.now(),
        name: customItemName.trim(),
        price,
        restaurantId: selectedRestaurant,
        isCustom: true,
        customName: customItemName.trim(),
        customPrice: price,
        category: '',
        image: '',
        subCategory: '',
        flavors: '',
        portions: [],
      } satisfies MenuItem);
    }
  };

  if (!selectedRestaurant) return null;

  const renderPrice = (m: MenuItem) => {
    const display = getDisplayPriceForCuratedItem(
      m,
      activeCuratedMenu,
      menuPayload?.specialPrices,
    );
    if (display.originalPrice !== undefined && display.price < display.originalPrice) {
      return (
        <span className="option-price">
          <s className="text-muted" style={{ fontSize: 12 }}>
            ${display.originalPrice}
          </s>{' '}
          <span style={{ color: 'var(--error)' }}>${display.price}</span>
          {display.specialLabel && (
            <span className="badge badge-error" style={{ fontSize: 11, marginLeft: 4 }}>
              {display.specialLabel}
            </span>
          )}
          {display.lockedPortionHint && (
            <span className="label" style={{ marginLeft: 4 }}>
              ({display.lockedPortionHint})
            </span>
          )}
        </span>
      );
    }
    return (
      <span className="option-price">
        ${display.price}
        {display.lockedPortionHint && (
          <span className="label" style={{ marginLeft: 4 }}>
            ({display.lockedPortionHint})
          </span>
        )}
      </span>
    );
  };

  const renderBadges = (m: MenuItem) => {
    const isNew = !!(
      m.createdAt && Date.now() - new Date(m.createdAt).getTime() < newItemDisplayDays * 86400000
    );
    return (
      <>
        {isNew && (
          <span className="badge-new" style={{ marginLeft: 4 }}>
            新品
          </span>
        )}
        {m.limitedType && (
          <span className="badge badge-limited" style={{ fontSize: 11, marginLeft: 4 }}>
            {m.limitedType}
          </span>
        )}
      </>
    );
  };

  return (
    <div className="animate-slide-up">
      <div className="h3 mb-3">
        <UtensilsCrossed size={16} strokeWidth={1.5} />
        選擇餐點
      </div>

      {/* External Reference Menu Banner (menuUrl / menuNote) */}
      {(safeMenuUrl || currentRestaurant?.menuNote) && (
        <div
          className="mb-4"
          style={{
            padding: '10px 14px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--surface)',
            border: '1px solid var(--glass-border-hover)',
          }}
        >
          <div className="flex justify-between items-center gap-2 flex-wrap">
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="caption font-semibold" style={{ color: 'var(--text-primary)' }}>
                {isCustomOnlyMode ? '高頻變動／外部菜單模式' : '店家最新菜單參考'}
              </div>
              {currentRestaurant?.menuNote && (
                <div className="label mt-1" style={{ whiteSpace: 'pre-wrap' }}>
                  {currentRestaurant.menuNote}
                </div>
              )}
            </div>
            {safeMenuUrl && (
              <a
                href={safeMenuUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline btn-sm"
                style={{ flexShrink: 0, textDecoration: 'none' }}
              >
                <ExternalLink size={14} strokeWidth={1.75} />
                查看最新菜單
              </a>
            )}
          </div>
        </div>
      )}

      {/* Curated Menu Banner */}
      {activeCuratedMenu && (
        <div className="curated-banner mb-4">
          <div className="flex justify-between items-start gap-2 flex-wrap">
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="badge badge-primary">
                  <SlidersHorizontal size={11} strokeWidth={1.75} />
                  特製菜單模式
                </span>
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {activeCuratedMenu.title || '今日特製菜單'}
                </span>
                <span className="label mono">
                  精選 {curatedBaseItems.length} 項
                </span>
              </div>
              {activeCuratedMenu.announcement && (
                <p
                  className="caption mt-1"
                  style={{ color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}
                >
                  {activeCuratedMenu.announcement}
                </p>
              )}
              {curatedWindowState.hasWindow && (
                <div className="flex items-center gap-2 flex-wrap mt-2">
                  <span
                    className={classNames('badge', {
                      'badge-success': curatedWindowState.status === 'open',
                      'badge-warning': curatedWindowState.status === 'upcoming',
                      'badge-error': curatedWindowState.status === 'closed',
                    })}
                    style={{ fontSize: 11 }}
                  >
                    <Clock size={11} strokeWidth={1.75} />
                    {curatedWindowState.countdownText}
                  </span>
                  <span className="label mono" style={{ color: 'var(--text-primary)' }}>
                    點餐區間：{curatedWindowState.rangeText}
                  </span>
                  {!curatedWindowState.canOrder && (
                    <span
                      className="label"
                      style={{
                        color:
                          curatedWindowState.status === 'closed'
                            ? 'var(--error)'
                            : 'var(--warning)',
                        fontWeight: 600,
                      }}
                    >
                      （{curatedWindowState.statusLabel}，僅供預覽）
                    </span>
                  )}
                </div>
              )}
              <div className="flex items-center gap-2 flex-wrap mt-2">
                {Array.isArray(activeCuratedMenu.allowedExtraIds) &&
                  activeCuratedMenu.allowedExtraIds.length === 0 && (
                    <span className="label">· 不開放加點</span>
                  )}
                {!activeCuratedMenu.allowCustomItem && (
                  <span className="label">· 僅限表列品項</span>
                )}
                {!activeCuratedMenu.allowNote && (
                  <span className="label">· 關閉自由備註</span>
                )}
                {activeCuratedMenu.updatedBy && (
                  <span className="label">
                    · 設定者：{activeCuratedMenu.updatedBy}
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              className="chip-btn"
              onClick={() => {
                if (!selectedEmployee.trim()) {
                  addToast('error', '請先在上方選擇訂餐人再編輯特製菜單');
                  return;
                }
                setCuratedEditorOpen(true);
              }}
            >
              <SlidersHorizontal size={11} strokeWidth={1.75} />
              編輯
            </button>
          </div>
        </div>
      )}

      {/* Lightweight Custom-Only Mode: Hoisted Peer Order-Along + Quick Custom Entry */}
      {isCustomOnlyMode && (!activeCuratedMenu || activeCuratedMenu.allowCustomItem) && (
        <div className="mb-4 flex flex-col gap-3">
          {todayPeerOrders.length > 0 && (
            <div>
              <div className="caption mb-2 flex items-center gap-2">
                <Users size={14} strokeWidth={1.5} style={{ color: 'var(--primary)' }} />
                今日同事已點（點擊 +1 快速跟單）
              </div>
              <div className="flex flex-col gap-2">
                {todayPeerOrders.map((peer, idx) => {
                  const detail = [peer.sweetness, peer.ice, peer.note]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <div
                      key={`${peer.itemName}-${peer.unitPrice}-${idx}`}
                      className="quick-order-card"
                      onClick={() => handleFollowPeerOrder(peer)}
                    >
                      <div className="flex-1" style={{ minWidth: 0 }}>
                        <div className="option-name truncate">{peer.itemName}</div>
                        {detail && (
                          <div className="label truncate" style={{ marginTop: 2 }}>
                            {detail}
                          </div>
                        )}
                      </div>
                      <div className="text-right" style={{ flexShrink: 0 }}>
                        <span className="option-price mono">${peer.unitPrice}</span>
                        <div className="label mono">今日 {peer.totalQty} 份</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div
            style={{
              padding: '12px 14px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--surface)',
              border: '1px solid var(--primary-muted)',
            }}
          >
            <div className="caption mb-2 font-semibold" style={{ color: 'var(--text-primary)' }}>
              自行輸入今日餐點
            </div>
            <div className="flex gap-2 items-center flex-wrap">
              <input
                type="text"
                placeholder="輸入餐點名稱（例：今日特餐椒麻雞腿飯）"
                className="flex-1"
                style={{ minWidth: '160px' }}
                value={customItemName}
                onChange={(e) => setCustomItemName(e.target.value)}
              />
              <input
                type="number"
                placeholder="單價"
                style={{ width: '88px', flexShrink: 0 }}
                value={customItemPrice}
                onChange={(e) => setCustomItemPrice(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                    e.preventDefault();
                    handleCustomItem();
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ flexShrink: 0 }}
                onClick={handleCustomItem}
              >
                選擇客製
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Frequent orders */}
      {(visibleFrequentOrders.length > 0 || frequentOrdersLoading) && (
        <div className="mb-4">
          <div className="caption mb-2 flex items-center gap-2">
            <Zap size={14} strokeWidth={1.5} style={{ color: 'var(--primary)' }} />
            常用點餐
            {frequentOrdersLoading && <Loader2 size={12} className="animate-spin" />}
          </div>
          <div className="flex flex-col gap-2">
            {visibleFrequentOrders.map((fo, idx) => {
              const currentRest = menuPayload?.restaurants.find((r) => r.id === selectedRestaurant);
              const matchedItem = menuItems.find(
                (i) => String(i.id) === String(fo.itemId) || i.name === fo.itemName,
              );
              const isDrink = isDrinkItem(matchedItem, currentRest, selectedCategory);
              const detailParts = isDrink
                ? [fo.sweetness, fo.ice, fo.note].filter(Boolean)
                : [fo.note].filter(Boolean);
              return (
                <div
                  key={`${fo.itemId}-${idx}`}
                  className="quick-order-card"
                  onClick={() => handleFrequentOrder(fo)}
                >
                  <div className="flex-1" style={{ minWidth: 0 }}>
                    <div className="option-name truncate">{fo.itemName}</div>
                    {detailParts.length > 0 && (
                      <div className="label truncate" style={{ marginTop: 2 }}>
                        {detailParts.join(' · ')}
                      </div>
                    )}
                  </div>
                  <div className="text-right" style={{ flexShrink: 0 }}>
                    <span className="option-price mono">${fo.unitPrice}</span>
                    <div className="label mono">×{fo.count}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Search bar (hide when custom-only mode has no fixed items) */}
      {(!isCustomOnlyMode || curatedBaseItems.length > 0) && (
        <div className="search-bar mb-3">
          <Search size={16} strokeWidth={1.5} className="search-icon" />
          <input
            type="text"
            placeholder="搜尋餐點"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}

      {/* Sticky Subcategory Quick-Jump Chips (shown when >= 3 groups) */}
      {showSubcatNav && (
        <div className="subcat-nav-wrap">
          {canScrollLeft && (
            <button
              type="button"
              className="subcat-scroll-btn subcat-scroll-btn-start"
              aria-label="向左捲動子分類"
              onClick={() => scrollSubcatBy(-1)}
            >
              <ChevronLeft size={16} strokeWidth={2} />
            </button>
          )}
          <nav
            ref={subcatNavRef}
            className={classNames('subcat-nav', {
              'is-scrollable': canScrollLeft || canScrollRight,
              'is-dragging': isDraggingSubcat,
              'more-start': canScrollLeft,
              'more-end': canScrollRight,
            })}
            aria-label="餐點子分類快速跳轉"
            onPointerDown={handleSubcatPointerDown}
            onPointerMove={handleSubcatPointerMove}
            onPointerUp={handleSubcatPointerEnd}
            onPointerCancel={handleSubcatPointerEnd}
          >
            {subKeys.map((sub, idx) => (
              <a
                key={sub}
                href={`#menu-sub-${idx}`}
                className="chip-btn"
                draggable={false}
                onClick={(e) => handleSubcatClick(e, idx)}
              >
                {sub === FEATURED_KEY ? '優先推薦' : sub}
                <span className="mono" style={{ opacity: 0.65 }}>
                  {groupedItems[sub].length}
                </span>
              </a>
            ))}
          </nav>
          {canScrollRight && (
            <button
              type="button"
              className="subcat-scroll-btn subcat-scroll-btn-end"
              aria-label="向右捲動子分類"
              onClick={() => scrollSubcatBy(1)}
            >
              <ChevronRight size={16} strokeWidth={2} />
            </button>
          )}
        </div>
      )}

      {/* Grouped items */}
      {subKeys.map((sub, sectionIdx) => (
        <section
          key={sub}
          id={`menu-sub-${sectionIdx}`}
          tabIndex={-1}
          className={classNames('menu-sub-section mb-4', {
            'menu-sub-section-deferred': sectionIdx >= 2,
          })}
          style={{ scrollMarginTop: '64px' }}
        >
          {(sub !== '其他' || subKeys.length > 1) && (
            <div className="caption mb-2 flex items-center gap-1">
              {sub === FEATURED_KEY ? (
                <>
                  <Flame size={14} strokeWidth={1.5} style={{ color: 'var(--primary)' }} />
                  優先推薦與期間限定
                </>
              ) : (
                sub
              )}
            </div>
          )}
          <div className="option-grid">
            {groupedItems[sub].map((m, idx) =>
              m.image ? (
                <div
                  key={`${m.id}-${m.name}-${idx}`}
                  className={classNames('option-card menu-card', {
                    selected: selectedItem?.id === m.id,
                  })}
                  onClick={() => setItem(m)}
                >
                  <img
                    src={m.image}
                    alt={m.name}
                    className="menu-card-img"
                    loading="lazy"
                  />
                  <div className="menu-card-body">
                    <span className="option-name">
                      {m.name}
                      {renderBadges(m)}
                    </span>
                    {renderPrice(m)}
                  </div>
                </div>
              ) : (
                <div
                  key={`${m.id}-${m.name}-${idx}`}
                  className={classNames('option-card', {
                    selected: selectedItem?.id === m.id,
                  })}
                  onClick={() => setItem(m)}
                >
                  <span className="option-name">
                    {m.name}
                    {renderBadges(m)}
                  </span>
                  {renderPrice(m)}
                </div>
              ),
            )}
          </div>
        </section>
      ))}

      {subKeys.length === 0 && !isCustomOnlyMode && (
        <div className="caption text-center text-muted" style={{ padding: '20px 0' }}>
          {search.trim()
            ? '找不到符合搜尋條件的餐點'
            : '目前沒有可選擇的餐點'}
        </div>
      )}

      {/* Custom item input (hidden when hoisted in custom-only mode or disabled by curated menu) */}
      {!isCustomOnlyMode && (!activeCuratedMenu || activeCuratedMenu.allowCustomItem) && (
        <>
          <hr className="divider" />
          <div className="caption mb-2">自行輸入餐點</div>
          <div className="flex gap-2 items-center flex-wrap">
            <input
              type="text"
              placeholder="餐點名稱"
              className="flex-1"
              style={{ minWidth: '140px' }}
              value={customItemName}
              onChange={(e) => setCustomItemName(e.target.value)}
            />
            <input
              type="number"
              placeholder="單價"
              style={{ width: '88px', flexShrink: 0 }}
              value={customItemPrice}
              onChange={(e) => setCustomItemPrice(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                  e.preventDefault();
                  handleCustomItem();
                }
              }}
            />
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ flexShrink: 0 }}
              onClick={handleCustomItem}
            >
              選擇
            </button>
          </div>
        </>
      )}

      {activeCuratedMenu && (
        <CuratedMenuEditorModal
          open={curatedEditorOpen}
          onClose={() => setCuratedEditorOpen(false)}
          category={selectedCategory}
          restaurantId={selectedRestaurant}
        />
      )}
    </div>
  );
}
