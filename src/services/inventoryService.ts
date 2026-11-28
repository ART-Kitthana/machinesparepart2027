import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import {
  INITIAL_CATALOG_ITEMS,
  INITIAL_CATEGORIES,
  INITIAL_WAREHOUSES,
} from '../data/initialCatalog';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import {
  generateDocNo,
  getCurrentDateISO,
  getPeriodKey,
  getPreviousPeriodKey,
  sanitizeId,
} from '../lib/formatters';
import { DEFAULT_ROLE_PERMISSIONS, hasPermission } from '../lib/permissions';
import {
  AuditLogRecord,
  CategoryRecord,
  DocumentLineItem,
  MonthlyClosingRecord,
  MonthlySnapshotRecord,
  PartRecord,
  PermissionKey,
  StockAdjustmentRecord,
  StockBalanceRecord,
  StockIssueRecord,
  StockReceiptRecord,
  StockTransactionRecord,
  StockTransferRecord,
  SystemSettingsRecord,
  UserProfile,
  UserRole,
  WarehouseRecord,
} from '../types/inventory';

const BOOTSTRAP_SUPER_ADMIN_EMAIL = 'artkitthana@gmail.com';

const DEFAULT_ROLE_DEFINITIONS = [
  {
    id: 'super_admin',
    name: 'Super Admin',
    description: 'ผู้ดูแลระบบสูงสุด อนุมัติการเข้าใช้งาน กำหนดสิทธิ์ ตั้งค่าระบบ สำรองข้อมูล และปิด/เปิดรอบบัญชี',
    permissions: ['all'],
  },
  {
    id: 'admin',
    name: 'Admin',
    description: 'ผู้ดูแลระบบ จัดการอะไหล่ คลังสินค้า รายงาน และสั่งปิดยอดรายเดือน',
    permissions: DEFAULT_ROLE_PERMISSIONS.admin,
  },
  {
    id: 'storekeeper',
    name: 'Storekeeper',
    description: 'เจ้าหน้าที่คลัง บันทึกทะเบียนอะไหล่ รับเข้า เบิกออก ปรับปรุง และโอนย้าย',
    permissions: DEFAULT_ROLE_PERMISSIONS.storekeeper,
  },
  {
    id: 'approver',
    name: 'Approver',
    description: 'ผู้อนุมัติ ตรวจสอบและอนุมัติรายการเบิกออกและปรับปรุงสต๊อก',
    permissions: DEFAULT_ROLE_PERMISSIONS.approver,
  },
  {
    id: 'staff',
    name: 'Staff',
    description: 'พนักงาน กดขอเบิกอะไหล่ได้อย่างเดียว (หรือตามสิทธิ์เพิ่มเติมที่ Super Admin กำหนด)',
    permissions: DEFAULT_ROLE_PERMISSIONS.staff,
  },
  {
    id: 'viewer',
    name: 'Viewer',
    description: 'ผู้ดูข้อมูล ตรวจสอบสต๊อกและรายงานแบบอ่านอย่างเดียว',
    permissions: DEFAULT_ROLE_PERMISSIONS.viewer,
  },
];

const INITIAL_PASSCODES: Record<UserRole, string> = {
  super_admin: '43210344',
  admin: 'a123456',
  storekeeper: 's123456',
  approver: 'p123456',
  staff: 't123456',
  viewer: 'v123456',
};

function isPermissionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('Missing or insufficient permissions') || msg.includes('PERMISSION_DENIED');
}

export async function logAudit(params: {
  action: string;
  module: string;
  targetId: string;
  summary: string;
  actor: UserProfile;
}): Promise<void> {
  const logId = sanitizeId(`LOG_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const payload: Omit<AuditLogRecord, 'id'> = {
    action: params.action.slice(0, 80),
    module: params.module.slice(0, 80),
    targetId: sanitizeId(params.targetId),
    summary: params.summary.slice(0, 500),
    actorUid: params.actor.uid,
    actorName: params.actor.displayName.slice(0, 120),
    actorRole: params.actor.role,
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'audit_logs', logId), payload);
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.CREATE, `audit_logs/${logId}`);
    }
  }
}

export async function ensureUserProfile(firebaseUser: User): Promise<UserProfile> {
  const uid = sanitizeId(firebaseUser.uid);
  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data() as Omit<UserProfile, 'uid'>;
      return { ...data, uid };
    }

    const now = new Date().toISOString();
    const isBootstrapAdmin =
      (firebaseUser.email || '').toLowerCase() === BOOTSTRAP_SUPER_ADMIN_EMAIL.toLowerCase();

    const newProfile: UserProfile = {
      uid,
      email: firebaseUser.email || `${uid}@plant.local`,
      displayName: (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'ผู้ใช้งานระบบ').slice(0, 120),
      role: isBootstrapAdmin ? 'super_admin' : 'staff',
      department: isBootstrapAdmin ? 'บริหารคลังและวิศวกรรม' : 'ทั่วไป',
      status: isBootstrapAdmin ? 'active' : 'pending',
      permissions: isBootstrapAdmin ? ['all'] : [...DEFAULT_ROLE_PERMISSIONS.staff],
      createdAt: now,
      updatedAt: now,
    };

    await setDoc(userRef, newProfile);

    if (isBootstrapAdmin) {
      await ensureBaseMetadata(newProfile);
    }

    return newProfile;
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
    throw err;
  }
}

export async function ensureBaseMetadata(actor: UserProfile): Promise<void> {
  const now = new Date().toISOString();
  const batch = writeBatch(db);

  if (actor.role === 'super_admin') {
    for (const r of DEFAULT_ROLE_DEFINITIONS) {
      batch.set(
        doc(db, 'roles', r.id),
        { ...r, updatedAt: now },
        { merge: true }
      );
    }

    for (const [role, code] of Object.entries(INITIAL_PASSCODES)) {
      batch.set(
        doc(db, 'role_passcodes', role),
        { role, code, updatedAt: now },
        { merge: true }
      );
    }
  }

  const settingsRef = doc(db, 'system_settings', 'global');
  const settingsSnap = await getDoc(settingsRef);
  if (!settingsSnap.exists()) {
    const defaultSettings: Omit<SystemSettingsRecord, 'id'> = {
      companyName: 'โรงงานอุตสาหกรรมมาตรฐาน (Plant 0500)',
      plantCode: '0500',
      dateCalendar: 'BE',
      requireIssueApproval: false,
      requireAdjApproval: false,
      autoCloseDay: 1,
      autoCloseTime: '00:05',
      currency: 'THB',
      updatedAt: now,
      updatedBy: actor.uid,
    };
    batch.set(settingsRef, defaultSettings);
  }

  for (const cat of INITIAL_CATEGORIES) {
    batch.set(
      doc(db, 'categories', cat.id),
      { code: cat.code, name: cat.name, description: cat.description },
      { merge: true }
    );
  }

  for (const wh of INITIAL_WAREHOUSES) {
    batch.set(
      doc(db, 'warehouses', wh.id),
      {
        code: wh.code,
        name: wh.name,
        description: wh.description,
        locations: wh.locations,
        updatedAt: now,
      },
      { merge: true }
    );
  }

  try {
    await batch.commit();
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, 'base_metadata');
    }
    throw err;
  }
}

export async function seedInitial492Catalog(
  actor: UserProfile,
  onProgress?: (pct: number, text: string) => void
): Promise<number> {
  try {
    onProgress?.(5, 'กำลังเตรียมหมวดหมู่ คลังสินค้า และรหัสสิทธิ์...');
    await ensureBaseMetadata(actor);

    const existingPartsSnap = await getDocs(collection(db, 'parts'));
    const existingCodes = new Set(existingPartsSnap.docs.map((d) => d.id));

    const now = new Date().toISOString();
    const today = getCurrentDateISO();
    const periodKey = getPeriodKey(today);

    const itemsToSeed = INITIAL_CATALOG_ITEMS.filter(
      (item) => !existingCodes.has(sanitizeId(item.partCode))
    );

    if (itemsToSeed.length === 0) {
      onProgress?.(100, 'รายการอะไหล่ทั้งหมด 492 รายการมีอยู่ในฐานข้อมูลแล้ว');
      return 0;
    }

    // Batch write in chunks of 100 parts (each part = 1 part doc + 1 stock_balance doc + 1 opening tx doc = 300 ops < 500 limit)
    const CHUNK_SIZE = 100;
    let processed = 0;

    for (let i = 0; i < itemsToSeed.length; i += CHUNK_SIZE) {
      const chunk = itemsToSeed.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);

      for (const item of chunk) {
        const partId = sanitizeId(item.partCode);
        const wh = sanitizeId(item.warehouseCode);
        const loc = sanitizeId(item.locationCode);
        const balanceId = `${partId}__${wh}__${loc}`;
        const txId = sanitizeId(`OPN_${periodKey}_${partId}_${wh}_${loc}`);

        const partData: Omit<PartRecord, 'id'> = {
          partCode: item.partCode,
          name: item.name,
          categoryId: item.categoryId,
          categoryName: item.categoryName,
          unit: item.unit,
          machineName: item.machineName,
          defaultWarehouse: item.warehouseCode,
          defaultLocation: item.locationCode,
          unitPrice: item.unitPrice,
          minStock: item.minStock,
          status: 'active',
          createdBy: actor.uid,
          createdAt: now,
          updatedAt: now,
        };
        batch.set(doc(db, 'parts', partId), partData);

        const balData: Omit<StockBalanceRecord, 'id'> = {
          partId,
          partCode: item.partCode,
          partName: item.name,
          categoryName: item.categoryName,
          warehouseCode: item.warehouseCode,
          locationCode: item.locationCode,
          onHand: item.onHand,
          unit: item.unit,
          unitPrice: item.unitPrice,
          minStock: item.minStock,
          updatedAt: now,
        };
        batch.set(doc(db, 'stock_balances', balanceId), balData);

        const txData: Omit<StockTransactionRecord, 'id'> = {
          txType: 'OPENING',
          docNo: `OPN-${periodKey.replace('-', '')}`,
          partId,
          partCode: item.partCode,
          partName: item.name,
          warehouseCode: item.warehouseCode,
          locationCode: item.locationCode,
          qty: item.onHand,
          balanceBefore: 0,
          balanceAfter: item.onHand,
          unitPrice: item.unitPrice,
          totalValue: Number((item.onHand * item.unitPrice).toFixed(2)),
          periodKey,
          txDate: today,
          refCollection: 'parts',
          refDocId: partId,
          note: 'ยอดยกมาตั้งต้นจากการนำเข้าทะเบียนอะไหล่หลัก',
          createdBy: actor.uid,
          createdByName: actor.displayName,
          createdAt: now,
        };
        batch.set(doc(db, 'stock_transactions', txId), txData);
      }

      await batch.commit();
      processed += chunk.length;
      const pct = Math.min(95, Math.round((processed / itemsToSeed.length) * 90) + 5);
      onProgress?.(pct, `กำลังนำเข้าอะไหล่ ${processed} / ${itemsToSeed.length} รายการ...`);
    }

    // Generate initial notifications for low stock / out of stock items
    const lowStockItems = itemsToSeed.filter((x) => x.onHand <= x.minStock).slice(0, 15);
    if (lowStockItems.length > 0) {
      const notifBatch = writeBatch(db);
      for (const low of lowStockItems) {
        const nid = sanitizeId(`LOW_${low.partCode}_${Date.now()}`);
        notifBatch.set(doc(db, 'notifications', nid), {
          type: low.onHand === 0 ? 'out_of_stock' : 'low_stock',
          title: low.onHand === 0 ? `สินค้าหมด: ${low.partCode}` : `สินค้าใกล้หมด: ${low.partCode}`,
          message: `${low.name} คงเหลือ ${low.onHand} ${low.unit} (ขั้นต่ำ ${low.minStock}) ที่คลัง ${low.warehouseCode}/${low.locationCode}`,
          targetRoute: 'parts',
          refId: sanitizeId(low.partCode),
          isRead: false,
          createdAt: now,
        });
      }
      await notifBatch.commit();
    }

    await logAudit({
      action: 'SEED_CATALOG',
      module: 'parts',
      targetId: 'INITIAL_492',
      summary: `นำเข้าทะเบียนอะไหล่เริ่มต้น ${itemsToSeed.length} รายการเข้าสู่ Firestore`,
      actor,
    });

    onProgress?.(100, `นำเข้าข้อมูลสำเร็จ ${itemsToSeed.length} รายการ`);
    return itemsToSeed.length;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (isPermissionError(err) && !msg.includes('"operationType"')) {
      handleFirestoreError(err, OperationType.WRITE, 'parts');
    }
    throw err;
  }
}

export async function activateRoleWithPasscode(
  uid: string,
  targetRole: UserRole,
  passcode: string
): Promise<void> {
  const cleanUid = sanitizeId(uid);
  const userRef = doc(db, 'users', cleanUid);
  const now = new Date().toISOString();
  try {
    await updateDoc(userRef, {
      role: targetRole,
      activationCode: passcode.trim(),
      updatedAt: now,
    });
  } catch (err) {
    if (isPermissionError(err)) {
      throw new Error('รหัสยืนยันสิทธิ์ไม่ถูกต้อง หรือยังไม่ได้เปิดใช้งานรหัสสิทธิ์นี้ในระบบ');
    }
    throw err;
  }
}

export async function updateUserRoleByAdmin(
  targetUid: string,
  updates: {
    role?: UserRole;
    department?: string;
    status?: 'pending' | 'active' | 'suspended';
    displayName?: string;
    permissions?: PermissionKey[];
  },
  actor: UserProfile
): Promise<void> {
  if (actor.role !== 'super_admin') {
    throw new Error('เฉพาะ Super Admin เท่านั้นที่สามารถอนุมัติผู้ใช้งานและกำหนดสิทธิ์ได้');
  }
  const cleanUid = sanitizeId(targetUid);
  const now = new Date().toISOString();
  const payload: Record<string, unknown> = {
    ...updates,
    updatedAt: now,
  };
  if (updates.status === 'active') {
    payload.approvedBy = actor.uid;
    payload.approvedByName = actor.displayName;
    payload.approvedAt = now;
  }
  try {
    await updateDoc(doc(db, 'users', cleanUid), payload);
    await logAudit({
      action: updates.status === 'active' ? 'APPROVE_USER_ACCESS' : 'UPDATE_USER_ROLE',
      module: 'users',
      targetId: cleanUid,
      summary: `อัปเดตสิทธิ์ผู้ใช้ ${cleanUid}: บทบาท ${updates.role || '-'}, สถานะ ${updates.status || '-'}, สิทธิ์ ${
        updates.permissions ? updates.permissions.join(', ') : 'คงเดิม'
      }`,
      actor,
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${cleanUid}`);
    }
    throw err;
  }
}

