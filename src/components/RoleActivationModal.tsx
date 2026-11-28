import React, { useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import { useInventory } from '../contexts/InventoryContext';
import { ALL_ROLES } from '../lib/permissions';
import { activateRoleWithPasscode } from '../services/inventoryService';
import { ROLE_DESCRIPTIONS, ROLE_LABELS, UserRole } from '../types/inventory';

interface Props {
  open: boolean;
  onClose: () => void;
}

const ROLES: UserRole[] = ALL_ROLES;

export const RoleActivationModal: React.FC<Props> = ({ open, onClose }) => {
  const { userProfile, refreshProfile, pushToast } = useInventory();
  const [selectedRole, setSelectedRole] = useState<UserRole>(userProfile?.role || 'storekeeper');
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open || !userProfile) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setSubmitting(true);
    try {
      await activateRoleWithPasscode(userProfile.uid, selectedRole, passcode);
      await refreshProfile();
      pushToast({
        type: 'success',
        title: 'อัปเดตสิทธิ์การใช้งานสำเร็จ',
        message: `บทบาทปัจจุบันของคุณคือ ${ROLE_LABELS[selectedRole]}`,
      });
      setPasscode('');
      onClose();
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'ยืนยันสิทธิ์ไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#333547]/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-[#E8E5F1] rounded-2xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E9E2F5] text-[#5B468A] flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#333547]">ยืนยันสิทธิ์การใช้งาน (Role Code)</h3>
              <p className="text-xs text-[#666980]">สิทธิ์ปัจจุบัน: {ROLE_LABELS[userProfile.role]}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#666980] hover:bg-[#F8F7FC] transition-colors"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#333547] mb-1.5">
              เลือกบทบาทที่ต้องการเปิดใช้งาน
            </label>
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value as UserRole)}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-sm text-[#333547] focus:outline-none focus:border-[#5B468A]"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-[#666980]">{ROLE_DESCRIPTIONS[selectedRole]}</p>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#333547] mb-1.5">
              รหัสยืนยันสิทธิ์ (Passcode)
            </label>
            <input
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="กรอกรหัสยืนยันบทบาท"
              required
              className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-white text-sm text-[#333547] font-mono focus:outline-none focus:border-[#5B468A]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#E8E5F1] text-xs font-medium text-[#666980] hover:bg-[#F8F7FC]"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-[#333547] text-white text-xs font-medium hover:bg-[#464961] disabled:opacity-50"
            >
              {submitting ? 'กำลังตรวจสอบ...' : 'ยืนยันรหัสสิทธิ์'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
