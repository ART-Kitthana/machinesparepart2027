export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'storekeeper'
  | 'approver'
  | 'staff'
  | 'viewer';

export type PermissionKey =
  | 'all'
  | 'dashboard.view'
  | 'parts.view'
  | 'parts.create'
  | 'parts.edit'
  | 'parts.delete'
  | 'receipts.view'
  | 'receipts.create'
  | 'issues.view'
  | 'issues.create'
  | 'issues.edit'
  | 'issues.approve'
  | 'adjustments.view'
  | 'adjustments.create'
  | 'adjustments.approve'
  | 'transfers.view'
  | 'transfers.create'
  | 'warehouses.view'
  | 'warehouses.manage'
  | 'reports.view'
  | 'monthly_closing.view'
  | 'monthly_closing.manage'
  | 'notifications.view'
  | 'settings.manage';

export type NavRoute =
  | 'dashboard'
  | 'parts'
  | 'receipts'
  | 'issues'
  | 'adjustments'
  | 'transfers'
  | 'warehouses'
  | 'reports'
  | 'monthly_closing'
  | 'notifications'
  | 'users'
  | 'settings';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  department?: string;
  status: 'pending' | 'active' | 'suspended';
  permissions?: PermissionKey[];
  activationCode?: string;
  approvedBy?: string;
  approvedByName?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RoleDefinition {
  id: UserRole;
  name: string;
  description: string;
  permissions: string[];
  updatedAt?: string;
}