export async function savePart(
  input: {
    partCode: string;
    name: string;
    categoryId: string;
    categoryName: string;
    unit: string;
    machineName: string;
    defaultWarehouse: string;
    defaultLocation: string;
    unitPrice: number;
    minStock: number;
    status: 'active' | 'inactive';
    initialOnHand?: number;
  },
  isEdit: boolean,
  actor: UserProfile
): Promise<void> {
  const partId = sanitizeId(input.partCode);
  if (!partId) throw new Error('กรุณาระบุรหัสสินค้าเป็นตัวอักษรหรือตัวเลขภาษาอังกฤษ');

  const now = new Date().toISOString();
  const partRef = doc(db, 'parts', partId);

  try {
    if (isEdit) {
      await updateDoc(partRef, {
        name: input.name.trim(),
        categoryId: input.categoryId,
        categoryName: input.categoryName,
        unit: input.unit.trim(),
        machineName: input.machineName.trim(),
        defaultWarehouse: input.defaultWarehouse,
        defaultLocation: input.defaultLocation,
        unitPrice: Number(input.unitPrice) || 0,
        minStock: Number(input.minStock) || 0,
        status: input.status,
        updatedAt: now,
      });

      // Sync price/minStock to existing balance docs for this part
      const balQuery = query(collection(db, 'stock_balances'), where('partId', '==', partId));
      const balSnap = await getDocs(balQuery);
      if (!balSnap.empty) {
        const batch = writeBatch(db);
        balSnap.docs.forEach((d) => {
          batch.update(d.ref, {
            partName: input.name.trim(),
            categoryName: input.categoryName,
            unit: input.unit.trim(),
            unitPrice: Number(input.unitPrice) || 0,
            minStock: Number(input.minStock) || 0,
            updatedAt: now,
          });
        });
        await batch.commit();
      }

      await logAudit({
        action: 'UPDATE_PART',
        module: 'parts',
        targetId: partId,
        summary: `แก้ไขข้อมูลอะไหล่ ${input.partCode} (${input.name})`,
        actor,
      });
    } else {
      const existingSnap = await getDoc(partRef);
      if (existingSnap.exists()) {
        throw new Error(`รหัสสินค้า ${input.partCode} มีอยู่ในระบบแล้ว`);
      }

      const partPayload: Omit<PartRecord, 'id'> = {
        partCode: input.partCode.trim(),
        name: input.name.trim(),
        categoryId: input.categoryId,
        categoryName: input.categoryName,
        unit: input.unit.trim(),
        machineName: input.machineName.trim(),
        defaultWarehouse: input.defaultWarehouse,
        defaultLocation: input.defaultLocation,
        unitPrice: Number(input.unitPrice) || 0,
        minStock: Number(input.minStock) || 0,
        status: input.status,
        createdBy: actor.uid,
        createdAt: now,
        updatedAt: now,
      };

      const wh = sanitizeId(input.defaultWarehouse);
      const loc = sanitizeId(input.defaultLocation);
      const balanceId = `${partId}__${wh}__${loc}`;
      const openingQty = Number(input.initialOnHand) || 0;

      const batch = writeBatch(db);
      batch.set(partRef, partPayload);
      batch.set(doc(db, 'stock_balances', balanceId), {
        partId,
        partCode: partPayload.partCode,
        partName: partPayload.name,
        categoryName: partPayload.categoryName,
        warehouseCode: input.defaultWarehouse,
        locationCode: input.defaultLocation,
        onHand: openingQty,
        unit: partPayload.unit,
        unitPrice: partPayload.unitPrice,
        minStock: partPayload.minStock,
        updatedAt: now,
      });

      if (openingQty > 0) {
        const today = getCurrentDateISO();
        const periodKey = getPeriodKey(today);
        const txId = sanitizeId(`OPN_${Date.now()}_${partId}`);
        batch.set(doc(db, 'stock_transactions', txId), {
          txType: 'OPENING',
          docNo: generateDocNo('OPN'),
          partId,
          partCode: partPayload.partCode,
          partName: partPayload.name,
          warehouseCode: input.defaultWarehouse,
          locationCode: input.defaultLocation,
          qty: openingQty,
          balanceBefore: 0,
          balanceAfter: openingQty,
          unitPrice: partPayload.unitPrice,
          totalValue: Number((openingQty * partPayload.unitPrice).toFixed(2)),
          periodKey,
          txDate: today,
          refCollection: 'parts',
          refDocId: partId,
          note: 'ยอดตั้งต้นเมื่อเพิ่มอะไหล่ใหม่',
          createdBy: actor.uid,
          createdByName: actor.displayName,
          createdAt: now,
        });
      }

      await batch.commit();
      await logAudit({
        action: 'CREATE_PART',
        module: 'parts',
        targetId: partId,
        summary: `เพิ่มอะไหล่ใหม่ ${partPayload.partCode} (${partPayload.name}) ยอดตั้งต้น ${openingQty}`,
        actor,
      });
    }
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `parts/${partId}`);
    }
    throw err;
  }
}

