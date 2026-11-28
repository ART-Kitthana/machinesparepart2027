import React, { useMemo, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useInventory } from '../contexts/InventoryContext';
import { formatDateTime } from '../lib/formatters';
import { markAllNotificationsRead, markNotificationRead } from '../services/inventoryService';
import { NavRoute } from '../types/inventory';

interface Props {
  onNavigate: (route: NavRoute) => void;
}

export const NotificationsPage: React.FC<Props> = ({ onNavigate }) => {
  const { notifications, settings } = useInventory();
  const [filterType, setFilterType] = useState<'ALL' | 'low_stock' | 'out_of_stock' | 'pending_approval' | 'monthly_closing'>('ALL');

  const filtered = useMemo(() => {
    if (filterType === 'ALL') return notifications;
    return notifications.filter((n) => n.type === filterType);
  }, [notifications, filterType]);

  const unreadIds = useMemo(
    () => notifications.filter((n) => !n.isRead).map((n) => n.id),
    [notifications]
  );

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E8E5F1] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-[#F8F7FC] p-1 rounded-xl border border-[#E8E5F1]">
          {(
            [
              { id: 'ALL', label: 'ทั้งหมด' },
              { id: 'low_stock', label: 'ใกล้หมด' },
              { id: 'out_of_stock', label: 'สินค้าหมด' },
              { id: 'pending_approval', label: 'รออนุมัติ' },
              { id: 'monthly_closing', label: 'ปิดยอด' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilterType(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                filterType === t.id
                  ? 'bg-white text-[#333547] shadow-xs'
                  : 'text-[#666980] hover:text-[#333547]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={unreadIds.length === 0}
          onClick={() => markAllNotificationsRead(unreadIds)}
          className="h-9 px-4 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-xs font-medium text-[#333547] hover:bg-[#E9E2F5]/40 disabled:opacity-40 inline-flex items-center gap-1.5"
        >
          <CheckCheck className="w-4 h-4" />
          อ่านทั้งหมดแล้ว ({unreadIds.length})
        </button>
      </div>

      <div className="bg-white border border-[#E8E5F1] rounded-2xl divide-y divide-[#E8E5F1]">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Bell className="w-8 h-8 text-[#666980]/40 mx-auto mb-2" />
            <p className="text-sm text-[#666980]">ไม่มีรายการแจ้งเตือนในหมวดหมู่นี้</p>
          </div>
        ) : (
          filtered.map((n) => (
            <div
              key={n.id}
              onClick={async () => {
                if (!n.isRead) await markNotificationRead(n.id);
                if (n.targetRoute) onNavigate(n.targetRoute);
              }}
              className={`p-4 sm:p-5 flex items-start justify-between gap-4 cursor-pointer hover:bg-[#F8F7FC] transition-colors ${
                !n.isRead ? 'bg-[#E9E2F5]/20' : ''
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  <span
                    className={`font-semibold ${
                      n.type === 'out_of_stock'
                        ? 'text-[#943B52]'
                        : n.type === 'low_stock'
                          ? 'text-[#8A5A19]'
                          : n.type === 'pending_approval'
                            ? 'text-[#2B5B84]'
                            : 'text-[#1F6B52]'
                    }`}
                  >
                    {n.type === 'out_of_stock'
                      ? 'สินค้าหมด'
                      : n.type === 'low_stock'
                        ? 'ใกล้หมด'
                        : n.type === 'pending_approval'
                          ? 'รออนุมัติ'
                          : 'ปิดยอดรายเดือน'}
                  </span>
                  <span className="text-[#666980]">·</span>
                  <span className="font-mono text-[#666980]">
                    {formatDateTime(n.createdAt, settings.dateCalendar)}
                  </span>
                  {!n.isRead && (
                    <>
                      <span className="text-[#666980]">·</span>
                      <span className="font-semibold text-[#5B468A]">ใหม่</span>
                    </>
                  )}
                </div>
                <div className="text-sm font-semibold text-[#333547]">{n.title}</div>
                <div className="text-xs text-[#666980]">{n.message}</div>
              </div>
              <span className="text-xs font-medium text-[#5B468A] shrink-0">เปิดดู</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
