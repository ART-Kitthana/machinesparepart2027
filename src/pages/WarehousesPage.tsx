import React, { useMemo, useState } from 'react';
import { MapPin, Plus, Warehouse as WarehouseIcon } from 'lucide-react';
import { useInventory } from '../contexts/InventoryContext';
import { formatCurrency, formatQty } from '../lib/formatters';
import { hasPermission } from '../lib/permissions';
import { saveCategory, saveWarehouse } from '../services/inventoryService';

export const WarehousesPage: React.FC = () => {
  const { warehouses, categories, balances, userProfile, pushToast } = useInventory();
  const isAdmin = hasPermission(userProfile, 'warehouses.manage');

  const [whCode, setWhCode] = useState('');
  const [whName, setWhName] = useState('');
  const [whDesc, setWhDesc] = useState('');
  const [whLocations, setWhLocations] = useState('GEN, ASS');
  const [savingWh, setSavingWh] = useState(false);

  const [catCode, setCatCode] = useState('');
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  const whStats = useMemo(() => {
    const map = new Map<string, { skuCount: number; qty: number; value: number; byLoc: Record<string, number> }>();
    balances.forEach((b) => {
      const cur = map.get(b.warehouseCode) || { skuCount: 0, qty: 0, value: 0, byLoc: {} };
      cur.skuCount += 1;
      cur.qty += Number(b.onHand || 0);
      cur.value += Number(b.onHand || 0) * Number(b.unitPrice || 0);
      cur.byLoc[b.locationCode] = (cur.byLoc[b.locationCode] || 0) + 1;
      map.set(b.warehouseCode, cur);
    });
    return map;
  }, [balances]);

  const handleSaveWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setSavingWh(true);
    try {
      await saveWarehouse(
        {
          code: whCode,
          name: whName,
          description: whDesc,
          locations: whLocations.split(',').map((s) => s.trim()).filter(Boolean),
        },
        userProfile
      );
      pushToast({ type: 'success', title: `บันทึกคลัง ${whCode} สำเร็จ` });
      setWhCode('');
      setWhName('');
      setWhDesc('');
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'บันทึกไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSavingWh(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setSavingCat(true);
    try {
      await saveCategory({ code: catCode, name: catName, description: catDesc }, userProfile);
      pushToast({ type: 'success', title: `บันทึกหมวดหมู่ ${catName} สำเร็จ` });
      setCatCode('');
      setCatName('');
      setCatDesc('');
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'บันทึกไม่สำเร็จ',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSavingCat(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Warehouses Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {warehouses.map((w) => {
          const stat = whStats.get(w.code) || { skuCount: 0, qty: 0, value: 0, byLoc: {} };
          return (
            <div key={w.id} className="bg-white border border-[#E8E5F1] rounded-2xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#DFEAF5] text-[#2B5B84] flex items-center justify-center shrink-0">
                    <WarehouseIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-mono font-semibold text-[#2B5B84]">
                      Warehouse {w.code}
                    </div>
                    <h3 className="text-base font-bold text-[#333547]">{w.name}</h3>
                  </div>
                </div>
              </div>

              {w.description && <p className="text-xs text-[#666980]">{w.description}</p>}

              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[#E8E5F1]">
                <div>
                  <div className="text-xs text-[#666980]">จำนวนรายการ</div>
                  <div className="text-base font-bold font-mono tabular-nums text-[#333547]">
                    {stat.skuCount.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#666980]">หน่วยคงเหลือ</div>
                  <div className="text-base font-bold font-mono tabular-nums text-[#333547]">
                    {formatQty(stat.qty)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#666980]">มูลค่าในคลัง</div>
                  <div className="text-base font-bold font-mono tabular-nums text-[#1F6B52] truncate">
                    {formatCurrency(stat.value)}
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E8E5F1]">
                <div className="text-xs font-medium text-[#666980] mb-2 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  ตำแหน่งจัดเก็บ (Locations / Bins)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {w.locations.map((loc) => (
                    <div
                      key={loc}
                      className="px-3 py-2 rounded-xl bg-[#F8F7FC] border border-[#E8E5F1] flex items-center justify-between text-xs"
                    >
                      <span className="font-mono font-semibold text-[#333547]">{loc}</span>
                      <span className="font-mono tabular-nums text-[#666980]">
                        {stat.byLoc[loc] || 0} SKUs
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Warehouse & Categories (Admin) */}
      {isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveWarehouse}
            className="bg-white border border-[#E8E5F1] rounded-2xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-[#333547]">เพิ่ม / แก้ไขคลังสินค้าและจุดจัดเก็บ</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#333547] mb-1">รหัสคลัง *</label>
                <input
                  type="text"
                  required
                  value={whCode}
                  onChange={(e) => setWhCode(e.target.value)}
                  placeholder="เช่น 0501"
                  className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#333547] mb-1">ตำแหน่งจัดเก็บ (คั่นด้วย ,) *</label>
                <input
                  type="text"
                  required
                  value={whLocations}
                  onChange={(e) => setWhLocations(e.target.value)}
                  placeholder="GEN, ASS, RACK-A"
                  className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] font-mono text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">ชื่อคลังสินค้า *</label>
              <input
                type="text"
                required
                value={whName}
                onChange={(e) => setWhName(e.target.value)}
                placeholder="เช่น คลังอะไหล่ซ่อมบำรุง 2"
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333547] mb-1">คำอธิบาย</label>
              <input
                type="text"
                value={whDesc}
                onChange={(e) => setWhDesc(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E5F1] text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={savingWh}
              className="h-10 px-5 rounded-xl bg-[#333547] text-white text-xs font-semibold hover:bg-[#464961] inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              บันทึกคลังสินค้า
            </button>
          </form>

          <div className="bg-white border border-[#E8E5F1] rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#333547]">หมวดหมู่อะไหล่ (Categories)</h3>
            <form onSubmit={handleSaveCategory} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={catCode}
                onChange={(e) => setCatCode(e.target.value)}
                placeholder="รหัส (0704)"
                className="h-10 px-3 rounded-xl border border-[#E8E5F1] font-mono text-xs"
              />
              <input
                type="text"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="ชื่อหมวดหมู่"
                className="h-10 px-3 rounded-xl border border-[#E8E5F1] text-xs"
              />
              <button
                type="submit"
                disabled={savingCat}
                className="h-10 px-4 rounded-xl bg-[#5B468A] text-white text-xs font-semibold hover:opacity-90"
              >
                เพิ่มหมวดหมู่
              </button>
            </form>
            <div className="divide-y divide-[#E8E5F1] border border-[#E8E5F1] rounded-xl max-h-56 overflow-y-auto">
              {categories.map((c) => (
                <div key={c.id} className="px-3 py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono font-semibold text-[#5B468A] mr-2">{c.code}</span>
                    <span className="font-medium text-[#333547]">{c.name}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
