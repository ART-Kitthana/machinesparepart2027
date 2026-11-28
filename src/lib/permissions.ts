import { NavRoute, PermissionKey, UserProfile, UserRole } from '../types/inventory';

export const ALL_ROLES: UserRole[] = [
  'super_admin',
  'admin',
  'storekeeper',
  'approver',
  'staff',
  'viewer',
];

export const SPECIFIC_PERMISSION_KEYS: Exclude<PermissionKey, 'all'>[] = [
  'dashboard.view',
  'parts.view',
  'parts.create',
  'parts.edit',
  'parts.delete',
  'receipts.view',
  'receipts.create',
  'issues.view',
  'issues.create',
  'issues.edit',
  'issues.approve',
  'adjustments.view',
  'adjustments.create',
  'adjustments.approve',
  'transfers.view',
  'transfers.create',
  'warehouses.view',
  'warehouses.manage',
  'reports.view',
  'monthly_closing.view',
  'monthly_closing.manage',
  'notifications.view',
  'settings.manage',
];

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, PermissionKey[]> = {
  super_admin: ['all'],
  admin: [...SPECIFIC_PERMISSION_KEYS],
  storekeeper: [
    'dashboard.view',
    'parts.view',
    'parts.create',
    'parts.edit',
    'receipts.view',
    'receipts.create',
    'issues.view',
    'issues.create',
    'issues.edit',
    'adjustments.view',
    'adjustments.create',
    'transfers.view',
    'transfers.create',
    'warehouses.view',
    'reports.view',
    'monthly_closing.view',
    'notifications.view',
  ],
  approver: [
    'dashboard.view',
    'parts.view',
    'issues.view',
    'issues.edit',
    'issues.approve',
    'adjustments.view',
    'adjustments.approve',
    'warehouses.view',
    'reports.view',
    'monthly_closing.view',
    'notifications.view',
  ],
  staff: ['issues.view', 'issues.create'],
  viewer: [
    'dashboard.view',
    'parts.view',
    'receipts.view',
    'issues.view',
    'adjustments.view',
    'transfers.view',
    'warehouses.view',
    'reports.view',
    'monthly_closing.view',
    'notifications.view',
  ],
};

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  shortLabel: string;
  description: string;
}

