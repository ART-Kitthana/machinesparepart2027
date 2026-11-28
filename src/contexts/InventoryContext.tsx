import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { collection, doc, onSnapshot, orderBy, query, limit } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { sanitizeId } from '../lib/formatters';
import { hasPermission } from '../lib/permissions';
import {
  ensureUserProfile,
  seedInitial492Catalog,
} from '../services/inventoryService';
import {
  AuditLogRecord,
  CategoryRecord,
  MonthlyClosingRecord,
  NotificationRecord,
  PartRecord,
  StockAdjustmentRecord,
  StockBalanceRecord,
  StockIssueRecord,
  StockReceiptRecord,
  StockTransactionRecord,
  StockTransferRecord,
  SystemSettingsRecord,
  UserProfile,
  WarehouseRecord,
} from '../types/inventory';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

interface InventoryContextValue {
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  authLoading: boolean;
  dataLoading: boolean;
  seedingProgress: { active: boolean; pct: number; text: string };
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  triggerSeed492: () => Promise<void>;
  parts: PartRecord[];
  categories: CategoryRecord[];
  warehouses: WarehouseRecord[];
  balances: StockBalanceRecord[];
  transactions: StockTransactionRecord[];
  receipts: StockReceiptRecord[];
  issues: StockIssueRecord[];
  adjustments: StockAdjustmentRecord[];
  transfers: StockTransferRecord[];
  closings: MonthlyClosingRecord[];
  notifications: NotificationRecord[];
  auditLogs: AuditLogRecord[];
  usersList: UserProfile[];
  settings: SystemSettingsRecord;
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const DEFAULT_SETTINGS: SystemSettingsRecord = {
  id: 'global',
  companyName: 'โรงงานอุตสาหกรรมมาตรฐาน (Plant 0500)',
  plantCode: '0500',
  dateCalendar: 'BE',
  requireIssueApproval: false,
  requireAdjApproval: false,
  autoCloseDay: 1,
  autoCloseTime: '00:05',
  currency: 'THB',
  updatedAt: new Date().toISOString(),
};

const InventoryContext = createContext<InventoryContextValue | null>(null);

export const InventoryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);

  const [seedingProgress, setSeedingProgress] = useState({ active: false, pct: 0, text: '' });
  const autoSeededRef = useRef(false);

  const [parts, setParts] = useState<PartRecord[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseRecord[]>([]);
  const [balances, setBalances] = useState<StockBalanceRecord[]>([]);
  const [transactions, setTransactions] = useState<StockTransactionRecord[]>([]);
  const [receipts, setReceipts] = useState<StockReceiptRecord[]>([]);
  const [issues, setIssues] = useState<StockIssueRecord[]>([]);
  const [adjustments, setAdjustments] = useState<StockAdjustmentRecord[]>([]);
  const [transfers, setTransfers] = useState<StockTransferRecord[]>([]);
  const [closings, setClosings] = useState<MonthlyClosingRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [settings, setSettings] = useState<SystemSettingsRecord>(DEFAULT_SETTINGS);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    const profile = await ensureUserProfile(auth.currentUser);
    setUserProfile(profile);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const profile = await ensureUserProfile(user);
          setUserProfile(profile);
        } catch (err) {
          pushToast({
            type: 'error',
            title: 'ไม่สามารถโหลดข้อมูลผู้ใช้',
            message: err instanceof Error ? err.message : String(err),
          });
        }
      } else {
        autoSeededRef.current = false;
        setUserProfile(null);
        setParts([]);
        setBalances([]);
      }
      setAuthLoading(false);
    });
    return () => unsub();
  }, [pushToast]);

  const triggerSeed492 = useCallback(async () => {
    if (!userProfile) return;
    setSeedingProgress({ active: true, pct: 2, text: 'กำลังเริ่มต้นนำเข้าอะไหล่ 492 รายการ...' });
    try {
      const count = await seedInitial492Catalog(userProfile, (pct, text) => {
        setSeedingProgress({ active: true, pct, text });
      });
      pushToast({
        type: 'success',
        title: count > 0 ? `นำเข้าข้อมูล ${count} รายการสำเร็จ` : 'ข้อมูลอะไหล่ครบถ้วนแล้ว',
        message: 'ทะเบียนอะไหล่และยอดคงเหลือพร้อมใช้งานแล้ว',
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'นำเข้าข้อมูลไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTimeout(() => setSeedingProgress({ active: false, pct: 0, text: '' }), 800);
    }
  }, [userProfile, pushToast]);

  const triggerSeedRef = useRef(triggerSeed492);
  triggerSeedRef.current = triggerSeed492;

  const permKeySignature = JSON.stringify(userProfile?.permissions || []);

  useEffect(() => {
    if (!firebaseUser || !userProfile) return;

    const unsubs: Array<() => void> = [];
    const uid = userProfile.uid;
    const role = userProfile.role;
    const isActiveOrBootstrap =
      userProfile.status === 'active' ||
      (firebaseUser.email || '').toLowerCase() === 'artkitthana@gmail.com';

    // 1. User profile listener (only list all users if admin/super_admin, otherwise own doc)
    if (isActiveOrBootstrap && (role === 'super_admin' || role === 'admin')) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users')),
          (snap) => {
            const allUsers = snap.docs.map((d) => ({
              ...(d.data() as Omit<UserProfile, 'uid'>),
              uid: d.id,
            }));
            setUsersList(allUsers);
            const me = allUsers.find((u) => u.uid === uid);
            if (me) {
              setUserProfile((prev) => {
                if (
                  prev &&
                  prev.role === me.role &&
                  prev.status === me.status &&
                  prev.displayName === me.displayName &&
                  prev.department === me.department &&
                  JSON.stringify(prev.permissions || []) === JSON.stringify(me.permissions || [])
                ) {
                  return prev;
                }
                return me;
              });
            }
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );
    } else {
      const cleanUid = sanitizeId(uid);
      unsubs.push(
        onSnapshot(
          doc(db, 'users', cleanUid),
          (snap) => {
            if (!snap.exists()) return;
            const me = { ...(snap.data() as Omit<UserProfile, 'uid'>), uid: snap.id };
            setUserProfile((prev) => {
              if (
                prev &&
                prev.role === me.role &&
                prev.status === me.status &&
                prev.displayName === me.displayName &&
                prev.department === me.department &&
                JSON.stringify(prev.permissions || []) === JSON.stringify(me.permissions || [])
              ) {
                return prev;
              }
              return me;
            });
          },
          (err) => handleFirestoreError(err, OperationType.GET, `users/${cleanUid}`)
        )
      );
    }

    if (!isActiveOrBootstrap) {
      setDataLoading(false);
      return () => {
        unsubs.forEach((u) => u());
      };
    }

    setDataLoading(true);

    // 2. Parts Master
    unsubs.push(
      onSnapshot(
        query(collection(db, 'parts'), orderBy('partCode', 'asc')),
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PartRecord, 'id'>) }));
          setParts(list);
          setDataLoading(false);

          // Auto-seed 492 items once if parts is completely empty and user is Admin / Super Admin
          if (
            list.length === 0 &&
            !autoSeededRef.current &&
            (role === 'super_admin' || role === 'admin')
          ) {
            autoSeededRef.current = true;
            triggerSeedRef.current();
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'parts')
      )
    );

    // 3. Categories
    unsubs.push(
      onSnapshot(
        collection(db, 'categories'),
        (snap) => setCategories(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CategoryRecord, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'categories')
      )
    );

    // 4. Warehouses
    unsubs.push(
      onSnapshot(
        collection(db, 'warehouses'),
        (snap) => setWarehouses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WarehouseRecord, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'warehouses')
      )
    );

    // 5. Stock Balances
    unsubs.push(
      onSnapshot(
        collection(db, 'stock_balances'),
        (snap) => setBalances(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StockBalanceRecord, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'stock_balances')
      )
    );

    // 6. Stock Transactions (latest 600)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'stock_transactions'), orderBy('createdAt', 'desc'), limit(600)),
        (snap) =>
          setTransactions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StockTransactionRecord, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'stock_transactions')
      )
    );

    // 7. Receipts
    unsubs.push(
      onSnapshot(
        query(collection(db, 'stock_receipts'), orderBy('createdAt', 'desc'), limit(200)),
        (snap) => setReceipts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StockReceiptRecord, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'stock_receipts')
      )
    );

    // 8. Issues
    unsubs.push(
      onSnapshot(
        query(collection(db, 'stock_issues'), orderBy('createdAt', 'desc'), limit(200)),
        (snap) => setIssues(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StockIssueRecord, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'stock_issues')
      )
    );

    // 9. Adjustments
    unsubs.push(
      onSnapshot(
        query(collection(db, 'stock_adjustments'), orderBy('createdAt', 'desc'), limit(200)),
        (snap) =>
          setAdjustments(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StockAdjustmentRecord, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'stock_adjustments')
      )
    );

    // 10. Transfers
    unsubs.push(
      onSnapshot(
        query(collection(db, 'stock_transfers'), orderBy('createdAt', 'desc'), limit(200)),
        (snap) =>
          setTransfers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StockTransferRecord, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'stock_transfers')
      )
    );

    // 11. Monthly Closings
    unsubs.push(
      onSnapshot(
        query(collection(db, 'monthly_closings'), orderBy('periodKey', 'desc')),
        (snap) =>
          setClosings(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MonthlyClosingRecord, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'monthly_closings')
      )
    );

    // 12. Notifications
    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(100)),
        (snap) =>
          setNotifications(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationRecord, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    // 13. System Settings
    unsubs.push(
      onSnapshot(
        collection(db, 'system_settings'),
        (snap) => {
          const globalDoc = snap.docs.find((d) => d.id === 'global');
          if (globalDoc) {
            setSettings({ id: globalDoc.id, ...(globalDoc.data() as Omit<SystemSettingsRecord, 'id'>) });
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'system_settings')
      )
    );

    // 14. Audit Logs (only Admin / Approver have Firestore read permission)
    if (
      ['super_admin', 'admin', 'approver'].includes(userProfile.role) ||
      hasPermission(userProfile, 'issues.approve') ||
      hasPermission(userProfile, 'adjustments.approve')
    ) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(200)),
          (snap) =>
            setAuditLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogRecord, 'id'>) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'audit_logs')
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser?.uid, userProfile?.uid, userProfile?.role, userProfile?.status, permKeySignature]);

  const loginWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      pushToast({ type: 'success', title: 'เข้าสู่ระบบสำเร็จ' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'เข้าสู่ระบบไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }, [pushToast]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setUserProfile(null);
    pushToast({ type: 'info', title: 'ออกจากระบบแล้ว' });
  }, [pushToast]);

  return (
    <InventoryContext.Provider
      value={{
        firebaseUser,
        userProfile,
        authLoading,
        dataLoading,
        seedingProgress,
        loginWithGoogle,
        logout,
        refreshProfile,
        triggerSeed492,
        parts,
        categories,
        warehouses,
        balances,
        transactions,
        receipts,
        issues,
        adjustments,
        transfers,
        closings,
        notifications,
        auditLogs,
        usersList,
        settings,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </InventoryContext.Provider>
  );
};

export function useInventory(): InventoryContextValue {
  const ctx = useContext(InventoryContext);
  if (!ctx) throw new Error('useInventory must be used within InventoryProvider');
  return ctx;
}