export async function removePart(partId: string, actor: UserProfile): Promise<void> {
  const cleanId = sanitizeId(partId);
  try {
    await deleteDoc(doc(db, 'parts', cleanId));
    await logAudit({
      action: 'DELETE_PART',
      module: 'parts',
      targetId: cleanId,
      summary: `ลบรายการอะไหล่ ${cleanId}`,
      actor,
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.DELETE, `parts/${cleanId}`);
    }
    throw err;
  }
}

export async function uploadAttachmentFile(file: File, folder: string): Promise<{ name: string; url: string }> {
  const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._\-]/g, '_')}`;
  const storageRef = ref(storage, `${folder}/${safeName}`);
  await uploadBytes(storageRef, file);
  const url = await getDownloadURL(storageRef);
  return { name: file.name, url };
}

export async function executeStockReceipt(
  input: {
    docNo?: string;
    receiptDate: string;
    warehouseCode: string;
    locationCode: string;
    supplier: string;
    refPo?: string;
    attachmentName?: string;
    attachmentUrl?: string;
    note?: string;
    items: DocumentLineItem[];
  },
  actor: UserProfile
): Promise<string> {
  const docNo = input.docNo?.trim() || generateDocNo('REC');
  const receiptId = sanitizeId(`${docNo}_${Date.now()}`);
  const periodKey = getPeriodKey(input.receiptDate);
  const now = new Date().toISOString();

  try {
    await runTransaction(db, async (tx) => {
      // 1. ALL READS FIRST
      const closingRef = doc(db, 'monthly_closings', periodKey);
      const closingSnap = await tx.get(closingRef);
      if (closingSnap.exists() && closingSnap.data().status === 'completed') {
        throw new Error(`เดือน ${periodKey} ปิดยอดบัญชีแล้ว ไม่สามารถบันทึกรับเข้าได้`);
      }

      const balanceSnaps = await Promise.all(
        input.items.map((item) => {
          const balId = `${sanitizeId(item.partId)}__${sanitizeId(input.warehouseCode)}__${sanitizeId(input.locationCode)}`;
          return tx.get(doc(db, 'stock_balances', balId));
        })
      );

      const partSnaps = await Promise.all(
        input.items.map((item) => tx.get(doc(db, 'parts', sanitizeId(item.partId))))
      );

      // 2. ALL WRITES AFTER READS
      const totalAmount = input.items.reduce((sum, it) => sum + it.qty * it.unitPrice, 0);

      const receiptData: Omit<StockReceiptRecord, 'id'> = {
        docNo,
        receiptDate: input.receiptDate,
        periodKey,
        warehouseCode: input.warehouseCode,
        locationCode: input.locationCode,
        supplier: input.supplier.trim(),
        refPo: input.refPo?.trim() || '',
        attachmentName: input.attachmentName || '',
        attachmentUrl: input.attachmentUrl || '',
        items: input.items,
        totalAmount: Number(totalAmount.toFixed(2)),
        status: 'completed',
        note: input.note?.trim() || '',
        createdBy: actor.uid,
        createdByName: actor.displayName,
        createdAt: now,
      };
      tx.set(doc(db, 'stock_receipts', receiptId), receiptData);

      input.items.forEach((item, idx) => {
        const partId = sanitizeId(item.partId);
        const balId = `${partId}__${sanitizeId(input.warehouseCode)}__${sanitizeId(input.locationCode)}`;
        const balSnap = balanceSnaps[idx];
        const partSnap = partSnaps[idx];
        const partInfo = partSnap.exists() ? (partSnap.data() as PartRecord) : null;

        const beforeQty = balSnap.exists() ? Number(balSnap.data().onHand) : 0;
        const afterQty = Number((beforeQty + item.qty).toFixed(4));

        tx.set(doc(db, 'stock_balances', balId), {
          partId,
          partCode: item.partCode,
          partName: item.partName,
          categoryName: partInfo?.categoryName || balSnap.data()?.categoryName || '',
          warehouseCode: input.warehouseCode,
          locationCode: input.locationCode,
          onHand: afterQty,
          unit: item.unit,
          unitPrice: item.unitPrice || partInfo?.unitPrice || 0,
          minStock: partInfo?.minStock ?? balSnap.data()?.minStock ?? 0,
          updatedAt: now,
        });

        const txId = sanitizeId(`TX_IN_${Date.now()}_${idx}_${partId}`);
        tx.set(doc(db, 'stock_transactions', txId), {
          txType: 'IN',
          docNo,
          partId,
          partCode: item.partCode,
          partName: item.partName,
          warehouseCode: input.warehouseCode,
          locationCode: input.locationCode,
          qty: item.qty,
          balanceBefore: beforeQty,
          balanceAfter: afterQty,
          unitPrice: item.unitPrice,
          totalValue: Number((item.qty * item.unitPrice).toFixed(2)),
          periodKey,
          txDate: input.receiptDate,
          refCollection: 'stock_receipts',
          refDocId: receiptId,
          note: `รับเข้าจาก ${input.supplier}`,
          createdBy: actor.uid,
          createdByName: actor.displayName,
          createdAt: now,
        });
      });
    });

    await logAudit({
      action: 'STOCK_RECEIPT',
      module: 'stock_receipts',
      targetId: receiptId,
      summary: `รับเข้าอะไหล่เอกสาร ${docNo} จำนวน ${input.items.length} รายการ เข้าคลัง ${input.warehouseCode}/${input.locationCode}`,
      actor,
    });

    return docNo;
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `stock_receipts/${receiptId}`);
    }
    throw err;
  }
}

export async function executeStockIssue(
  input: {
    docNo?: string;
    issueDate: string;
    warehouseCode: string;
    locationCode: string;
    requesterName: string;
    department: string;
    machineName: string;
    reason?: string;
    items: DocumentLineItem[];
  },
  actor: UserProfile,
  requireApproval: boolean
): Promise<{ docNo: string; status: StockIssueRecord['status'] }> {
  const docNo = input.docNo?.trim() || generateDocNo('ISS');
  const issueId = sanitizeId(`${docNo}_${Date.now()}`);
  const periodKey = getPeriodKey(input.issueDate);
  const now = new Date().toISOString();
  const isApproverActor = hasPermission(actor, 'issues.approve');
  const effectiveRequireApproval = isApproverActor ? requireApproval : true;
  const targetStatus: StockIssueRecord['status'] = effectiveRequireApproval
    ? 'pending_approval'
    : 'approved';

  try {
    await runTransaction(db, async (tx) => {
      // 1. ALL READS FIRST
      const closingSnap = await tx.get(doc(db, 'monthly_closings', periodKey));
      if (closingSnap.exists() && closingSnap.data().status === 'completed') {
        throw new Error(`เดือน ${periodKey} ปิดยอดบัญชีแล้ว ไม่สามารถเบิกออกได้`);
      }

      const balanceSnaps = await Promise.all(
        input.items.map((item) => {
          const balId = `${sanitizeId(item.partId)}__${sanitizeId(input.warehouseCode)}__${sanitizeId(input.locationCode)}`;
          return tx.get(doc(db, 'stock_balances', balId));
        })
      );

      // Validate sufficient stock for ALL items
      input.items.forEach((item, idx) => {
        const snap = balanceSnaps[idx];
        const onHand = snap.exists() ? Number(snap.data().onHand) : 0;
        if (onHand < item.qty) {
          throw new Error(
            `สต๊อกไม่เพียงพอสำหรับ ${item.partCode} (${item.partName}) คงเหลือ ${onHand} แต่ต้องการเบิก ${item.qty}`
          );
        }
      });

      const totalAmount = input.items.reduce((sum, it) => sum + it.qty * it.unitPrice, 0);

      // 2. ALL WRITES
      const issueData: Omit<StockIssueRecord, 'id'> = {
        docNo,
        issueDate: input.issueDate,
        periodKey,
        warehouseCode: input.warehouseCode,
        locationCode: input.locationCode,
        requesterName: input.requesterName.trim(),
        department: input.department.trim(),
        machineName: input.machineName.trim(),
        reason: input.reason?.trim() || '',
        items: input.items,
        totalAmount: Number(totalAmount.toFixed(2)),
        status: targetStatus,
        ...(targetStatus === 'approved'
          ? { approvedBy: actor.uid, approvedByName: actor.displayName }
          : {}),
        createdBy: actor.uid,
        createdByName: actor.displayName,
        createdAt: now,
        updatedAt: now,
      };
      tx.set(doc(db, 'stock_issues', issueId), issueData);

      if (targetStatus === 'approved') {
        input.items.forEach((item, idx) => {
          const partId = sanitizeId(item.partId);
          const balId = `${partId}__${sanitizeId(input.warehouseCode)}__${sanitizeId(input.locationCode)}`;
          const balData = balanceSnaps[idx].data() as StockBalanceRecord;
          const beforeQty = Number(balData.onHand);
          const afterQty = Number((beforeQty - item.qty).toFixed(4));

          tx.update(doc(db, 'stock_balances', balId), {
            onHand: afterQty,
            updatedAt: now,
          });

          const txId = sanitizeId(`TX_OUT_${Date.now()}_${idx}_${partId}`);
          tx.set(doc(db, 'stock_transactions', txId), {
            txType: 'OUT',
            docNo,
            partId,
            partCode: item.partCode,
            partName: item.partName,
            warehouseCode: input.warehouseCode,
            locationCode: input.locationCode,
            qty: item.qty,
            balanceBefore: beforeQty,
            balanceAfter: afterQty,
            unitPrice: item.unitPrice,
            totalValue: Number((item.qty * item.unitPrice).toFixed(2)),
            periodKey,
            txDate: input.issueDate,
            refCollection: 'stock_issues',
            refDocId: issueId,
            note: `เบิกใช้เครื่องจักร: ${input.machineName} (${input.department})`,
            createdBy: actor.uid,
            createdByName: actor.displayName,
            createdAt: now,
          });

          if (afterQty <= (balData.minStock || 0)) {
            const nid = sanitizeId(`ALR_${partId}_${Date.now()}`);
            tx.set(doc(db, 'notifications', nid), {
              type: afterQty === 0 ? 'out_of_stock' : 'low_stock',
              title: afterQty === 0 ? `สินค้าหมดหลังเบิก: ${item.partCode}` : `สินค้าใกล้หมด: ${item.partCode}`,
              message: `${item.partName} คงเหลือ ${afterQty} ${item.unit} (ขั้นต่ำ ${balData.minStock})`,
              targetRoute: 'parts',
              refId: partId,
              isRead: false,
              createdAt: now,
            });
          }
        });
      } else {
        const nid = sanitizeId(`APR_ISS_${issueId}`);
        tx.set(doc(db, 'notifications', nid), {
          type: 'pending_approval',
          title: `รออนุมัติใบเบิก: ${docNo}`,
          message: `${input.requesterName} (${input.department}) ขอเบิก ${input.items.length} รายการ สำหรับ ${input.machineName}`,
          targetRoute: 'issues',
          refId: issueId,
          isRead: false,
          createdAt: now,
        });
      }
    });

    await logAudit({
      action: targetStatus === 'approved' ? 'STOCK_ISSUE' : 'STOCK_ISSUE_REQUEST',
      module: 'stock_issues',
      targetId: issueId,
      summary: `${targetStatus === 'approved' ? 'เบิกออก (อนุมัติแล้ว)' : 'ส่งคำขอเบิก'}เอกสาร ${docNo} สำหรับ ${input.machineName}`,
      actor,
    });

    return { docNo, status: targetStatus };
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `stock_issues/${issueId}`);
    }
    throw err;
  }
}

export async function approveOrRejectIssue(
  issueId: string,
  decision: 'approved' | 'rejected',
  rejectReason: string,
  actor: UserProfile
): Promise<void> {
  if (!hasPermission(actor, 'issues.approve')) {
    throw new Error('เฉพาะผู้ที่มีสิทธิ์อนุมัติใบเบิกเท่านั้นที่สามารถอนุมัติหรือปฏิเสธใบเบิกได้');
  }
  const cleanId = sanitizeId(issueId);
  const now = new Date().toISOString();

  try {
    await runTransaction(db, async (tx) => {
      const issueRef = doc(db, 'stock_issues', cleanId);
      const issueSnap = await tx.get(issueRef);
      if (!issueSnap.exists()) throw new Error('ไม่พบเอกสารใบเบิกนี้');

      const issue = issueSnap.data() as StockIssueRecord;
      if (issue.status !== 'pending_approval') {
        throw new Error('เอกสารนี้ถูกดำเนินการไปแล้ว');
      }

      const closingSnap = await tx.get(doc(db, 'monthly_closings', issue.periodKey));
      if (closingSnap.exists() && closingSnap.data().status === 'completed') {
        throw new Error(`เดือน ${issue.periodKey} ปิดยอดแล้ว ไม่สามารถอนุมัติได้`);
      }

      if (decision === 'rejected') {
        tx.update(issueRef, {
          status: 'rejected',
          approvedBy: actor.uid,
          approvedByName: actor.displayName,
          rejectReason: rejectReason || 'ไม่อนุมัติ',
          updatedAt: now,
        });
        return;
      }

      const balanceSnaps = await Promise.all(
        issue.items.map((item) => {
          const balId = `${sanitizeId(item.partId)}__${sanitizeId(issue.warehouseCode)}__${sanitizeId(issue.locationCode)}`;
          return tx.get(doc(db, 'stock_balances', balId));
        })
      );

      issue.items.forEach((item, idx) => {
        const snap = balanceSnaps[idx];
        const onHand = snap.exists() ? Number(snap.data().onHand) : 0;
        if (onHand < item.qty) {
          throw new Error(`สต๊อกไม่พอสำหรับ ${item.partCode} (คงเหลือ ${onHand} ต้องการ ${item.qty})`);
        }
      });

      tx.update(issueRef, {
        status: 'approved',
        approvedBy: actor.uid,
        approvedByName: actor.displayName,
        updatedAt: now,
      });

      issue.items.forEach((item, idx) => {
        const partId = sanitizeId(item.partId);
        const balId = `${partId}__${sanitizeId(issue.warehouseCode)}__${sanitizeId(issue.locationCode)}`;
        const balData = balanceSnaps[idx].data() as StockBalanceRecord;
        const beforeQty = Number(balData.onHand);
        const afterQty = Number((beforeQty - item.qty).toFixed(4));

        tx.update(doc(db, 'stock_balances', balId), {
          onHand: afterQty,
          updatedAt: now,
        });

        const txId = sanitizeId(`TX_OUT_${Date.now()}_${idx}_${partId}`);
        tx.set(doc(db, 'stock_transactions', txId), {
          txType: 'OUT',
          docNo: issue.docNo,
          partId,
          partCode: item.partCode,
          partName: item.partName,
          warehouseCode: issue.warehouseCode,
          locationCode: issue.locationCode,
          qty: item.qty,
          balanceBefore: beforeQty,
          balanceAfter: afterQty,
          unitPrice: item.unitPrice,
          totalValue: Number((item.qty * item.unitPrice).toFixed(2)),
          periodKey: issue.periodKey,
          txDate: issue.issueDate,
          refCollection: 'stock_issues',
          refDocId: cleanId,
          note: `อนุมัติเบิก: ${issue.machineName} (${issue.department})`,
          createdBy: actor.uid,
          createdByName: actor.displayName,
          createdAt: now,
        });
      });
    });

    await logAudit({
      action: decision === 'approved' ? 'APPROVE_ISSUE' : 'REJECT_ISSUE',
      module: 'stock_issues',
      targetId: cleanId,
      summary: `${decision === 'approved' ? 'อนุมัติ' : 'ปฏิเสธ'}ใบเบิก ${cleanId}`,
      actor,
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `stock_issues/${cleanId}`);
    }
    throw err;
  }
}

export async function updateStockIssue(
  issueId: string,
  updates: {
    issueDate: string;
    warehouseCode: string;
    locationCode: string;
    requesterName: string;
    department: string;
    machineName: string;
    reason?: string;
    items: DocumentLineItem[];
  },
  actor: UserProfile
): Promise<void> {
  const cleanId = sanitizeId(issueId);
  if (!updates.items || updates.items.length === 0) {
    throw new Error('ต้องมีรายการอะไหล่อย่างน้อย 1 รายการ');
  }
  const newPeriodKey = getPeriodKey(updates.issueDate);
  const now = new Date().toISOString();

  try {
    await runTransaction(db, async (tx) => {
      // 1. ALL READS FIRST
      const issueRef = doc(db, 'stock_issues', cleanId);
      const issueSnap = await tx.get(issueRef);
      if (!issueSnap.exists()) throw new Error('ไม่พบเอกสารใบเบิกนี้');

      const existing = issueSnap.data() as StockIssueRecord;
      if (
        existing.status !== 'pending_approval' &&
        existing.status !== 'approved' &&
        existing.status !== 'completed'
      ) {
        throw new Error('ไม่สามารถแก้ไขใบเบิกที่ถูกปฏิเสธแล้วได้');
      }

      const isApproverActor = hasPermission(actor, 'issues.approve');
      const isRequesterOwner =
        hasPermission(actor, 'issues.edit') &&
        existing.createdBy === actor.uid &&
        existing.status === 'pending_approval';
      if (!isApproverActor && !isRequesterOwner) {
        throw new Error(
          existing.status === 'pending_approval'
            ? 'เฉพาะผู้ที่มีสิทธิ์แก้ไขใบเบิกเจ้าของเอกสาร หรือผู้อนุมัติเท่านั้นที่สามารถแก้ไขใบเบิกนี้ได้'
            : 'ใบเบิกที่อนุมัติแล้วมีเพียงผู้อนุมัติเท่านั้นที่แก้ไขได้'
        );
      }

      const oldClosingSnap = await tx.get(doc(db, 'monthly_closings', existing.periodKey));
      if (oldClosingSnap.exists() && oldClosingSnap.data().status === 'completed') {
        throw new Error(`เดือน ${existing.periodKey} ปิดยอดบัญชีแล้ว ไม่สามารถแก้ไขใบเบิกได้`);
      }
      if (newPeriodKey !== existing.periodKey) {
        const newClosingSnap = await tx.get(doc(db, 'monthly_closings', newPeriodKey));
        if (newClosingSnap.exists() && newClosingSnap.data().status === 'completed') {
          throw new Error(`เดือน ${newPeriodKey} ปิดยอดบัญชีแล้ว ไม่สามารถย้ายวันที่ไปงวดนี้ได้`);
        }
      }

      const normalizedItems: DocumentLineItem[] = updates.items.map((it) => ({
        ...it,
        qty: Number(it.qty),
        unitPrice: Number(it.unitPrice || 0),
        totalPrice: Number((Number(it.qty) * Number(it.unitPrice || 0)).toFixed(2)),
      }));
      const totalAmount = Number(
        normalizedItems.reduce((sum, it) => sum + it.totalPrice, 0).toFixed(2)
      );

      if (existing.status === 'pending_approval') {
        const balanceSnaps = await Promise.all(
          normalizedItems.map((item) => {
            const balId = `${sanitizeId(item.partId)}__${sanitizeId(updates.warehouseCode)}__${sanitizeId(updates.locationCode)}`;
            return tx.get(doc(db, 'stock_balances', balId));
          })
        );

        normalizedItems.forEach((item, idx) => {
          const snap = balanceSnaps[idx];
          const onHand = snap.exists() ? Number(snap.data().onHand) : 0;
          if (onHand < item.qty) {
            throw new Error(
              `สต๊อกไม่เพียงพอสำหรับ ${item.partCode} (${item.partName}) คงเหลือ ${onHand} แต่ต้องการเบิก ${item.qty}`
            );
          }
        });
      } else {
        // existing.status === 'completed': compute atomic delta per (partId, warehouse, location)
        const deltaMap = new Map<
          string,
          {
            partId: string;
            partCode: string;
            partName: string;
            unit: string;
            unitPrice: number;
            warehouseCode: string;
            locationCode: string;
            delta: number;
          }
        >();

        existing.items.forEach((item) => {
          const partId = sanitizeId(item.partId);
          const balId = `${partId}__${sanitizeId(existing.warehouseCode)}__${sanitizeId(existing.locationCode)}`;
          const prev = deltaMap.get(balId);
          if (prev) {
            prev.delta = Number((prev.delta + Number(item.qty)).toFixed(4));
          } else {
            deltaMap.set(balId, {
              partId,
              partCode: item.partCode,
              partName: item.partName,
              unit: item.unit,
              unitPrice: Number(item.unitPrice || 0),
              warehouseCode: existing.warehouseCode,
              locationCode: existing.locationCode,
              delta: Number(item.qty),
            });
          }
        });

        normalizedItems.forEach((item) => {
          const partId = sanitizeId(item.partId);
          const balId = `${partId}__${sanitizeId(updates.warehouseCode)}__${sanitizeId(updates.locationCode)}`;
          const prev = deltaMap.get(balId);
          if (prev) {
            prev.delta = Number((prev.delta - Number(item.qty)).toFixed(4));
          } else {
            deltaMap.set(balId, {
              partId,
              partCode: item.partCode,
              partName: item.partName,
              unit: item.unit,
              unitPrice: Number(item.unitPrice || 0),
              warehouseCode: updates.warehouseCode,
              locationCode: updates.locationCode,
              delta: -Number(item.qty),
            });
          }
        });

        const affectedEntries = Array.from(deltaMap.entries()).filter(([, v]) => v.delta !== 0);
        const balSnaps = await Promise.all(
          affectedEntries.map(([balId]) => tx.get(doc(db, 'stock_balances', balId)))
        );
        const partSnaps = await Promise.all(
          affectedEntries.map(([, v]) => tx.get(doc(db, 'parts', v.partId)))
        );

        const computed = affectedEntries.map(([balId, entry], idx) => {
          const balSnap = balSnaps[idx];
          const partSnap = partSnaps[idx];
          const beforeQty = balSnap.exists() ? Number(balSnap.data().onHand) : 0;
          const afterQty = Number((beforeQty + entry.delta).toFixed(4));
          if (afterQty < 0) {
            throw new Error(
              `สต๊อกไม่เพียงพอสำหรับ ${entry.partCode} (${entry.partName}) คงเหลือ ${beforeQty} แต่ต้องการเบิกเพิ่มอีก ${Math.abs(entry.delta)}`
            );
          }
          return { balId, entry, balSnap, partSnap, beforeQty, afterQty };
        });

        // 2. WRITES FOR COMPLETED RECONCILIATION
        computed.forEach(({ balId, entry, balSnap, partSnap, beforeQty, afterQty }, idx) => {
          const partInfo = partSnap.exists() ? (partSnap.data() as PartRecord) : null;
          const balInfo = balSnap.exists() ? (balSnap.data() as StockBalanceRecord) : null;

          tx.set(doc(db, 'stock_balances', balId), {
            partId: entry.partId,
            partCode: entry.partCode,
            partName: entry.partName,
            categoryName: balInfo?.categoryName || partInfo?.categoryName || '',
            warehouseCode: entry.warehouseCode,
            locationCode: entry.locationCode,
            onHand: afterQty,
            unit: entry.unit,
            unitPrice: balInfo?.unitPrice ?? partInfo?.unitPrice ?? entry.unitPrice,
            minStock: balInfo?.minStock ?? partInfo?.minStock ?? 0,
            updatedAt: now,
          });

          const absQty = Math.abs(entry.delta);
          const isReturn = entry.delta > 0;
          const txId = sanitizeId(`TX_EDISS_${Date.now()}_${idx}_${entry.partId}`);
          tx.set(doc(db, 'stock_transactions', txId), {
            txType: isReturn ? 'ADJUST_IN' : 'OUT',
            docNo: existing.docNo,
            partId: entry.partId,
            partCode: entry.partCode,
            partName: entry.partName,
            warehouseCode: entry.warehouseCode,
            locationCode: entry.locationCode,
            qty: absQty,
            balanceBefore: beforeQty,
            balanceAfter: afterQty,
            unitPrice: entry.unitPrice,
            totalValue: Number((absQty * entry.unitPrice).toFixed(2)),
            periodKey: newPeriodKey,
            txDate: updates.issueDate,
            refCollection: 'stock_issues',
            refDocId: cleanId,
            note: isReturn
              ? `แก้ไขใบเบิก ${existing.docNo}: คืนยอดเข้าคลัง`
              : `แก้ไขใบเบิก ${existing.docNo}: เบิกออกเพิ่มเติม`,
            createdBy: actor.uid,
            createdByName: actor.displayName,
            createdAt: now,
          });
        });
      }

      // 3. UPDATE ISSUE DOCUMENT
      tx.update(issueRef, {
        issueDate: updates.issueDate,
        periodKey: newPeriodKey,
        warehouseCode: updates.warehouseCode,
        locationCode: updates.locationCode,
        requesterName: updates.requesterName.trim(),
        department: updates.department.trim(),
        machineName: updates.machineName.trim(),
        reason: updates.reason?.trim() || '',
        items: normalizedItems,
        totalAmount,
        updatedAt: now,
      });
    });

    await logAudit({
      action: 'UPDATE_STOCK_ISSUE',
      module: 'stock_issues',
      targetId: cleanId,
      summary: `แก้ไขใบเบิก ${cleanId} (${updates.items.length} รายการ โดย ${actor.displayName})`,
      actor,
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `stock_issues/${cleanId}`);
    }
    throw err;
  }
}

export async function executeStockAdjustment(
  input: {
    docNo?: string;
    adjDate: string;
    warehouseCode: string;
    locationCode: string;
    adjType: 'increase' | 'decrease' | 'recount';
    reason: string;
    items: DocumentLineItem[];
  },
  actor: UserProfile,
  requireApproval: boolean
): Promise<{ docNo: string; status: StockAdjustmentRecord['status'] }> {
  const docNo = input.docNo?.trim() || generateDocNo('ADJ');
  const adjId = sanitizeId(`${docNo}_${Date.now()}`);
  const periodKey = getPeriodKey(input.adjDate);
  const now = new Date().toISOString();
  const isAdjApprover = hasPermission(actor, 'adjustments.approve');
  const effectiveRequireApproval = isAdjApprover ? requireApproval : true;
  const targetStatus: StockAdjustmentRecord['status'] = effectiveRequireApproval
    ? 'pending_approval'
    : 'completed';

  try {
    await runTransaction(db, async (tx) => {
      const closingSnap = await tx.get(doc(db, 'monthly_closings', periodKey));
      if (closingSnap.exists() && closingSnap.data().status === 'completed') {
        throw new Error(`เดือน ${periodKey} ปิดยอดแล้ว ไม่สามารถปรับปรุงสต๊อกได้`);
      }

      const balanceSnaps = await Promise.all(
        input.items.map((item) => {
          const balId = `${sanitizeId(item.partId)}__${sanitizeId(input.warehouseCode)}__${sanitizeId(input.locationCode)}`;
          return tx.get(doc(db, 'stock_balances', balId));
        })
      );

      const partSnaps = await Promise.all(
        input.items.map((item) => tx.get(doc(db, 'parts', sanitizeId(item.partId))))
      );

      // Compute effective deltas & validate non-negative
      const computed = input.items.map((item, idx) => {
        const snap = balanceSnaps[idx];
        const beforeQty = snap.exists() ? Number(snap.data().onHand) : 0;
        let afterQty = beforeQty;
        let txType: 'ADJUST_IN' | 'ADJUST_OUT' = 'ADJUST_IN';
        let deltaQty = item.qty;

        if (input.adjType === 'increase') {
          afterQty = Number((beforeQty + item.qty).toFixed(4));
          txType = 'ADJUST_IN';
        } else if (input.adjType === 'decrease') {
          afterQty = Number((beforeQty - item.qty).toFixed(4));
          txType = 'ADJUST_OUT';
        } else {
          // recount: item.countedQty holds target physical count
          const target = item.countedQty ?? item.qty;
          const diff = Number((target - beforeQty).toFixed(4));
          afterQty = target;
          deltaQty = Math.abs(diff);
          txType = diff >= 0 ? 'ADJUST_IN' : 'ADJUST_OUT';
        }

        if (afterQty < 0) {
          throw new Error(`ไม่สามารถปรับลด ${item.partCode} ให้ยอดคงเหลือติดลบได้ (คงเหลือ ${beforeQty})`);
        }
        return { item, beforeQty, afterQty, deltaQty, txType, balSnap: snap, partSnap: partSnaps[idx] };
      });

      const adjData: Omit<StockAdjustmentRecord, 'id'> = {
        docNo,
        adjDate: input.adjDate,
        periodKey,
        warehouseCode: input.warehouseCode,
        locationCode: input.locationCode,
        adjType: input.adjType,
        reason: input.reason.trim(),
        items: input.items,
        status: targetStatus,
        createdBy: actor.uid,
        createdByName: actor.displayName,
        createdAt: now,
        updatedAt: now,
      };
      tx.set(doc(db, 'stock_adjustments', adjId), adjData);

      if (targetStatus === 'completed') {
        computed.forEach(({ item, beforeQty, afterQty, deltaQty, txType, balSnap, partSnap }, idx) => {
          const partId = sanitizeId(item.partId);
          const balId = `${partId}__${sanitizeId(input.warehouseCode)}__${sanitizeId(input.locationCode)}`;
          const partInfo = partSnap.exists() ? (partSnap.data() as PartRecord) : null;

          tx.set(doc(db, 'stock_balances', balId), {
            partId,
            partCode: item.partCode,
            partName: item.partName,
            categoryName: partInfo?.categoryName || balSnap.data()?.categoryName || '',
            warehouseCode: input.warehouseCode,
            locationCode: input.locationCode,
            onHand: afterQty,
            unit: item.unit,
            unitPrice: item.unitPrice || partInfo?.unitPrice || 0,
            minStock: partInfo?.minStock ?? balSnap.data()?.minStock ?? 0,
            updatedAt: now,
          });

          if (deltaQty > 0) {
            const txId = sanitizeId(`TX_ADJ_${Date.now()}_${idx}_${partId}`);
            tx.set(doc(db, 'stock_transactions', txId), {
              txType,
              docNo,
              partId,
              partCode: item.partCode,
              partName: item.partName,
              warehouseCode: input.warehouseCode,
              locationCode: input.locationCode,
              qty: deltaQty,
              balanceBefore: beforeQty,
              balanceAfter: afterQty,
              unitPrice: item.unitPrice,
              totalValue: Number((deltaQty * item.unitPrice).toFixed(2)),
              periodKey,
              txDate: input.adjDate,
              refCollection: 'stock_adjustments',
              refDocId: adjId,
              note: `ปรับปรุงสต๊อก (${input.adjType}): ${input.reason}`,
              createdBy: actor.uid,
              createdByName: actor.displayName,
              createdAt: now,
            });
          }
        });
      } else {
        const nid = sanitizeId(`APR_ADJ_${adjId}`);
        tx.set(doc(db, 'notifications', nid), {
          type: 'pending_approval',
          title: `รออนุมัติปรับปรุงสต๊อก: ${docNo}`,
          message: `เหตุผล: ${input.reason} (${input.items.length} รายการ)`,
          targetRoute: 'adjustments',
          refId: adjId,
          isRead: false,
          createdAt: now,
        });
      }
    });

    await logAudit({
      action: 'STOCK_ADJUSTMENT',
      module: 'stock_adjustments',
      targetId: adjId,
      summary: `บันทึกปรับปรุงสต๊อก ${docNo} (${input.adjType}) สถานะ ${targetStatus}`,
      actor,
    });

    return { docNo, status: targetStatus };
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `stock_adjustments/${adjId}`);
    }
    throw err;
  }
}

export async function approveOrRejectAdjustment(
  adjId: string,
  decision: 'approved' | 'rejected',
  rejectReason: string,
  actor: UserProfile
): Promise<void> {
  if (!hasPermission(actor, 'adjustments.approve')) {
    throw new Error('เฉพาะผู้ที่มีสิทธิ์อนุมัติปรับปรุงสต๊อกเท่านั้นที่สามารถดำเนินการได้');
  }
  const cleanId = sanitizeId(adjId);
  const now = new Date().toISOString();

  try {
    await runTransaction(db, async (tx) => {
      const adjRef = doc(db, 'stock_adjustments', cleanId);
      const adjSnap = await tx.get(adjRef);
      if (!adjSnap.exists()) throw new Error('ไม่พบเอกสารปรับปรุงสต๊อกนี้');

      const adj = adjSnap.data() as StockAdjustmentRecord;
      if (adj.status !== 'pending_approval') throw new Error('เอกสารนี้ถูกดำเนินการไปแล้ว');

      const closingSnap = await tx.get(doc(db, 'monthly_closings', adj.periodKey));
      if (closingSnap.exists() && closingSnap.data().status === 'completed') {
        throw new Error(`เดือน ${adj.periodKey} ปิดยอดแล้ว`);
      }

      if (decision === 'rejected') {
        tx.update(adjRef, {
          status: 'rejected',
          approvedBy: actor.uid,
          approvedByName: actor.displayName,
          rejectReason: rejectReason || 'ไม่อนุมัติ',
          updatedAt: now,
        });
        return;
      }

      const balanceSnaps = await Promise.all(
        adj.items.map((item) => {
          const balId = `${sanitizeId(item.partId)}__${sanitizeId(adj.warehouseCode)}__${sanitizeId(adj.locationCode)}`;
          return tx.get(doc(db, 'stock_balances', balId));
        })
      );

      const computed = adj.items.map((item, idx) => {
        const snap = balanceSnaps[idx];
        const beforeQty = snap.exists() ? Number(snap.data().onHand) : 0;
        let afterQty = beforeQty;
        let txType: 'ADJUST_IN' | 'ADJUST_OUT' = 'ADJUST_IN';
        let deltaQty = item.qty;

        if (adj.adjType === 'increase') {
          afterQty = Number((beforeQty + item.qty).toFixed(4));
          txType = 'ADJUST_IN';
        } else if (adj.adjType === 'decrease') {
          afterQty = Number((beforeQty - item.qty).toFixed(4));
          txType = 'ADJUST_OUT';
        } else {
          const target = item.countedQty ?? item.qty;
          const diff = Number((target - beforeQty).toFixed(4));
          afterQty = target;
          deltaQty = Math.abs(diff);
          txType = diff >= 0 ? 'ADJUST_IN' : 'ADJUST_OUT';
        }
        if (afterQty < 0) throw new Error(`ยอดคงเหลือ ${item.partCode} ไม่เพียงพอ`);
        return { item, beforeQty, afterQty, deltaQty, txType, snap };
      });

      tx.update(adjRef, {
        status: 'completed',
        approvedBy: actor.uid,
        approvedByName: actor.displayName,
        updatedAt: now,
      });

      computed.forEach(({ item, beforeQty, afterQty, deltaQty, txType, snap }, idx) => {
        const partId = sanitizeId(item.partId);
        const balId = `${partId}__${sanitizeId(adj.warehouseCode)}__${sanitizeId(adj.locationCode)}`;
        const prevData = snap.exists() ? snap.data() : {};

        tx.set(doc(db, 'stock_balances', balId), {
          partId,
          partCode: item.partCode,
          partName: item.partName,
          categoryName: prevData.categoryName || '',
          warehouseCode: adj.warehouseCode,
          locationCode: adj.locationCode,
          onHand: afterQty,
          unit: item.unit,
          unitPrice: item.unitPrice || prevData.unitPrice || 0,
          minStock: prevData.minStock || 0,
          updatedAt: now,
        });

        if (deltaQty > 0) {
          const txId = sanitizeId(`TX_ADJ_${Date.now()}_${idx}_${partId}`);
          tx.set(doc(db, 'stock_transactions', txId), {
            txType,
            docNo: adj.docNo,
            partId,
            partCode: item.partCode,
            partName: item.partName,
            warehouseCode: adj.warehouseCode,
            locationCode: adj.locationCode,
            qty: deltaQty,
            balanceBefore: beforeQty,
            balanceAfter: afterQty,
            unitPrice: item.unitPrice,
            totalValue: Number((deltaQty * item.unitPrice).toFixed(2)),
            periodKey: adj.periodKey,
            txDate: adj.adjDate,
            refCollection: 'stock_adjustments',
            refDocId: cleanId,
            note: `อนุมัติปรับปรุงสต๊อก: ${adj.reason}`,
            createdBy: actor.uid,
            createdByName: actor.displayName,
            createdAt: now,
          });
        }
      });
    });

    await logAudit({
      action: decision === 'approved' ? 'APPROVE_ADJUSTMENT' : 'REJECT_ADJUSTMENT',
      module: 'stock_adjustments',
      targetId: cleanId,
      summary: `${decision === 'approved' ? 'อนุมัติ' : 'ปฏิเสธ'}เอกสารปรับปรุงสต๊อก ${cleanId}`,
      actor,
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `stock_adjustments/${cleanId}`);
    }
    throw err;
  }
}

export async function executeStockTransfer(
  input: {
    docNo?: string;
    transferDate: string;
    fromWarehouse: string;
    fromLocation: string;
    toWarehouse: string;
    toLocation: string;
    note?: string;
    items: DocumentLineItem[];
  },
  actor: UserProfile
): Promise<string> {
  if (
    input.fromWarehouse === input.toWarehouse &&
    input.fromLocation === input.toLocation
  ) {
    throw new Error('คลัง/ตำแหน่งต้นทางและปลายทางต้องไม่ซ้ำกัน');
  }

  const docNo = input.docNo?.trim() || generateDocNo('TRF');
  const transferId = sanitizeId(`${docNo}_${Date.now()}`);
  const periodKey = getPeriodKey(input.transferDate);
  const now = new Date().toISOString();

  try {
    await runTransaction(db, async (tx) => {
      const closingSnap = await tx.get(doc(db, 'monthly_closings', periodKey));
      if (closingSnap.exists() && closingSnap.data().status === 'completed') {
        throw new Error(`เดือน ${periodKey} ปิดยอดแล้ว ไม่สามารถโอนย้ายได้`);
      }

      const srcSnaps = await Promise.all(
        input.items.map((item) => {
          const srcId = `${sanitizeId(item.partId)}__${sanitizeId(input.fromWarehouse)}__${sanitizeId(input.fromLocation)}`;
          return tx.get(doc(db, 'stock_balances', srcId));
        })
      );

      const dstSnaps = await Promise.all(
        input.items.map((item) => {
          const dstId = `${sanitizeId(item.partId)}__${sanitizeId(input.toWarehouse)}__${sanitizeId(input.toLocation)}`;
          return tx.get(doc(db, 'stock_balances', dstId));
        })
      );

      input.items.forEach((item, idx) => {
        const srcQty = srcSnaps[idx].exists() ? Number(srcSnaps[idx].data().onHand) : 0;
        if (srcQty < item.qty) {
          throw new Error(
            `สต๊อกต้นทางไม่พอสำหรับ ${item.partCode} (คงเหลือ ${srcQty} ต้องการโอน ${item.qty})`
          );
        }
      });

      const transferData: Omit<StockTransferRecord, 'id'> = {
        docNo,
        transferDate: input.transferDate,
        periodKey,
        fromWarehouse: input.fromWarehouse,
        fromLocation: input.fromLocation,
        toWarehouse: input.toWarehouse,
        toLocation: input.toLocation,
        items: input.items,
        note: input.note?.trim() || '',
        status: 'completed',
        createdBy: actor.uid,
        createdByName: actor.displayName,
        createdAt: now,
      };
      tx.set(doc(db, 'stock_transfers', transferId), transferData);

      input.items.forEach((item, idx) => {
        const partId = sanitizeId(item.partId);
        const srcId = `${partId}__${sanitizeId(input.fromWarehouse)}__${sanitizeId(input.fromLocation)}`;
        const dstId = `${partId}__${sanitizeId(input.toWarehouse)}__${sanitizeId(input.toLocation)}`;

        const srcData = srcSnaps[idx].data() as StockBalanceRecord;
        const srcBefore = Number(srcData.onHand);
        const srcAfter = Number((srcBefore - item.qty).toFixed(4));

        const dstBefore = dstSnaps[idx].exists() ? Number(dstSnaps[idx].data().onHand) : 0;
        const dstAfter = Number((dstBefore + item.qty).toFixed(4));

        tx.update(doc(db, 'stock_balances', srcId), {
          onHand: srcAfter,
          updatedAt: now,
        });

        tx.set(doc(db, 'stock_balances', dstId), {
          partId,
          partCode: item.partCode,
          partName: item.partName,
          categoryName: srcData.categoryName || '',
          warehouseCode: input.toWarehouse,
          locationCode: input.toLocation,
          onHand: dstAfter,
          unit: item.unit,
          unitPrice: srcData.unitPrice || item.unitPrice,
          minStock: srcData.minStock || 0,
          updatedAt: now,
        });

        const txOutId = sanitizeId(`TX_TRO_${Date.now()}_${idx}_${partId}`);
        tx.set(doc(db, 'stock_transactions', txOutId), {
          txType: 'TRANSFER_OUT',
          docNo,
          partId,
          partCode: item.partCode,
          partName: item.partName,
          warehouseCode: input.fromWarehouse,
          locationCode: input.fromLocation,
          qty: item.qty,
          balanceBefore: srcBefore,
          balanceAfter: srcAfter,
          unitPrice: item.unitPrice,
          totalValue: Number((item.qty * item.unitPrice).toFixed(2)),
          periodKey,
          txDate: input.transferDate,
          refCollection: 'stock_transfers',
          refDocId: transferId,
          note: `โอนไป ${input.toWarehouse}/${input.toLocation}`,
          createdBy: actor.uid,
          createdByName: actor.displayName,
          createdAt: now,
        });

        const txInId = sanitizeId(`TX_TRI_${Date.now()}_${idx}_${partId}`);
        tx.set(doc(db, 'stock_transactions', txInId), {
          txType: 'TRANSFER_IN',
          docNo,
          partId,
          partCode: item.partCode,
          partName: item.partName,
          warehouseCode: input.toWarehouse,
          locationCode: input.toLocation,
          qty: item.qty,
          balanceBefore: dstBefore,
          balanceAfter: dstAfter,
          unitPrice: item.unitPrice,
          totalValue: Number((item.qty * item.unitPrice).toFixed(2)),
          periodKey,
          txDate: input.transferDate,
          refCollection: 'stock_transfers',
          refDocId: transferId,
          note: `รับโอนจาก ${input.fromWarehouse}/${input.fromLocation}`,
          createdBy: actor.uid,
          createdByName: actor.displayName,
          createdAt: now,
        });
      });
    });

    await logAudit({
      action: 'STOCK_TRANSFER',
      module: 'stock_transfers',
      targetId: transferId,
      summary: `โอนย้ายสต๊อก ${docNo} จาก ${input.fromWarehouse}/${input.fromLocation} ไป ${input.toWarehouse}/${input.toLocation}`,
      actor,
    });

    return docNo;
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `stock_transfers/${transferId}`);
    }
    throw err;
  }
}

export async function runMonthlyClosing(
  periodKey: string,
  actor: UserProfile,
  onProgress?: (text: string) => void
): Promise<MonthlyClosingRecord> {
  const cleanPeriod = sanitizeId(periodKey);
  const closingRef = doc(db, 'monthly_closings', cleanPeriod);
  const idempotencyKey = `CLOSE_${cleanPeriod}_${Date.now()}`;
  const now = new Date().toISOString();

  // 1. Idempotency Gate inside Transaction
  let currentRetryCount = 0;
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(closingRef);
      if (snap.exists()) {
        const data = snap.data() as MonthlyClosingRecord;
        if (data.status === 'completed') {
          throw new Error(`งวดเดือน ${periodKey} ปิดยอดเสร็จสมบูรณ์แล้ว (Idempotency Protected)`);
        }
        if (data.status === 'processing') {
          throw new Error(`งวดเดือน ${periodKey} กำลังประมวลผลปิดยอดอยู่`);
        }
        currentRetryCount = (data.retryCount || 0) + (data.status === 'failed' ? 1 : 0);
      }

      tx.set(closingRef, {
        periodKey,
        idempotencyKey,
        status: 'processing',
        retryCount: currentRetryCount,
        lastError: '',
        updatedAt: now,
      });
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `monthly_closings/${cleanPeriod}`);
    }
    throw err;
  }

  try {
    onProgress?.('กำลังดึงยอดคงเหลือและประวัติการเคลื่อนไหว...');
    const prevPeriod = getPreviousPeriodKey(periodKey);

    const [balancesSnap, txPeriodSnap, prevSnapshotsSnap] = await Promise.all([
      getDocs(collection(db, 'stock_balances')),
      getDocs(query(collection(db, 'stock_transactions'), where('periodKey', '==', periodKey))),
      getDocs(query(collection(db, 'monthly_snapshots'), where('periodKey', '==', prevPeriod))),
    ]);

    const prevMap = new Map<string, MonthlySnapshotRecord>();
    prevSnapshotsSnap.docs.forEach((d) => {
      const s = d.data() as MonthlySnapshotRecord;
      prevMap.set(`${s.partId}__${s.warehouseCode}__${s.locationCode}`, s);
    });

    const txByKey = new Map<
      string,
      { openingTx: number; inQty: number; outQty: number; adjInQty: number; adjOutQty: number }
    >();

    txPeriodSnap.docs.forEach((d) => {
      const t = d.data() as StockTransactionRecord;
      const key = `${t.partId}__${t.warehouseCode}__${t.locationCode}`;
      const agg = txByKey.get(key) || { openingTx: 0, inQty: 0, outQty: 0, adjInQty: 0, adjOutQty: 0 };

      if (t.txType === 'OPENING') agg.openingTx += Number(t.qty);
      else if (t.txType === 'IN' || t.txType === 'TRANSFER_IN') agg.inQty += Number(t.qty);
      else if (t.txType === 'OUT' || t.txType === 'TRANSFER_OUT') agg.outQty += Number(t.qty);
      else if (t.txType === 'ADJUST_IN') agg.adjInQty += Number(t.qty);
      else if (t.txType === 'ADJUST_OUT') agg.adjOutQty += Number(t.qty);

      txByKey.set(key, agg);
    });

    onProgress?.('กำลังคำนวณยอดยกมา-ยกไปตามสูตรบัญชีสต๊อก...');
    const snapshots: Array<{ id: string; data: Omit<MonthlySnapshotRecord, 'id'> }> = [];

    let totalOpeningQty = 0;
    let totalInQty = 0;
    let totalOutQty = 0;
    let totalAdjInQty = 0;
    let totalAdjOutQty = 0;
    let totalClosingQty = 0;
    let totalClosingValue = 0;

    balancesSnap.docs.forEach((d) => {
      const bal = d.data() as StockBalanceRecord;
      const key = `${bal.partId}__${bal.warehouseCode}__${bal.locationCode}`;
      const prev = prevMap.get(key);
      const agg = txByKey.get(key) || { openingTx: 0, inQty: 0, outQty: 0, adjInQty: 0, adjOutQty: 0 };

      // Formula: Opening + In - Out + AdjIn - AdjOut = Closing
      const netDelta = agg.inQty - agg.outQty + agg.adjInQty - agg.adjOutQty;
      const openingQty = prev
        ? Number(prev.closingQty)
        : agg.openingTx > 0
          ? Number(agg.openingTx)
          : Math.max(0, Number((bal.onHand - netDelta).toFixed(4)));

      const closingQty = Math.max(
        0,
        Number((openingQty + agg.inQty - agg.outQty + agg.adjInQty - agg.adjOutQty).toFixed(4))
      );
      const unitPrice = Number(bal.unitPrice || 0);
      const closingValue = Number((closingQty * unitPrice).toFixed(2));

      totalOpeningQty += openingQty;
      totalInQty += agg.inQty;
      totalOutQty += agg.outQty;
      totalAdjInQty += agg.adjInQty;
      totalAdjOutQty += agg.adjOutQty;
      totalClosingQty += closingQty;
      totalClosingValue += closingValue;

      const snapId = sanitizeId(`${periodKey}__${bal.partId}__${bal.warehouseCode}__${bal.locationCode}`);
      snapshots.push({
        id: snapId,
        data: {
          periodKey,
          partId: bal.partId,
          partCode: bal.partCode,
          partName: bal.partName,
          categoryName: bal.categoryName || '',
          warehouseCode: bal.warehouseCode,
          locationCode: bal.locationCode,
          unit: bal.unit || 'ชิ้น',
          unitPrice,
          openingQty,
          inQty: agg.inQty,
          outQty: agg.outQty,
          adjInQty: agg.adjInQty,
          adjOutQty: agg.adjOutQty,
          closingQty,
          closingValue,
          createdAt: now,
        },
      });
    });

    onProgress?.(`กำลังบันทึก Monthly Snapshot (${snapshots.length} รายการ)...`);
    const CHUNK = 350;
    for (let i = 0; i < snapshots.length; i += CHUNK) {
      const batch = writeBatch(db);
      snapshots.slice(i, i + CHUNK).forEach((item) => {
        batch.set(doc(db, 'monthly_snapshots', item.id), item.data);
      });
      await batch.commit();
    }

    const finalRecord: Omit<MonthlyClosingRecord, 'id'> = {
      periodKey,
      idempotencyKey,
      status: 'completed',
      totalPartsCount: snapshots.length,
      totalOpeningQty: Number(totalOpeningQty.toFixed(2)),
      totalInQty: Number(totalInQty.toFixed(2)),
      totalOutQty: Number(totalOutQty.toFixed(2)),
      totalAdjInQty: Number(totalAdjInQty.toFixed(2)),
      totalAdjOutQty: Number(totalAdjOutQty.toFixed(2)),
      totalClosingQty: Number(totalClosingQty.toFixed(2)),
      totalClosingValue: Number(totalClosingValue.toFixed(2)),
      retryCount: currentRetryCount,
      lastError: '',
      closedBy: actor.uid,
      closedByName: actor.displayName,
      closedAt: now,
      updatedAt: now,
    };

    await setDoc(closingRef, finalRecord);

    await setDoc(doc(db, 'notifications', sanitizeId(`CLOSE_${cleanPeriod}_${Date.now()}`)), {
      type: 'monthly_closing',
      title: `ปิดยอดประจำเดือน ${periodKey} สำเร็จ`,
      message: `บันทึก Snapshot ${snapshots.length} รายการ ยอดคงเหลือปลายงวด ${totalClosingQty.toLocaleString()} หน่วย`,
      targetRoute: 'monthly_closing',
      refId: cleanPeriod,
      isRead: false,
      createdAt: now,
    });

    await logAudit({
      action: 'MONTHLY_CLOSING_COMPLETED',
      module: 'monthly_closings',
      targetId: cleanPeriod,
      summary: `ปิดยอดประจำเดือน ${periodKey} สำเร็จ (${snapshots.length} รายการ, มูลค่า ฿${totalClosingValue.toLocaleString()})`,
      actor,
    });

    return { id: cleanPeriod, ...finalRecord };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    await setDoc(closingRef, {
      periodKey,
      idempotencyKey,
      status: 'failed',
      retryCount: currentRetryCount,
      lastError: errMsg.slice(0, 500),
      updatedAt: new Date().toISOString(),
    });
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `monthly_closings/${cleanPeriod}`);
    }
    throw err;
  }
}

export async function reopenMonthlyClosing(
  periodKey: string,
  reason: string,
  actor: UserProfile
): Promise<void> {
  const cleanPeriod = sanitizeId(periodKey);
  try {
    await updateDoc(doc(db, 'monthly_closings', cleanPeriod), {
      status: 'open',
      lastError: `Reopened by ${actor.displayName}: ${reason}`,
      updatedAt: new Date().toISOString(),
    });
    await logAudit({
      action: 'REOPEN_MONTHLY_CLOSING',
      module: 'monthly_closings',
      targetId: cleanPeriod,
      summary: `เปิดงวดเดือน ${periodKey} ใหม่โดย Super Admin เหตุผล: ${reason}`,
      actor,
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `monthly_closings/${cleanPeriod}`);
    }
    throw err;
  }
}

export async function saveWarehouse(
  input: { id?: string; code: string; name: string; description: string; locations: string[] },
  actor: UserProfile
): Promise<void> {
  const cleanId = sanitizeId(input.id || `WH-${input.code}`);
  try {
    await setDoc(doc(db, 'warehouses', cleanId), {
      code: input.code.trim(),
      name: input.name.trim(),
      description: input.description.trim(),
      locations: input.locations.map((l) => l.trim()).filter(Boolean).slice(0, 50),
      updatedAt: new Date().toISOString(),
    });
    await logAudit({
      action: 'SAVE_WAREHOUSE',
      module: 'warehouses',
      targetId: cleanId,
      summary: `บันทึกข้อมูลคลัง ${input.code} (${input.name})`,
      actor,
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `warehouses/${cleanId}`);
    }
    throw err;
  }
}

export async function saveCategory(
  input: { id?: string; code: string; name: string; description: string },
  actor: UserProfile
): Promise<void> {
  const cleanId = sanitizeId(input.id || `CAT-${input.code}`);
  try {
    await setDoc(doc(db, 'categories', cleanId), {
      code: input.code.trim(),
      name: input.name.trim(),
      description: input.description.trim(),
    });
    await logAudit({
      action: 'SAVE_CATEGORY',
      module: 'categories',
      targetId: cleanId,
      summary: `บันทึกหมวดหมู่ ${input.code} (${input.name})`,
      actor,
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `categories/${cleanId}`);
    }
    throw err;
  }
}

export async function saveSystemSettings(
  settings: Omit<SystemSettingsRecord, 'id' | 'updatedAt' | 'updatedBy'>,
  actor: UserProfile
): Promise<void> {
  try {
    await setDoc(doc(db, 'system_settings', 'global'), {
      ...settings,
      updatedAt: new Date().toISOString(),
      updatedBy: actor.uid,
    });
    await logAudit({
      action: 'UPDATE_SETTINGS',
      module: 'system_settings',
      targetId: 'global',
      summary: `อัปเดตตั้งค่าระบบ (ปฏิทิน: ${settings.dateCalendar}, อนุมัติเบิก: ${settings.requireIssueApproval})`,
      actor,
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, 'system_settings/global');
    }
    throw err;
  }
}

export async function updateRolePasscode(
  role: UserRole,
  newCode: string,
  actor: UserProfile
): Promise<void> {
  if (newCode.trim().length < 4) throw new Error('รหัสต้องมีอย่างน้อย 4 ตัวอักษร');
  try {
    await setDoc(doc(db, 'role_passcodes', role), {
      role,
      code: newCode.trim(),
      updatedAt: new Date().toISOString(),
    });
    await logAudit({
      action: 'UPDATE_ROLE_PASSCODE',
      module: 'role_passcodes',
      targetId: role,
      summary: `เปลี่ยนรหัสยืนยันสิทธิ์สำหรับบทบาท ${role}`,
      actor,
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `role_passcodes/${role}`);
    }
    throw err;
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  const cleanId = sanitizeId(notifId);
  try {
    await updateDoc(doc(db, 'notifications', cleanId), { isRead: true });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${cleanId}`);
    }
  }
}

