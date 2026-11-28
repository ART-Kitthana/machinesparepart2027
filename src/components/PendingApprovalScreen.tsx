import React, { useState } from 'react';
import { Boxes, Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { useInventory } from '../contexts/InventoryContext';
import { ROLE_LABELS } from '../types/inventory';

export const PendingApprovalScreen: React.FC = () => {
  const { userProfile, refreshProfile, logout, pushToast } = useInventory();
  const [checking, setChecking] = useState(false);

  if (!userProfile) return null;

  const isSuspended = userProfile.status === 'suspended';

  const handleCheck = async () => {
    setChecking(true);
    try {
      await refreshProfile();
      pushToast({
        type: 'info',
        title: 'อัปเดตสถานะล่าสุดแล้ว',
        message:
          userProfile.status === 'pending'
            ? 'บัญชียังอยู่ระหว่างรอ Super Admin อนุมัติ'
            : undefined,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'ตรวจสอบสถานะไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F7FC] flex flex-col justify-center items-center p-4 sm:p-8">
      <div className="w-full max-w-lg bg-white border border-[#E8E5F1] rounded-3xl p-8 space-y-6 text-center">
        <div className="inline-flex items-center gap-2.5 justify-center">
          <div className="w-10 h-10 rounded-xl bg-[#333547] text-white flex items-center justify-center">
            <Boxes className="w-5 h-5" />
          </div>
          <span className="text-lg font-semibold tracking-tight text-[#333547]">
            SpareCore ERP
          </span>
        </div>

        <div
          className={`w-16 h-16 rounded-2xl mx-auto flex items-center justify-center ${
            isSuspended ? 'bg-[#F7E4E9] text-[#943B52]' : 'bg-[#FBF1DF] text-[#8A5A19]'
          }`}
        >
          {isSuspended ? <ShieldAlert className="w-8 h-8" /> : <Clock className="w-8 h-8" />}
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-bold text-[#333547]">
            {isSuspended
              ? 'บัญชีของคุณถูกระงับการใช้งาน'
              : 'รอการอนุมัติเข้าใช้งานระบบจาก Super Admin'}
          </h1>
          <p className="text-sm text-[#666980] leading-relaxed">
            {isSuspended
              ? 'กรุณาติดต่อ Super Admin เพื่อเปิดใช้งานสิทธิ์เข้าสู่ระบบบริหารคลังอะไหล่'
              : 'บัญชีของคุณถูกสร้างเรียบร้อยแล้ว และอยู่ระหว่างรอ Super Admin ตรวจสอบยืนยันตัวตนพร้อมกำหนดสิทธิ์ส่วนที่สามารถเข้าใช้งานได้'}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#F8F7FC] border border-[#E8E5F1] text-left space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#666980]">ชื่อผู้ใช้งาน:</span>
            <span className="font-semibold text-[#333547]">{userProfile.displayName}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#666980]">อีเมล:</span>
            <span className="font-mono text-[#333547]">{userProfile.email}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#666980]">ตำแหน่งเริ่มต้น:</span>
            <span className="font-medium text-[#5B468A]">{ROLE_LABELS[userProfile.role]}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#666980]">สถานะบัญชี:</span>
            <span
              className={`font-semibold ${
                isSuspended ? 'text-[#943B52]' : 'text-[#8A5A19]'
              }`}
            >
              {isSuspended ? 'Suspended (ถูกระงับ)' : 'Pending Approval (รออนุมัติ)'}
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            onClick={handleCheck}
            disabled={checking}
            className="flex-1 h-11 px-4 rounded-xl bg-[#333547] text-white text-sm font-medium hover:bg-[#464961] disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            ตรวจสอบสถานะอีกครั้ง
          </button>
          <button
            type="button"
            onClick={logout}
            className="h-11 px-4 rounded-xl border border-[#E8E5F1] text-sm font-medium text-[#943B52] hover:bg-[#F7E4E9]/50 inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            ออกจากระบบ
          </button>
        </div>
      </div>
    </div>
  );
};
