import { useMemo, useState } from 'react';
import classNames from 'classnames';
import {
  ArrowLeft,
  CalendarClock,
  CalendarPlus,
  Clock,
  SlidersHorizontal,
} from 'lucide-react';
import { useStore } from '../../store';
import { useToast } from '../../hooks/useToast';
import { useNowTick } from '../../hooks/useNowTick';
import { getTodayDateString } from '../../services/firestoreApi';
import {
  evaluateCuratedOrderWindow,
  formatDateWithWeekday,
} from '../../utils/curatedMenu';
import CuratedMenuEditorModal from './CuratedMenuEditorModal';
import type { ScheduledCuratedMenu } from '../../types';

export default function ScheduledCuratedBar() {
  const date = useStore((s) => s.date);
  const selectedCategory = useStore((s) => s.selectedCategory);
  const selectedRestaurant = useStore((s) => s.selectedRestaurant);
  const selectedEmployee = useStore((s) => s.selectedEmployee);
  const menuPayload = useStore((s) => s.menuPayload);
  const scheduledCuratedMenus = useStore((s) => s.scheduledCuratedMenus);
  const openScheduledCuratedMenu = useStore((s) => s.openScheduledCuratedMenu);
  const returnToToday = useStore((s) => s.returnToToday);
  const addToast = useToast((s) => s.addToast);

  const todayStr = useMemo(() => getTodayDateString(), []);
  const isViewingNonToday = Boolean(date && date !== todayStr);

  const hasTimedEvents = useMemo(
    () =>
      scheduledCuratedMenus.some(
        (s) =>
          Boolean(s.curatedMenu.orderStartAt) ||
          Boolean(s.curatedMenu.orderEndAt),
      ),
    [scheduledCuratedMenus],
  );
  const nowMs = useNowTick(hasTimedEvents, 15_000);

  const [editorState, setEditorState] = useState<{
    open: boolean;
    allowPickTarget: boolean;
    targetDate: string;
    category: string;
    restaurantId: string;
  }>({
    open: false,
    allowPickTarget: false,
    targetDate: todayStr,
    category: '正餐',
    restaurantId: '',
  });

  const getRestName = (rid: string) =>
    menuPayload?.restaurants.find((r) => r.id === rid)?.name || rid;

  const openCreateModal = () => {
    if (!selectedEmployee.trim()) {
      addToast('error', '請先在上方選擇訂餐人再建立預約特製菜單');
      return;
    }
    setEditorState({
      open: true,
      allowPickTarget: true,
      targetDate: date || todayStr,
      category: selectedCategory || '正餐',
      restaurantId: selectedRestaurant || '',
    });
  };

  const openEditScheduled = (item: ScheduledCuratedMenu) => {
    if (!selectedEmployee.trim()) {
      addToast('error', '請先在上方選擇訂餐人再編輯特製菜單');
      return;
    }
    setEditorState({
      open: true,
      allowPickTarget: false,
      targetDate: item.date,
      category: item.category,
      restaurantId: item.restaurantId,
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Non-today active date context banner */}
      {isViewingNonToday && (
        <div className="date-context-banner animate-slide-up">
          <div className="flex items-center gap-2 flex-wrap" style={{ minWidth: 0 }}>
            <CalendarClock
              size={16}
              strokeWidth={1.75}
              style={{ color: 'var(--primary)', flexShrink: 0 }}
            />
            <span className="caption" style={{ color: 'var(--text-primary)' }}>
              目前正在檢視{' '}
              <b className="mono">{formatDateWithWeekday(date)}</b>{' '}
              {date > todayStr ? '預約訂餐（訂單將彙總至此日）' : '歷史訂餐'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ flexShrink: 0 }}
            onClick={() => void returnToToday()}
          >
            <ArrowLeft size={14} strokeWidth={1.75} />
            返回今日 ({todayStr.slice(5)})
          </button>
        </div>
      )}

      {/* Scheduled / Time-Windowed Curated Menus Card */}
      {scheduledCuratedMenus.length > 0 ? (
        <div className="card scheduled-bar animate-slide-up">
          <div className="flex justify-between items-center gap-2 flex-wrap mb-3">
            <div className="h3" style={{ margin: 0 }}>
              <CalendarClock size={16} strokeWidth={1.75} style={{ color: 'var(--primary)' }} />
              預約／限時特製菜單
              <span className="badge badge-primary mono" style={{ fontSize: 11 }}>
                {scheduledCuratedMenus.length}
              </span>
            </div>
            <button
              type="button"
              className="chip-btn"
              onClick={openCreateModal}
            >
              <CalendarPlus size={12} strokeWidth={1.75} />
              建立預約特製菜單
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {scheduledCuratedMenus.map((ev) => {
              const win = evaluateCuratedOrderWindow(ev.curatedMenu, nowMs);
              const isCurrent =
                date === ev.date &&
                selectedCategory === ev.category &&
                selectedRestaurant === ev.restaurantId;
              const restName = getRestName(ev.restaurantId);
              const badgeClass =
                win.status === 'closed'
                  ? 'badge-error'
                  : win.status === 'upcoming'
                    ? 'badge-warning'
                    : 'badge-success';

              return (
                <div
                  key={`${ev.date}_${ev.category}_${ev.restaurantId}`}
                  className={classNames('scheduled-card', {
                    active: isCurrent,
                    closed: win.status === 'closed',
                  })}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="badge badge-primary mono" style={{ fontSize: 11 }}>
                        {formatDateWithWeekday(ev.date)}
                      </span>
                      <span className="badge badge-default" style={{ fontSize: 11 }}>
                        {ev.category}
                      </span>
                      <span
                        className="font-semibold truncate"
                        style={{ color: 'var(--text-primary)', fontSize: 14 }}
                      >
                        {restName}
                      </span>
                      {ev.curatedMenu.title && (
                        <span className="caption truncate">
                          · {ev.curatedMenu.title}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap mt-1">
                      <span className={classNames('badge', badgeClass)} style={{ fontSize: 11 }}>
                        <Clock size={11} strokeWidth={1.75} />
                        {win.hasWindow ? win.countdownText : '開放預購中'}
                      </span>
                      {win.rangeText && (
                        <span className="label mono">
                          開放：{win.rangeText}
                        </span>
                      )}
                      <span className="label mono">
                        · {ev.curatedMenu.allowedItemIds.length} 項餐點
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2" style={{ flexShrink: 0 }}>
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={() => openEditScheduled(ev)}
                      title="編輯此預約特製菜單與時間區間"
                    >
                      <SlidersHorizontal size={11} strokeWidth={1.75} />
                      編輯
                    </button>
                    {isCurrent ? (
                      <span className="badge badge-primary" style={{ fontSize: 11 }}>
                        目前檢視中
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={classNames('btn btn-sm', {
                          'btn-primary': win.canOrder,
                          'btn-outline': !win.canOrder,
                        })}
                        onClick={() =>
                          void openScheduledCuratedMenu(
                            ev.date,
                            ev.category,
                            ev.restaurantId,
                          )
                        }
                      >
                        {win.canOrder ? '前往點餐' : '檢視菜單'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex justify-end">
          <button
            type="button"
            className="chip-btn"
            onClick={openCreateModal}
            title="預先為未來日期建立特製菜單並設定開放點餐時間區間，不影響今日日常訂餐"
          >
            <CalendarPlus size={12} strokeWidth={1.75} />
            建立預約／限時特製菜單
          </button>
        </div>
      )}

      <CuratedMenuEditorModal
        open={editorState.open}
        onClose={() => setEditorState((prev) => ({ ...prev, open: false }))}
        category={editorState.category}
        restaurantId={editorState.restaurantId}
        targetDate={editorState.targetDate}
        allowPickTarget={editorState.allowPickTarget}
      />
    </div>
  );
}
