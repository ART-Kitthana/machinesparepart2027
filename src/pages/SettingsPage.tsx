import React, { useEffect, useState } from 'react';
import { BookOpen, Database, Download, Save, Upload } from 'lucide-react';
import { useInventory } from '../contexts/InventoryContext';
import { hasPermission } from '../lib/permissions';
import {
  exportFullBackupJson,
  restoreBackupJson,
  saveSystemSettings,
} from '../services/inventoryService';

export const SettingsPage: React.FC = () => {
  const { settings, userProfile, triggerSeed492, pushToast } = useInventory();
  const isAdmin = hasPermission(userProfile, 'settings.manage');
  const isSuperAdmin = userProfile?.role === 'super_admin';

  const [form, setForm] = useState({
    companyName: settings.companyName,
    plantCode: settings.plantCode,
    dateCalendar: settings.dateCalendar,
    requireIssueApproval: settings.requireIssueApproval,
    requireAdjApproval: settings.requireAdjApproval,
    autoCloseDay: settings.autoCloseDay || 1,
    autoCloseTime: settings.autoCloseTime || '00:05',
    currency: settings.currency || 'THB',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({
      companyName: settings.companyName,
      plantCode: settings.plantCode,
      dateCalendar: settings.dateCalendar,
      requireIssueApproval: settings.requireIssueApproval,
      requireAdjApproval: settings.requireAdjApproval,
      autoCloseDay: settings.autoCloseDay || 1,
      autoCloseTime: settings.autoCloseTime || '00:05',
      currency: settings.currency || 'THB',
    });
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setSaving(true);
    try {
      await saveSystemSettings(form, userProfile);
      pushToast({ type: 'success', title: 'บันทึกการตั้งค่าระบบสำเร็จ' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'บันทึกไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadBackup = async () => {
    try {
      const json = await exportFullBackupJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sparecore-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast({ type: 'success', title: 'ดาวน์โหลดไฟล์ Backup JSON สำเร็จ' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'สำรองข้อมูลไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !userProfile) return;
    try {
      const text = await file.text();
      const count = await restoreBackupJson(text, userProfile);
      pushToast({
        type: 'success',
        title: 'กู้คืนข้อมูลสำเร็จ',
        message: `นำเข้าเอกสารกลับคืนสู่ Firestore จำนวน ${count} รายการ`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'กู้คืนข้อมูลไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSave}
        className="bg-white border border-[#E8E5F1] rounded-2xl p-6 space-y-5"
      >
        <div>
          <h2 className="text-base font-semibold text-[#333547]">ตั้งค่าองค์กรและรูปแบบการแสดงผล</h2>
          <p className="text-xs text-[#666980]">กำหนดชื่อโรงงาน รูปแบบปี พ.ศ./ค.ศ. และขั้นตอนการอนุมัติ</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#333547] mb-1">ชื่อโรงงาน / บริษัท</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm disabled:bg-[#F8F7FC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#333547] mb-1">รหัสโรงงาน (Plant Code)</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={form.plantCode}
              onChange={(e) => setForm({ ...form, plantCode: e.target.value })}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] font-mono text-sm disabled:bg-[#F8F7FC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#333547] mb-1">รูปแบบปฏิทิน (พ.ศ. / ค.ศ.)</label>
            <select
              disabled={!isAdmin}
              value={form.dateCalendar}
              onChange={(e) => setForm({ ...form, dateCalendar: e.target.value as 'BE' | 'CE' })}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm disabled:bg-[#F8F7FC]"
            >
              <option value="BE">พุทธศักราช (พ.ศ.)</option>
              <option value="CE">คริสต์ศักราช (ค.ศ.)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <label className="flex items-center justify-between p-4 rounded-xl bg-[#F8F7FC] border border-[#E8E5F1] cursor-pointer">
            <div>
              <div className="text-sm font-medium text-[#333547]">ต้องอนุมัติใบเบิกอะไหล่ก่อนตัดสต๊อก</div>
              <div className="text-xs text-[#666980]">ส่งใบเบิกให้ Approver อนุมัติก่อนหักยอดคงเหลือ</div>
            </div>
            <input
              type="checkbox"
              disabled={!isAdmin}
              checked={form.requireIssueApproval}
              onChange={(e) => setForm({ ...form, requireIssueApproval: e.target.checked })}
              className="w-4 h-4 accent-[#333547]"
            />
          </label>

          <label className="flex items-center justify-between p-4 rounded-xl bg-[#F8F7FC] border border-[#E8E5F1] cursor-pointer">
            <div>
              <div className="text-sm font-medium text-[#333547]">ต้องอนุมัติรายการปรับปรุงสต๊อก</div>
              <div className="text-xs text-[#666980]">ส่งรายการตรวจนับ/ปรับเพิ่ม-ลดให้ Approver อนุมัติ</div>
            </div>
            <input
              type="checkbox"
              disabled={!isAdmin}
              checked={form.requireAdjApproval}
              onChange={(e) => setForm({ ...form, requireAdjApproval: e.target.checked })}
              className="w-4 h-4 accent-[#333547]"
            />
          </label>
        </div>

        {isAdmin && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 rounded-xl bg-[#333547] text-white text-xs font-semibold hover:bg-[#464961] inline-flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              {saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}
            </button>
          </div>
        )}
      </form>

      {/* Seed, Backup & Restore */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E8E5F1] rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-[#5B468A]" />
            <h3 className="text-base font-semibold text-[#333547]">ข้อมูลเริ่มต้น & สำรองฐานข้อมูล</h3>
          </div>
          <p className="text-xs text-[#666980]">
            สามารถซิงค์รายการอะไหล่ตั้งต้น 492 รายการ หรือสำรองและกู้คืนข้อมูลทั้งระบบเป็นไฟล์ JSON
          </p>
          <div className="flex flex-wrap gap-2.5">
            {isAdmin && (
              <button
                type="button"
                onClick={triggerSeed492}
                className="h-10 px-4 rounded-xl bg-[#E9E2F5] text-[#5B468A] text-xs font-semibold hover:bg-[#DDD3EE]"
              >
                ซิงค์ทะเบียนอะไหล่ 492 รายการ
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="h-10 px-4 rounded-xl bg-[#DDEFE8] text-[#1F6B52] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              Export Backup (.json)
            </button>
            {isSuperAdmin && (
              <label className="h-10 px-4 rounded-xl border border-[#E8E5F1] bg-white text-xs font-medium text-[#333547] hover:bg-[#F8F7FC] inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-4 h-4" />
                Restore JSON
                <input type="file" accept=".json" className="hidden" onChange={handleRestoreFile} />
              </label>
            )}
          </div>
        </div>

        {/* Installation & Deploy Guide */}
        <div className="bg-white border border-[#E8E5F1] rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[#2B5B84]" />
            <h3 className="text-base font-semibold text-[#333547]">คู่มือติดตั้งและ Deploy (Production)</h3>
          </div>
          <div className="text-xs text-[#666980] space-y-2 leading-relaxed">
            <p>1. Build แอปพลิเคชัน: <code className="font-mono bg-[#F8F7FC] px-1.5 py-0.5 rounded">npm run build</code></p>
            <p>2. Deploy กฎความปลอดภัย Firestore: <code className="font-mono bg-[#F8F7FC] px-1.5 py-0.5 rounded">firebase deploy --only firestore:rules</code></p>
            <p>
              3. Deploy Cloud Functions ปิดยอดอัตโนมัติ (ไฟล์ <code className="font-mono bg-[#F8F7FC] px-1.5 py-0.5 rounded">functions/src/index.ts</code> ตั้งเวลา{' '}
              <code className="font-mono">5 0 1 * *</code> Asia/Bangkok):{' '}
              <code className="font-mono bg-[#F8F7FC] px-1.5 py-0.5 rounded">firebase deploy --only functions</code>
            </p>
            <p>4. Deploy Hosting: <code className="font-mono bg-[#F8F7FC] px-1.5 py-0.5 rounded">firebase deploy --only hosting</code></p>
          </div>
        </div>
      </div>
    </div>
  );
};