export interface PermissionGroup {
  id: string;
  title: string;
  items: PermissionMeta[];
}

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    id: 'issues',
    title: 'การเบิกอะไหล่ (Issues)',
    items: [
      {
        key: 'issues.create',
        label: 'กดเบิกอะไหล่ (เบิก)',
        shortLabel: 'เบิก',
        description: 'สร้างคำขอเบิกอะไหล่และสแกนบาร์โค้ด/QR เพื่อเบิก',
      },
      {
        key: 'issues.view',
        label: 'ดูรายการและประวัติใบเบิก',
        shortLabel: 'ดูใบเบิก',
        description: 'เข้าดูประวัติใบเบิกและดาวน์โหลดเอกสาร PDF',
      },
      {
        key: 'issues.edit',
        label: 'แก้ไขใบเบิกที่รออนุมัติ',
        shortLabel: 'แก้ไขใบเบิก',
        description: 'แก้ไขรายการในใบเบิกของตนเองที่ยังรออนุมัติ',
      },
      {
        key: 'issues.approve',
        label: 'อนุมัติ / ปฏิเสธใบเบิก',
        shortLabel: 'อนุมัติเบิก',
        description: 'อนุมัติตัดสต๊อก ปฏิเสธ และแก้ไขใบเบิกที่อนุมัติแล้ว',
      },
    ],
  },
  {
    id: 'parts',
    title: 'ทะเบียนสินค้าและอะไหล่ (Parts)',
    items: [
      {
        key: 'parts.view',
        label: 'ดูทะเบียนอะไหล่และยอดคงเหลือ',
        shortLabel: 'ดูสินค้า',
        description: 'ค้นหา ดูรายละเอียด และพิมพ์ฉลาก QR Code',
      },
      {
        key: 'parts.create',
        label: 'เพิ่มสินค้า / อะไหล่ใหม่',
        shortLabel: 'เพิ่มสินค้า',
        description: 'เพิ่มรหัสอะไหล่ใหม่และตั้งยอดยกมาเริ่มต้น',
      },
      {
        key: 'parts.edit',
        label: 'แก้ไขข้อมูลสินค้า / อะไหล่',
        shortLabel: 'แก้ไขสินค้า',
        description: 'แก้ไขรายละเอียด ราคา และจุดสั่งซื้อขั้นต่ำ',
      },
      {
        key: 'parts.delete',
        label: 'ลบรายการสินค้า / อะไหล่',
        shortLabel: 'ลบสินค้า',
        description: 'ลบรายการอะไหล่ออกจากทะเบียนหลัก',
      },
    ],
  },
  {
    id: 'stock_ops',
    title: 'รับเข้า ปรับปรุงสต๊อก และโอนย้าย',
    items: [
      {
        key: 'receipts.view',
        label: 'ดูประวัติรับเข้า',
        shortLabel: 'ดูรับเข้า',
        description: 'ดูรายการรับเข้าและเอกสารอ้างอิง',
      },
      {
        key: 'receipts.create',
        label: 'บันทึกรับเข้าสินค้า',
        shortLabel: 'รับเข้า',
        description: 'บันทึกรับอะไหล่เข้าคลังและสแกนรับเข้า',
      },
      {
        key: 'adjustments.view',
        label: 'ดูรายการปรับปรุงสต๊อก',
        shortLabel: 'ดูปรับสต๊อก',
        description: 'ดูประวัติตรวจนับและปรับปรุงยอดคงเหลือ',
      },
      {
        key: 'adjustments.create',
        label: 'บันทึกปรับปรุง / ตรวจนับสต๊อก',
        shortLabel: 'ปรับสต๊อก',
        description: 'สร้างรายการปรับเพิ่ม ปรับลด และตรวจนับ',
      },
      {
        key: 'adjustments.approve',
        label: 'อนุมัติการปรับปรุงสต๊อก',
        shortLabel: 'อนุมัติปรับสต๊อก',
        description: 'อนุมัติหรือปฏิเสธรายการปรับปรุงสต๊อก',
      },
      {
        key: 'transfers.view',
        label: 'ดูประวัติโอนย้ายคลัง',
        shortLabel: 'ดูโอนย้าย',
        description: 'ตรวจสอบเอกสารโอนย้ายระหว่างคลัง/ตำแหน่ง',
      },
      {
        key: 'transfers.create',
        label: 'โอนย้ายคลังสินค้า',
        shortLabel: 'โอนย้ายคลัง',
        description: 'บันทึกรายการโอนย้ายอะไหล่ข้ามคลังหรือจุดจัดเก็บ',
      },
    ],
  },
  {
    id: 'admin_reports',
    title: 'คลังสินค้า รายงาน ปิดยอด และระบบ',
    items: [
      {
        key: 'dashboard.view',
        label: 'ดูภาพรวม (Dashboard)',
        shortLabel: 'Dashboard',
        description: 'ดู KPI สรุปยอดสต๊อกและกราฟความเคลื่อนไหว',
      },
      {
        key: 'reports.view',
        label: 'ดูและส่งออกรายงาน (รายงาน)',
        shortLabel: 'รายงาน',
        description: 'ดูรายงานมูลค่าสต๊อก รับ-เบิก Ledger และ Export Excel/CSV',
      },
      {
        key: 'warehouses.view',
        label: 'ดูข้อมูลคลังสินค้าและหมวดหมู่',
        shortLabel: 'ดูคลัง',
        description: 'ตรวจสอบยอดคงเหลือแยกตามคลังและตำแหน่งจัดเก็บ',
      },
      {
        key: 'warehouses.manage',
        label: 'จัดการคลังสินค้าและหมวดหมู่',
        shortLabel: 'จัดการคลัง',
        description: 'เพิ่มและแก้ไขคลัง ตำแหน่งจัดเก็บ และหมวดหมู่',
      },
      {
        key: 'monthly_closing.view',
        label: 'ดูงวดปิดยอดรายเดือน',
        shortLabel: 'ดูปิดยอด',
        description: 'ดูประวัติการปิดยอดและ Snapshot รายเดือน',
      },
      {
        key: 'monthly_closing.manage',
        label: 'สั่งปิดยอดรายเดือน',
        shortLabel: 'ปิดยอด',
        description: 'ประมวลผลปิดยอดและสร้าง Snapshot ประจำเดือน',
      },
      {
        key: 'notifications.view',
        label: 'ดูการแจ้งเตือนสต๊อก/อนุมัติ',
        shortLabel: 'แจ้งเตือน',
        description: 'ดูรายการแจ้งเตือนสินค้าใกล้หมดและรออนุมัติ',
      },
      {
        key: 'settings.manage',
        label: 'ตั้งค่าระบบและสำรองข้อมูล',
        shortLabel: 'ตั้งค่าระบบ',
        description: 'แก้ไขค่าคอนฟิกระบบ สำรองและกู้คืนข้อมูล',
      },
    ],
  },
];