export interface PartRecord {
  id: string;
  partCode: string;
  name: string;
  categoryId: string;
  categoryName: string;
  unit: string;
  machineName?: string;
  defaultWarehouse: string;
  defaultLocation: string;
  unitPrice: number;
  minStock: number;
  status: 'active' | 'inactive';
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryRecord {
  id: string;
  code: string;
  name: string;
  description?: string;
}

export interface WarehouseRecord {
  id: string;
  code: string;
  name: string;
  description?: string;
  locations: string[];
  updatedAt?: string;
}

export interface StockBalanceRecord {
  id: string;
  partId: string;
  partCode: string;
  partName: string;
  categoryName?: string;
  warehouseCode: string;
  locationCode: string;
  onHand: number;
  unit?: string;
  unitPrice: number;
  minStock: number;
  updatedAt: string;
}

export type StockTxType =
  | 'OPENING'
  | 'IN'
  | 'OUT'
  | 'ADJUST_IN'
  | 'ADJUST_OUT'
  | 'TRANSFER_IN'
  | 'TRANSFER_OUT';

export interface StockTransactionRecord {
  id: string;
  txType: StockTxType;
  docNo: string;
  partId: string;
  partCode: string;
  partName?: string;
  warehouseCode: string;
  locationCode: string;
  qty: number;
  balanceBefore: number;
  balanceAfter: number;
  unitPrice?: number;
  totalValue?: number;
  periodKey: string;
  txDate: string;
  refCollection?: string;
  refDocId?: string;
  note?: string;
  createdBy: string;
  createdByName?: string;
  createdAt: string;
}

export interface DocumentLineItem {
  partId: string;
  partCode: string;
  partName: string;
  unit: string;
  qty: number;
  unitPrice: number;
  totalPrice: number;
  systemQty?: number;
  countedQty?: number;
  note?: string;
}

export interface StockReceiptRecord {
  id: string;
  docNo: string;
  receiptDate: string;
  periodKey: string;
  warehouseCode: string;
  locationCode: string;
  supplier: string;
  refPo?: string;
  attachmentName?: string;
  attachmentUrl?: string;
  items: DocumentLineItem[];
  totalAmount: number;
  status: 'completed';
  note?: string;
  createdBy: string;
  createdByName?: string;
  createdAt: string;
}

export interface StockIssueRecord {
  id: string;
  docNo: string;
  issueDate: string;
  periodKey: string;
  warehouseCode: string;
  locationCode: string;
  requesterName: string;
  department: string;
  machineName: string;
  reason?: string;
  items: DocumentLineItem[];
  totalAmount: number;
  status: 'pending_approval' | 'approved' | 'rejected' | 'completed';
  approvedBy?: string;
  approvedByName?: string;
  rejectReason?: string;
  createdBy: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockAdjustmentRecord {
  id: string;
  docNo: string;
  adjDate: string;
  periodKey: string;
  warehouseCode: string;
  locationCode: string;
  adjType: 'increase' | 'decrease' | 'recount';
  reason: string;
  items: DocumentLineItem[];
  status: 'pending_approval' | 'approved' | 'rejected' | 'completed';
  approvedBy?: string;
  approvedByName?: string;
  rejectReason?: string;
  createdBy: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockTransferRecord {
  id: string;
  docNo: string;
  transferDate: string;
  periodKey: string;
  fromWarehouse: string;
  fromLocation: string;
  toWarehouse: string;
  toLocation: string;
  items: DocumentLineItem[];
  note?: string;
  status: 'completed';
  createdBy: string;
  createdByName?: string;
  createdAt: string;
}

export interface MonthlyClosingRecord {
  id: string;
  periodKey: string;
  idempotencyKey: string;
  status: 'open' | 'processing' | 'completed' | 'failed';
  totalPartsCount?: number;
  totalOpeningQty?: number;
  totalInQty?: number;
  totalOutQty?: number;
  totalAdjInQty?: number;
  totalAdjOutQty?: number;
  totalClosingQty?: number;
  totalClosingValue?: number;
  retryCount: number;
  lastError?: string;
  closedBy?: string;
  closedByName?: string;
  closedAt?: string;
  updatedAt: string;
}

export interface MonthlySnapshotRecord {
  id: string;
  periodKey: string;
  partId: string;
  partCode: string;
  partName: string;
  categoryName?: string;
  warehouseCode: string;
  locationCode: string;
  unit?: string;
  unitPrice?: number;
  openingQty: number;
  inQty: number;
  outQty: number;
  adjInQty: number;
  adjOutQty: number;
  closingQty: number;
  closingValue: number;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  type: 'low_stock' | 'out_of_stock' | 'pending_approval' | 'monthly_closing';
  title: string;
  message: string;
  targetRoute?: NavRoute;
  refId?: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  action: string;
  module: string;
  targetId: string;
  summary: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  createdAt: string;
}

export interface SystemSettingsRecord {
  id: string;
  companyName: string;
  plantCode: string;
  dateCalendar: 'BE' | 'CE';
  requireIssueApproval: boolean;
  requireAdjApproval: boolean;
  autoCloseDay: number;
  autoCloseTime: string;
  currency: string;
  updatedAt: string;
  updatedBy?: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  storekeeper: 'Storekeeper',
  approver: 'Approver',
  staff: 'Staff',
  viewer: 'Viewer',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  super_admin: 'ผู้ดูแลระบบสูงสุด อนุมัติการเข้าใช้งานระบบ กำหนดสิทธิ์รายบุคคล ตั้งค่าระบบ สำรองข้อมูล และปิด/เปิดรอบบัญชี',
  admin: 'ผู้ดูแลระบบ จัดการข้อมูลหลัก คลังสินค้า รายงาน และการปิดยอดรายเดือน',
  storekeeper: 'เจ้าหน้าที่คลัง บันทึกรับเข้า เบิกออก ตรวจนับปรับยอด และโอนย้ายคลัง',
  approver: 'ผู้อนุมัติ ตรวจสอบและอนุมัติใบเบิกอะไหล่และรายการปรับปรุงสต๊อก',
  staff: 'พนักงาน กดขอเบิกอะไหล่ได้อย่างเดียว (หรือตามสิทธิ์เพิ่มเติมที่ Super Admin กำหนด)',
  viewer: 'ผู้ดูข้อมูล ตรวจสอบยอดคงเหลือ รายงาน และสถานะแจ้งเตือนแบบอ่านอย่างเดียว',
};