export async function markAllNotificationsRead(notifIds: string[]): Promise<void> {
  if (notifIds.length === 0) return;
  const batch = writeBatch(db);
  notifIds.slice(0, 400).forEach((id) => {
    batch.update(doc(db, 'notifications', sanitizeId(id)), { isRead: true });
  });
  try {
    await batch.commit();
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, 'notifications');
    }
  }
}

export async function exportFullBackupJson(): Promise<string> {
  const colNames = [
    'categories',
    'warehouses',
    'parts',
    'stock_balances',
    'monthly_closings',
    'monthly_snapshots',
    'system_settings',
  ];
  const backup: Record<string, Array<{ id: string; data: unknown }>> = {};
  for (const name of colNames) {
    const snap = await getDocs(collection(db, name));
    backup[name] = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  }
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: '1.0',
      collections: backup,
    },
    null,
    2
  );
}

export async function restoreBackupJson(jsonText: string, actor: UserProfile): Promise<number> {
  const parsed = JSON.parse(jsonText) as {
    collections?: Record<string, Array<{ id: string; data: Record<string, unknown> }>>;
  };
  if (!parsed.collections) throw new Error('ไฟล์ Backup ไม่ถูกต้อง');

  const allowedCols = new Set([
    'categories',
    'warehouses',
    'parts',
    'stock_balances',
    'monthly_closings',
    'monthly_snapshots',
    'system_settings',
  ]);

  let count = 0;
  for (const [colName, entries] of Object.entries(parsed.collections)) {
    if (!allowedCols.has(colName) || !Array.isArray(entries)) continue;
    for (let i = 0; i < entries.length; i += 350) {
      const batch = writeBatch(db);
      entries.slice(i, i + 350).forEach((entry) => {
        batch.set(doc(db, colName, sanitizeId(entry.id)), entry.data);
        count += 1;
      });
      await batch.commit();
    }
  }

  await logAudit({
    action: 'RESTORE_BACKUP',
    module: 'system_settings',
    targetId: 'restore',
    summary: `กู้คืนข้อมูลจากไฟล์ Backup จำนวน ${count} เอกสาร`,
    actor,
  });

  return count;
}

export type { CategoryRecord, WarehouseRecord };