const PERMISSION_LABEL_MAP = new Map<PermissionKey, string>([
  ['all', 'จัดการได้ทั้งหมด'],
  ...PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => [i.key, i.shortLabel] as const)),
]);

export function getEffectivePermissions(user: UserProfile | null | undefined): PermissionKey[] {
  if (!user || user.status !== 'active') return [];
  if (user.role === 'super_admin') return ['all'];
  if (Array.isArray(user.permissions)) {
    return user.permissions;
  }
  return DEFAULT_ROLE_PERMISSIONS[user.role] || [];
}

export function hasPermission(
  user: UserProfile | null | undefined,
  perm: PermissionKey
): boolean {
  if (!user || user.status !== 'active') return false;
  if (user.role === 'super_admin') return true;
  const perms = getEffectivePermissions(user);
  if (perms.includes('all')) return true;
  return perms.includes(perm);
}

export function canAccessRoute(
  user: UserProfile | null | undefined,
  route: NavRoute
): boolean {
  if (!user || user.status !== 'active') return false;
  if (user.role === 'super_admin' || hasPermission(user, 'all')) return true;

  switch (route) {
    case 'dashboard':
      return hasPermission(user, 'dashboard.view');
    case 'parts':
      return (
        hasPermission(user, 'parts.view') ||
        hasPermission(user, 'parts.create') ||
        hasPermission(user, 'parts.edit') ||
        hasPermission(user, 'parts.delete')
      );
    case 'receipts':
      return hasPermission(user, 'receipts.view') || hasPermission(user, 'receipts.create');
    case 'issues':
      return (
        hasPermission(user, 'issues.view') ||
        hasPermission(user, 'issues.create') ||
        hasPermission(user, 'issues.edit') ||
        hasPermission(user, 'issues.approve')
      );
    case 'adjustments':
      return (
        hasPermission(user, 'adjustments.view') ||
        hasPermission(user, 'adjustments.create') ||
        hasPermission(user, 'adjustments.approve')
      );
    case 'transfers':
      return hasPermission(user, 'transfers.view') || hasPermission(user, 'transfers.create');
    case 'warehouses':
      return hasPermission(user, 'warehouses.view') || hasPermission(user, 'warehouses.manage');
    case 'reports':
      return hasPermission(user, 'reports.view');
    case 'monthly_closing':
      return (
        hasPermission(user, 'monthly_closing.view') ||
        hasPermission(user, 'monthly_closing.manage')
      );
    case 'notifications':
      return hasPermission(user, 'notifications.view');
    case 'users':
      return user.role === 'admin' || user.role === 'approver';
    case 'settings':
      return hasPermission(user, 'settings.manage');
    default:
      return false;
  }
}

export function getDefaultRouteForUser(user: UserProfile | null | undefined): NavRoute {
  const priority: NavRoute[] = [
    'dashboard',
    'issues',
    'parts',
    'receipts',
    'adjustments',
    'transfers',
    'warehouses',
    'reports',
    'monthly_closing',
    'notifications',
    'users',
    'settings',
  ];
  for (const route of priority) {
    if (canAccessRoute(user, route)) return route;
  }
  return 'issues';
}

export function summarizePermissions(user: UserProfile): string[] {
  if (user.role === 'super_admin' || user.permissions?.includes('all')) {
    return ['จัดการได้ทั้งหมด'];
  }
  const perms = Array.isArray(user.permissions)
    ? user.permissions
    : DEFAULT_ROLE_PERMISSIONS[user.role] || [];
  return perms.map((p) => PERMISSION_LABEL_MAP.get(p) || p);
}
