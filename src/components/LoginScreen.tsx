import React from 'react';
import { ArrowRight, Boxes, CheckCircle2, LockKeyhole, ShieldCheck } from 'lucide-react';
import { useInventory } from '../contexts/InventoryContext';

export const LoginScreen: React.FC = () => {
  const { loginWithGoogle } = useInventory();

  return (
    <div className="min-h-screen bg-[#F8F7FC] flex flex-col justify-center items-center p-4 sm:p-8">
      <div className="w-full max-w-4xl bg-white border border-[#E8E5F1] rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Brand & Architecture Panel */}
        <div className="lg:col-span-6 bg-[#E9E2F5]/55 p-8 sm:p-10 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#E8E5F1]">
          <div>
            <div className="inline-flex items-center gap-2.5 mb-6">
              <div className="w-10 h-10 rounded-xl bg-[#333547] text-white flex items-center justify-center">
                <Boxes className="w-5 h-5" />
              </div>
              <span className="text-lg font-semibold tracking-tight text-[#333547]">
                SpareCore ERP
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold text-[#333547] leading-tight mb-4 [text-wrap:balance]">
              ระบบบริหารคลังอะไหล่เครื่องจักรระดับมืออาชีพ
            </h1>
            <p className="text-sm text-[#666980] leading-relaxed mb-8">
              ควบคุมการรับเข้า เบิกออก ปรับปรุงสต๊อก โอนย้ายระหว่างคลัง และปิดยอดรายเดือนแบบ Snapshot อัตโนมัติ พร้อมบันทึก Audit Log ทุกความเคลื่อนไหวบน Cloud Firestore
            </p>
          </div>

          <div className="space-y-3 text-sm text-[#333547]">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-[#1F6B52] shrink-0 mt-0.5" />
              <span>Transaction ระดับฐานข้อมูล ป้องกันการเบิกเกินและยอดติดลบ</span>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-[#1F6B52] shrink-0 mt-0.5" />
              <span>Monthly Closing ยกยอดอัตโนมัติและล็อกงวดเดือนที่ปิดบัญชีแล้ว</span>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-[#1F6B52] shrink-0 mt-0.5" />
              <span>ควบคุมสิทธิ์ 6 ระดับและกำหนดสิทธิ์รายส่วนผ่าน Firebase Security Rules</span>
            </div>
          </div>
        </div>

        {/* Right Sign-in Panel */}
        <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center">
          <div className="mb-8">
            <p className="text-xs font-medium text-[#666980] mb-1.5">
              ยืนยันตัวตนเพื่อเข้าใช้งานระบบ (ผู้สมัครใหม่รอ Super Admin อนุมัติ)
            </p>
            <h2 className="text-2xl font-bold text-[#333547]">เข้าสู่ระบบคลังอะไหล่</h2>
          </div>

          <button
            type="button"
            onClick={loginWithGoogle}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#333547] text-white text-sm font-medium hover:bg-[#464961] active:scale-[0.99] transition-all flex items-center justify-center gap-3 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>เข้าสู่ระบบด้วยบัญชี Google</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="mt-8 pt-6 border-t border-[#E8E5F1]">
            <div className="flex items-center gap-2 text-xs font-medium text-[#333547] mb-3">
              <LockKeyhole className="w-3.5 h-3.5 text-[#5B468A]" />
              <span>สิทธิ์การเข้าถึงตามบทบาท (RBAC)</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs text-[#666980]">
              <div className="p-2.5 rounded-xl bg-[#F8F7FC] border border-[#E8E5F1]">
                <div className="font-medium text-[#333547]">Super Admin / Admin</div>
                <div>อนุมัติผู้ใช้ ตั้งค่า ปิดยอด กำหนดสิทธิ์</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F8F7FC] border border-[#E8E5F1]">
                <div className="font-medium text-[#333547]">Storekeeper</div>
                <div>รับเข้า เบิกออก ปรับยอด โอนย้าย</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F8F7FC] border border-[#E8E5F1]">
                <div className="font-medium text-[#333547]">Approver</div>
                <div>อนุมัติใบเบิกและปรับปรุงสต๊อก</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F8F7FC] border border-[#E8E5F1]">
                <div className="font-medium text-[#333547]">Staff / Viewer</div>
                <div>กดขอเบิกอะไหล่ / ดูรายงานตามสิทธิ์</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
