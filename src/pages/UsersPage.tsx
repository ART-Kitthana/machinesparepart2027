import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  KeyRound,
  Shield,
  SlidersHorizontal,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useInventory } from '../contexts/InventoryContext';
import { formatDateTime } from '../lib/formatters';
import {
  ALL_ROLES,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_GROUPS,
  SPECIFIC_PERMISSION_KEYS,
  summarizePermissions,
} from '../lib/permissions';
import { updateRolePasscode, updateUserRoleByAdmin } from '../services/inventoryService';
import {
  PermissionKey,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  UserProfile,
  UserRole,
} from '../types/inventory';

export const UsersPage: React.FC = () => {
  const { usersList, auditLogs, userProfile, settings, pushToast } = useInventory();
  const [tab, setTab] = useState<'users' | 'permissions' | 'audit'>('users');
  const [editingPassRole, setEditingPassRole] = useState<UserRole>('staff');
  const [newPasscode, setNewPasscode] = useState('');

  // Super Admin User Access & Granular Permission Editor Modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('staff');
  const [editStatus, setEditStatus] = useState<'pending' | 'active' | 'suspended'>('active');
  const [editDepartment, setEditDepartment] = useState('');
  const [editPermissions, setEditPermissions] = useState<PermissionKey[]>([]);
  const [savingUser, setSavingUser] = useState(false);

  const isAdmin = userProfile && ['super_admin', 'admin'].includes(userProfile.role);
  const isSuperAdmin = userProfile?.role === 'super_admin';

  const pendingUsers = useMemo(
    () => usersList.filter((u) => u.status === 'pending'),
    [usersList]
  );

  const openPermissionEditor = (u: UserProfile, forceApprove = false) => {
    setEditingUser(u);
    setEditRole(u.role);
    setEditStatus(forceApprove ? 'active' : u.status);
    setEditDepartment(u.department || '');
    const initialPerms = Array.isArray(u.permissions)
      ? u.permissions
      : DEFAULT_ROLE_PERMISSIONS[u.role] || [];
    setEditPermissions([...initialPerms]);
  };

  const handleSelectRoleInModal = (nextRole: UserRole) => {
    setEditRole(nextRole);
    setEditPermissions([...(DEFAULT_ROLE_PERMISSIONS[nextRole] || [])]);
  };

  const togglePermission = (perm: PermissionKey) => {
    if (perm === 'all') {
      setEditPermissions((prev) => (prev.includes('all') ? [] : ['all']));
      return;
    }
    setEditPermissions((prev) => {
      const base = prev.includes('all') ? [...SPECIFIC_PERMISSION_KEYS] : [...prev];
      if (base.includes(perm)) {
        return base.filter((p) => p !== perm);
      }
      return [...base, perm];
    });
  };

  const handleSaveUserAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || !editingUser) return;
    setSavingUser(true);
    try {
      await updateUserRoleByAdmin(
        editingUser.uid,
        {
          role: editRole,
          status: editStatus,
          department: editDepartment.trim() || 'ทั่วไป',
          permissions: editPermissions,
        },
        userProfile
      );
      pushToast({
        type: 'success',
        title:
          editingUser.status === 'pending' && editStatus === 'active'
            ? `อนุมัติการเข้าใช้งานให้ ${editingUser.displayName} แล้ว`
            : `บันทึกสิทธิ์ของ ${editingUser.displayName} สำเร็จ`,
      });
      setEditingUser(null);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'บันทึกสิทธิ์ไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSavingUser(false);
    }
  };

  const handleQuickStatus = async (
    u: UserProfile,
    nextStatus: 'active' | 'suspended'
  ) => {
    if (!userProfile) return;
    try {
      await updateUserRoleByAdmin(
        u.uid,
        {
          status: nextStatus,
          ...(u.status === 'pending' && nextStatus === 'active' && !u.permissions
            ? { permissions: DEFAULT_ROLE_PERMISSIONS[u.role] }
            : {}),
        },
        userProfile
      );
      pushToast({
        type: 'success',
        title:
          nextStatus === 'active'
            ? `เปิดใช้งานบัญชี ${u.displayName} แล้ว`
            : `ระงับการใช้งานบัญชี ${u.displayName} แล้ว`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'อัปเดตสถานะไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handlePasscodeUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    try {
      await updateRolePasscode(editingPassRole, newPasscode, userProfile);
      pushToast({
        type: 'success',
        title: `อัปเดตรหัสยืนยันสิทธิ์ ${ROLE_LABELS[editingPassRole]} สำเร็จ`,
      });
      setNewPasscode('');
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'อัปเดตรหัสไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const isAllChecked = editPermissions.includes('all');

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E8E5F1] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 bg-[#F8F7FC] p-1 rounded-xl border border-[#E8E5F1]">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${
              tab === 'users' ? 'bg-white text-[#333547] shadow-xs' : 'text-[#666980]'
            }`}
          >
            <span>ผู้ใช้งานในระบบ</span>
            {isSuperAdmin && pendingUsers.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-[#FBF1DF] text-[#8A5A19] font-mono text-[10px] font-bold">
                {pendingUsers.length} รออนุมัติ
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('permissions')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium ${
              tab === 'permissions' ? 'bg-white text-[#333547] shadow-xs' : 'text-[#666980]'
            }`}
          >
            ตารางสิทธิ์ (RBAC Matrix)
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium ${
              tab === 'audit' ? 'bg-white text-[#333547] shadow-xs' : 'text-[#666980]'
            }`}
          >
            Audit Logs ({auditLogs.length})
          </button>
        </div>
      </div>

      {tab === 'users' && (
        <div className="space-y-6">
          {/* Pending Access Requests Queue (Super Admin Only) */}
          {isSuperAdmin && pendingUsers.length > 0 && (
            <div className="bg-[#FBF1DF]/60 border border-[#E5CE9A] rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#FBF1DF] text-[#8A5A19] flex items-center justify-center">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-[#333547]">
                      คำขอรออนุมัติการเข้าใช้งานระบบ ({pendingUsers.length})
                    </h2>
                    <p className="text-xs text-[#666980]">
                      ผู้ใช้งานที่เพิ่งลงทะเบียนด้วย Google ต้องได้รับการอนุมัติและกำหนดสิทธิ์จาก Super Admin ก่อนจึงจะเข้าใช้งานได้
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pendingUsers.map((u) => (
                  <div
                    key={u.uid}
                    className="bg-white border border-[#E8E5F1] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#333547] truncate">
                        {u.displayName}
                      </div>
                      <div className="font-mono text-xs text-[#666980] truncate">{u.email}</div>
                      <div className="text-[11px] text-[#8A5A19] mt-1">
                        สมัครเมื่อ: {formatDateTime(u.createdAt, settings.dateCalendar)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openPermissionEditor(u, true)}
                        className="px-3 py-2 rounded-xl bg-[#DDEFE8] text-[#1F6B52] text-xs font-semibold hover:bg-[#CBE5DA] inline-flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        อนุมัติและกำหนดสิทธิ์
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickStatus(u, 'suspended')}
                        className="px-2.5 py-2 rounded-xl bg-[#F7E4E9] text-[#943B52] text-xs font-semibold hover:bg-[#EED2DA] inline-flex items-center gap-1"
                        title="ระงับคำขอนี้"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* All Users Table */}
          <div className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <Users className="w-5 h-5 text-[#5B468A]" />
                <div>
                  <h2 className="text-base font-semibold text-[#333547]">บัญชีผู้ใช้งานและสิทธิ์การเข้าถึง</h2>
                  <p className="text-xs text-[#666980]">
                    Super Admin เป็นผู้อนุมัติผู้ใช้งานใหม่และกำหนดสิทธิ์การเข้าใช้งานแต่ละส่วนได้รายบุคคล
                  </p>
                </div>
              </div>
            </div>

            {!isAdmin ? (
              <div className="p-4 rounded-xl bg-[#F8F7FC] text-xs text-[#666980]">
                บัญชีของคุณ ({userProfile?.email}) มีบทบาทเป็น{' '}
                <strong>{userProfile ? ROLE_LABELS[userProfile.role] : ''}</strong> เฉพาะ Super Admin/Admin เท่านั้นที่ดูรายการบัญชีผู้ใช้ทั้งหมดได้
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E8E5F1] text-xs text-[#666980]">
                      <th className="py-2.5 pr-3">ชื่อผู้ใช้</th>
                      <th className="py-2.5 px-3">บทบาท (Role)</th>
                      <th className="py-2.5 px-3">สิทธิ์ที่อนุญาต (Modules)</th>
                      <th className="py-2.5 px-3">สถานะ</th>
                      <th className="py-2.5 pl-3 text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E5F1]">
                    {usersList.map((u) => {
                      const permLabels = summarizePermissions(u);
                      return (
                        <tr key={u.uid} className="hover:bg-[#F8F7FC]">
                          <td className="py-3 pr-3">
                            <div className="font-medium text-[#333547]">{u.displayName}</div>
                            <div className="font-mono text-xs text-[#666980]">{u.email}</div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className="inline-block px-2.5 py-1 rounded-lg bg-[#E9E2F5]/70 text-[#5B468A] text-xs font-semibold">
                              {ROLE_LABELS[u.role] || u.role}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-wrap gap-1 max-w-md">
                              {permLabels.slice(0, 5).map((label) => (
                                <span
                                  key={label}
                                  className="px-2 py-0.5 rounded-md bg-[#F8F7FC] border border-[#E8E5F1] text-[11px] text-[#333547]"
                                >
                                  {label}
                                </span>
                              ))}
                              {permLabels.length > 5 && (
                                <span className="px-2 py-0.5 rounded-md bg-[#DFEAF5] text-[11px] font-medium text-[#2B5B84]">
                                  +{permLabels.length - 5} อื่นๆ
                                </span>
                              )}
                              {permLabels.length === 0 && (
                                <span className="text-xs text-[#943B52]">ยังไม่มีสิทธิ์</span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-xs font-semibold whitespace-nowrap">
                            {u.status === 'active' ? (
                              <span className="inline-block px-2 py-0.5 rounded-lg bg-[#DDEFE8] text-[#1F6B52]">
                                อนุมัติแล้ว (Active)
                              </span>
                            ) : u.status === 'pending' ? (
                              <span className="inline-block px-2 py-0.5 rounded-lg bg-[#FBF1DF] text-[#8A5A19]">
                                รออนุมัติ (Pending)
                              </span>
                            ) : (
                              <span className="inline-block px-2 py-0.5 rounded-lg bg-[#F7E4E9] text-[#943B52]">
                                ระงับใช้งาน (Suspended)
                              </span>
                            )}
                          </td>
                          <td className="py-3 pl-3 text-right whitespace-nowrap">
                            {isSuperAdmin ? (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openPermissionEditor(u, u.status === 'pending')}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#DFEAF5] text-[#2B5B84] text-xs font-semibold hover:bg-[#CEE0F1] inline-flex items-center gap-1"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5" />
                                  {u.status === 'pending' ? 'อนุมัติ / ตั้งค่า' : 'กำหนดสิทธิ์'}
                                </button>
                                {u.uid !== userProfile?.uid && u.status !== 'pending' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleQuickStatus(
                                        u,
                                        u.status === 'active' ? 'suspended' : 'active'
                                      )
                                    }
                                    className="text-xs font-medium text-[#5B468A] hover:underline"
                                  >
                                    {u.status === 'active' ? 'ระงับสิทธิ์' : 'เปิดใช้งาน'}
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-[#666980]">เฉพาะ Super Admin</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {isSuperAdmin && (
            <form
              onSubmit={handlePasscodeUpdate}
              className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-5 h-5 text-[#5B468A]" />
                <div>
                  <h3 className="text-base font-semibold text-[#333547]">จัดการรหัสยืนยันสิทธิ์ (Role Passcodes)</h3>
                  <p className="text-xs text-[#666980]">
                    สำหรับผู้ใช้ที่ได้รับอนุมัติเข้าใช้งานแล้วเท่านั้น รหัสที่ตั้งไว้จะถูกตรวจสอบใน Firestore Security Rules โดยตรง
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={editingPassRole}
                  onChange={(e) => setEditingPassRole(e.target.value as UserRole)}
                  className="h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
                >
                  {ALL_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={newPasscode}
                  onChange={(e) => setNewPasscode(e.target.value)}
                  placeholder="กรอกรหัสผ่านใหม่สำหรับบทบาทนี้"
                  className="h-10 px-3 rounded-xl border border-[#E8E5F1] font-mono text-sm"
                />
                <button
                  type="submit"
                  className="h-10 px-4 rounded-xl bg-[#333547] text-white text-xs font-semibold hover:bg-[#464961]"
                >
                  บันทึกรหัสสิทธิ์ใหม่
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {tab === 'permissions' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <Shield className="w-5 h-5 text-[#5B468A]" />
              <div>
                <h2 className="text-base font-semibold text-[#333547]">
                  โครงสร้างสิทธิ์ 6 ระดับ (Firestore Rules Enforced)
                </h2>
                <p className="text-xs text-[#666980]">
                  ผู้ใช้งานใหม่ต้องรอ Super Admin อนุมัติเข้าใช้งาน และ Super Admin สามารถเปิด/ปิดสิทธิ์การเข้าถึงแต่ละส่วนให้ผู้ใช้แต่ละคนได้อิสระ
                </p>
              </div>
            </div>
            <div className="divide-y divide-[#E8E5F1]">
              {ALL_ROLES.map((r) => (
                <div
                  key={r}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-sm text-[#333547]">{ROLE_LABELS[r]}</div>
                    <div className="text-xs text-[#666980]">{ROLE_DESCRIPTIONS[r]}</div>
                  </div>
                  <div className="text-[11px] font-mono text-[#5B468A] bg-[#F8F7FC] px-2.5 py-1 rounded-lg border border-[#E8E5F1] shrink-0">
                    {r === 'super_admin'
                      ? 'สิทธิ์ทั้งหมด + อนุมัติผู้ใช้'
                      : `${DEFAULT_ROLE_PERMISSIONS[r].length} สิทธิ์เริ่มต้น`}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6">
            <h3 className="text-sm font-semibold text-[#333547] mb-3">
              ตารางเปรียบเทียบสิทธิ์เริ่มต้นของแต่ละบทบาท
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E8E5F1] text-[#666980]">
                    <th className="py-2 pr-3">ความสามารถ / เมนู</th>
                    {ALL_ROLES.map((r) => (
                      <th key={r} className="py-2 px-2 text-center whitespace-nowrap">
                        {ROLE_LABELS[r]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E5F1]">
                  {[
                    { label: 'อนุมัติการเข้าใช้งานระบบ & กำหนดสิทธิ์ผู้ใช้', check: (r: UserRole) => r === 'super_admin' },
                    { label: 'กดขอเบิกอะไหล่ (เบิก)', check: (r: UserRole) => DEFAULT_ROLE_PERMISSIONS[r].includes('all') || DEFAULT_ROLE_PERMISSIONS[r].includes('issues.create') },
                    { label: 'เพิ่มสินค้า / อะไหล่ใหม่', check: (r: UserRole) => DEFAULT_ROLE_PERMISSIONS[r].includes('all') || DEFAULT_ROLE_PERMISSIONS[r].includes('parts.create') },
                    { label: 'แก้ไขข้อมูลสินค้า / อะไหล่', check: (r: UserRole) => DEFAULT_ROLE_PERMISSIONS[r].includes('all') || DEFAULT_ROLE_PERMISSIONS[r].includes('parts.edit') },
                    { label: 'รับเข้า / โอนย้าย / ปรับปรุงสต๊อก', check: (r: UserRole) => DEFAULT_ROLE_PERMISSIONS[r].includes('all') || DEFAULT_ROLE_PERMISSIONS[r].includes('receipts.create') },
                    { label: 'อนุมัติใบเบิกและปรับปรุงสต๊อก', check: (r: UserRole) => DEFAULT_ROLE_PERMISSIONS[r].includes('all') || DEFAULT_ROLE_PERMISSIONS[r].includes('issues.approve') },
                    { label: 'ดูและส่งออกรายงาน', check: (r: UserRole) => DEFAULT_ROLE_PERMISSIONS[r].includes('all') || DEFAULT_ROLE_PERMISSIONS[r].includes('reports.view') },
                    { label: 'ปิดยอดรายเดือน & ตั้งค่าระบบ', check: (r: UserRole) => DEFAULT_ROLE_PERMISSIONS[r].includes('all') || DEFAULT_ROLE_PERMISSIONS[r].includes('monthly_closing.manage') },
                  ].map((row) => (
                    <tr key={row.label} className="hover:bg-[#F8F7FC]">
                      <td className="py-2.5 pr-3 text-[#333547] font-medium">{row.label}</td>
                      {ALL_ROLES.map((r) => (
                        <td key={r} className="py-2.5 px-2 text-center">
                          {row.check(r) ? (
                            <CheckCircle2 className="w-4 h-4 text-[#1F6B52] mx-auto" />
                          ) : (
                            <span className="text-[#CBD0DC]">—</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6">
          <h2 className="text-base font-semibold text-[#333547] mb-4">บันทึกการตรวจสอบ (Audit Logs)</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E8E5F1] text-xs text-[#666980]">
                  <th className="py-2.5 pr-3">วันเวลา</th>
                  <th className="py-2.5 px-3">ผู้ทำรายการ</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 pl-3">รายละเอียด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E5F1]">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-xs text-[#666980]">
                      ยังไม่มีบันทึก Audit Log (หรือสิทธิ์ปัจจุบันไม่สามารถอ่าน Log)
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#F8F7FC]">
                      <td className="py-2 pr-3 font-mono text-xs text-[#666980] whitespace-nowrap">
                        {formatDateTime(log.createdAt, settings.dateCalendar)}
                      </td>
                      <td className="py-2 px-3 text-xs">
                        <span className="font-medium text-[#333547]">{log.actorName}</span>{' '}
                        <span className="text-[#666980]">({log.actorRole})</span>
                      </td>
                      <td className="py-2 px-3 font-mono text-xs text-[#5B468A]">{log.action}</td>
                      <td className="py-2 pl-3 text-xs text-[#333547]">{log.summary}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Super Admin Granular Permission & Approval Modal */}
      {editingUser && isSuperAdmin && (
        <div className="fixed inset-0 z-50 bg-[#333547]/45 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveUserAccess}
            className="bg-white border border-[#E8E5F1] rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#E8E5F1] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#333547]">
                  อนุมัติและกำหนดสิทธิ์การใช้งาน: {editingUser.displayName}
                </h3>
                <p className="text-xs font-mono text-[#666980]">{editingUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-2 rounded-lg text-[#666980] hover:bg-[#F8F7FC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {/* Role, Status, Department */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#333547] mb-1">
                    สถานะการเข้าใช้งาน *
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as 'pending' | 'active' | 'suspended')
                    }
                    className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-sm font-medium"
                  >
                    <option value="active">อนุมัติเข้าใช้งาน (Active)</option>
                    <option value="pending">รออนุมัติ (Pending)</option>
                    <option value="suspended">ระงับการใช้งาน (Suspended)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#333547] mb-1">
                    ตำแหน่ง / บทบาทหลัก *
                  </label>
                  <select
                    value={editRole}
                    onChange={(e) => handleSelectRoleInModal(e.target.value as UserRole)}
                    disabled={editingUser.uid === userProfile?.uid}
                    className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-sm font-medium"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#333547] mb-1">แผนก</label>
                  <input
                    type="text"
                    value={editDepartment}
                    onChange={(e) => setEditDepartment(e.target.value)}
                    placeholder="เช่น ซ่อมบำรุง / คลังอะไหล่"
                    className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
                  />
                </div>
              </div>

              {/* Quick Presets & Full Access Master Toggle */}
              <div className="p-4 rounded-2xl bg-[#F8F7FC] border border-[#E8E5F1] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#333547]">
                      กำหนดสิทธิ์ว่าเข้าส่วนไหนได้บ้าง
                    </div>
                    <div className="text-[11px] text-[#666980]">
                      เลือกสิทธิ์เฉพาะส่วน เช่น เบิก เพิ่มสินค้า แก้ไข รายงาน หรือเลือกจัดการได้ทั้งหมด
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditPermissions(['issues.view', 'issues.create'])}
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#E8E5F1] text-[11px] font-medium text-[#333547] hover:bg-[#E9E2F5]/40"
                    >
                      เฉพาะกดเบิก (Staff)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditPermissions([
                          'issues.view',
                          'issues.create',
                          'parts.view',
                          'parts.create',
                          'parts.edit',
                          'reports.view',
                        ])
                      }
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#E8E5F1] text-[11px] font-medium text-[#333547] hover:bg-[#E9E2F5]/40"
                    >
                      เบิก + เพิ่ม/แก้ไขสินค้า + รายงาน
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditPermissions([...(DEFAULT_ROLE_PERMISSIONS[editRole] || [])])
                      }
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#E8E5F1] text-[11px] font-medium text-[#5B468A] hover:bg-[#E9E2F5]/40"
                    >
                      ค่าเริ่มต้นของ {ROLE_LABELS[editRole]}
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-3 p-3 rounded-xl bg-[#E9E2F5]/55 border border-[#D8CEEA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isAllChecked}
                    onChange={() => togglePermission('all')}
                    className="w-4 h-4 accent-[#5B468A]"
                  />
                  <div>
                    <div className="text-xs font-bold text-[#333547]">
                      จัดการได้ทั้งหมด (Full Access)
                    </div>
                    <div className="text-[11px] text-[#666980]">
                      อนุญาตให้เข้าถึงและดำเนินการได้ทุกโมดูลในระบบคลังอะไหล่ (เบิก รับเข้า เพิ่ม/แก้ไข/ลบสินค้า รายงาน ปิดยอด ตั้งค่า)
                    </div>
                  </div>
                </label>
              </div>

              {/* Categorized Granular Checkboxes */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {PERMISSION_GROUPS.map((group) => (
                  <div
                    key={group.id}
                    className="border border-[#E8E5F1] rounded-2xl p-4 space-y-2.5 bg-white"
                  >
                    <div className="text-xs font-semibold text-[#5B468A] border-b border-[#E8E5F1] pb-2">
                      {group.title}
                    </div>
                    <div className="space-y-2">
                      {group.items.map((item) => {
                        const checked = isAllChecked || editPermissions.includes(item.key);
                        return (
                          <label
                            key={item.key}
                            className="flex items-start gap-2.5 cursor-pointer select-none"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePermission(item.key)}
                              className="mt-0.5 w-4 h-4 accent-[#5B468A]"
                            />
                            <div className="leading-snug">
                              <div className="text-xs font-medium text-[#333547]">{item.label}</div>
                              <div className="text-[11px] text-[#666980]">{item.description}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#E8E5F1] bg-[#F8F7FC] flex items-center justify-between gap-3">
              <div className="text-xs text-[#666980]">
                {isAllChecked
                  ? 'เลือก: จัดการได้ทั้งหมด'
                  : `เลือกแล้ว ${editPermissions.length} สิทธิ์`}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-xl border border-[#E8E5F1] bg-white text-xs font-medium text-[#666980] hover:bg-[#F8F7FC]"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="px-5 py-2 rounded-xl bg-[#333547] text-white text-xs font-semibold hover:bg-[#464961] disabled:opacity-50"
                >
                  {savingUser ? 'กำลังบันทึก...' : 'บันทึกและอนุมัติสิทธิ์'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
