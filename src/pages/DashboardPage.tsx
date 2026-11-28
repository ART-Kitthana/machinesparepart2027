import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Database,
  Package,
  PackageCheck,
  PackageX,
  Plus,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useInventory } from '../contexts/InventoryContext';
import {
  formatCurrency,
  formatDateTime,
  formatPeriodLabel,
  formatQty,
  getPeriodKey,
} from '../lib/formatters';
import { canAccessRoute, hasPermission } from '../lib/permissions';
import { NavRoute } from '../types/inventory';

interface Props {
  onNavigate: (route: NavRoute, presetPartId?: string) => void;
}

const PASTEL_CHART_COLORS = [
  '#7C69A8',
  '#3A8F73',
  '#4C82B6',
  '#C98A3B',
  '#C15D76',
  '#6E758C',
];

export const DashboardPage: React.FC<Props> = ({ onNavigate }) => {
  const {
    parts,
    balances,
    transactions,
    warehouses,
    settings,
    dataLoading,
    userProfile,
    triggerSeed492,
  } = useInventory();

  const [selectedPeriod, setSelectedPeriod] = useState(getPeriodKey());
  const [selectedWarehouse, setSelectedWarehouse] = useState('ALL');

  const canMutateStock = hasPermission(userProfile, 'parts.create');
  const canCreateReceipt = hasPermission(userProfile, 'receipts.create');
  const canCreateIssue = hasPermission(userProfile, 'issues.create');
  const canCreatePart = hasPermission(userProfile, 'parts.create');

  const periodOptions = useMemo(() => {
    const keys = new Set<string>([getPeriodKey()]);
    transactions.forEach((t) => {
      if (t.periodKey) keys.add(t.periodKey);
    });
    return Array.from(keys).sort().reverse();
  }, [transactions]);

  const filteredBalances = useMemo(() => {
    if (selectedWarehouse === 'ALL') return balances;
    return balances.filter((b) => b.warehouseCode === selectedWarehouse);
  }, [balances, selectedWarehouse]);

  const kpi = useMemo(() => {
    const totalSkus = new Set(filteredBalances.map((b) => b.partId)).size || parts.length;
    let totalOnHand = 0;
    let totalValue = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    filteredBalances.forEach((b) => {
      totalOnHand += Number(b.onHand || 0);
      totalValue += Number(b.onHand || 0) * Number(b.unitPrice || 0);
      if (b.onHand <= 0) {
        outOfStockCount += 1;
      } else if (b.onHand <= (b.minStock || 0)) {
        lowStockCount += 1;
      }
    });

    const periodTx = transactions.filter(
      (t) =>
        t.periodKey === selectedPeriod &&
        (selectedWarehouse === 'ALL' || t.warehouseCode === selectedWarehouse)
    );
    const monthIn = periodTx
      .filter((t) => t.txType === 'IN' || t.txType === 'ADJUST_IN')
      .reduce((s, t) => s + Number(t.qty || 0), 0);
    const monthOut = periodTx
      .filter((t) => t.txType === 'OUT' || t.txType === 'ADJUST_OUT')
      .reduce((s, t) => s + Number(t.qty || 0), 0);

    return {
      totalSkus,
      totalOnHand,
      totalValue,
      lowStockCount,
      outOfStockCount,
      monthIn,
      monthOut,
    };
  }, [filteredBalances, parts.length, transactions, selectedPeriod, selectedWarehouse]);

  // Monthly In vs Out chart data (last 6 months or active periods)
  const monthlyChartData = useMemo(() => {
    const map = new Map<string, { period: string; label: string; inQty: number; outQty: number }>();
    transactions.forEach((t) => {
      if (selectedWarehouse !== 'ALL' && t.warehouseCode !== selectedWarehouse) return;
      const p = t.periodKey;
      const entry = map.get(p) || {
        period: p,
        label: formatPeriodLabel(p, settings.dateCalendar),
        inQty: 0,
        outQty: 0,
      };
      if (t.txType === 'IN' || t.txType === 'ADJUST_IN') entry.inQty += Number(t.qty || 0);
      if (t.txType === 'OUT' || t.txType === 'ADJUST_OUT') entry.outQty += Number(t.qty || 0);
      map.set(p, entry);
    });
    if (!map.has(selectedPeriod)) {
      map.set(selectedPeriod, {
        period: selectedPeriod,
        label: formatPeriodLabel(selectedPeriod, settings.dateCalendar),
        inQty: 0,
        outQty: 0,
      });
    }
    return Array.from(map.values())
      .sort((a, b) => a.period.localeCompare(b.period))
      .slice(-6);
  }, [transactions, selectedWarehouse, selectedPeriod, settings.dateCalendar]);

  // Category proportion chart
  const categoryChartData = useMemo(() => {
    const map = new Map<string, { name: string; count: number; value: number }>();
    filteredBalances.forEach((b) => {
      const cat = b.categoryName || 'ไม่ระบุหมวดหมู่';
      const cur = map.get(cat) || { name: cat, count: 0, value: 0 };
      cur.count += 1;
      cur.value += Number(b.onHand || 0) * Number(b.unitPrice || 0);
      map.set(cat, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [filteredBalances]);

  // Top 10 Most Issued Parts
  const topIssuedParts = useMemo(() => {
    const map = new Map<string, { name: string; partCode: string; qty: number }>();
    transactions
      .filter(
        (t) =>
          t.txType === 'OUT' &&
          (selectedWarehouse === 'ALL' || t.warehouseCode === selectedWarehouse)
      )
      .forEach((t) => {
        const cur = map.get(t.partId) || {
          name: `${t.partCode} ${t.partName || ''}`.slice(0, 28),
          partCode: t.partCode,
          qty: 0,
        };
        cur.qty += Number(t.qty || 0);
        map.set(t.partId, cur);
      });
    return Array.from(map.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 10);
  }, [transactions, selectedWarehouse]);

  const lowStockList = useMemo(() => {
    return filteredBalances
      .filter((b) => b.onHand <= (b.minStock || 0))
      .sort((a, b) => a.onHand - b.onHand)
      .slice(0, 12);
  }, [filteredBalances]);

  const recentMovements = useMemo(() => {
    return transactions
      .filter((t) => selectedWarehouse === 'ALL' || t.warehouseCode === selectedWarehouse)
      .slice(0, 10);
  }, [transactions, selectedWarehouse]);

  if (!dataLoading && parts.length === 0) {
    return (
      <div className="bg-white border border-[#E8E5F1] rounded-3xl p-8 sm:p-12 text-center max-w-2xl mx-auto mt-8">
        <div className="w-14 h-14 rounded-2xl bg-[#E9E2F5] text-[#5B468A] flex items-center justify-center mx-auto mb-4">
          <Database className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold text-[#333547] mb-2">
          ยังไม่มีข้อมูลอะไหล่ในคลัง Firestore
        </h2>
        <p className="text-sm text-[#666980] mb-6 leading-relaxed">
          สามารถนำเข้าทะเบียนอะไหล่เครื่องจักรตั้งต้นจำนวน 492 รายการจากฐานข้อมูลโรงงานเข้าสู่ระบบ Firestore ได้ทันที
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {canMutateStock ? (
            <button
              type="button"
              onClick={triggerSeed492}
              className="px-5 py-2.5 rounded-xl bg-[#333547] text-white text-sm font-medium hover:bg-[#464961] transition-colors"
            >
              นำเข้าทะเบียนอะไหล่ 492 รายการ
            </button>
          ) : (
            <p className="text-xs text-[#943B52]">
              กรุณาติดต่อ Admin เพื่อนำเข้าข้อมูลเริ่มต้น หรือสลับสิทธิ์เป็นผู้ดูแลระบบ
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Toolbar: Filters + Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            className="h-10 px-3.5 rounded-xl border border-[#E8E5F1] bg-white text-sm text-[#333547] focus:outline-none focus:border-[#5B468A]"
          >
            {periodOptions.map((p) => (
              <option key={p} value={p}>
                งวด {formatPeriodLabel(p, settings.dateCalendar)}
              </option>
            ))}
          </select>

          <select
            value={selectedWarehouse}
            onChange={(e) => setSelectedWarehouse(e.target.value)}
            className="h-10 px-3.5 rounded-xl border border-[#E8E5F1] bg-white text-sm text-[#333547] focus:outline-none focus:border-[#5B468A]"
          >
            <option value="ALL">ทุกคลังสินค้า</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.code}>
                คลัง {w.code} · {w.name}
              </option>
            ))}
          </select>
        </div>

        {(canCreateReceipt || canCreateIssue || canCreatePart) && (
          <div className="flex flex-wrap items-center gap-2">
            {canCreateReceipt && (
              <button
                type="button"
                onClick={() => onNavigate('receipts')}
                className="h-10 px-4 rounded-xl bg-[#DDEFE8] text-[#1F6B52] border border-[#C6E2D7] text-xs font-semibold hover:bg-[#CEE6DC] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                รับเข้าสินค้า
              </button>
            )}
            {canCreateIssue && (
              <button
                type="button"
                onClick={() => onNavigate('issues')}
                className="h-10 px-4 rounded-xl bg-[#DFEAF5] text-[#2B5B84] border border-[#C7DAEC] text-xs font-semibold hover:bg-[#D0E1F1] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ArrowUpFromLine className="w-3.5 h-3.5" />
                เบิกออกอะไหล่
              </button>
            )}
            {canCreatePart && (
              <button
                type="button"
                onClick={() => onNavigate('parts')}
                className="h-10 px-4 rounded-xl bg-[#333547] text-white text-xs font-semibold hover:bg-[#464961] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                เพิ่มอะไหล่
              </button>
            )}
          </div>
        )}
      </div>

      {/* 6 Luxury Pastel KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-[#E9E2F5]/75 border border-[#DDD3EE] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[#5B468A]">จำนวนรายการอะไหล่</span>
            <Package className="w-4 h-4 text-[#5B468A]" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#333547]">
            {kpi.totalSkus.toLocaleString()}
          </div>
          <div className="text-xs text-[#666980] mt-1">รายการในทะเบียนคลัง</div>
        </div>

        <div className="bg-[#DDEFE8]/75 border border-[#C8E4D8] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[#1F6B52]">ยอดคงเหลือรวม</span>
            <PackageCheck className="w-4 h-4 text-[#1F6B52]" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#333547]">
            {formatQty(kpi.totalOnHand)}
          </div>
          <div className="text-xs text-[#666980] mt-1">หน่วยคงเหลือทั้งหมด</div>
        </div>

        <div className="bg-[#DFEAF5]/75 border border-[#C9DCEF] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[#2B5B84]">มูลค่าสต๊อกรวม</span>
            <TrendingUp className="w-4 h-4 text-[#2B5B84]" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#333547] truncate">
            {formatCurrency(kpi.totalValue)}
          </div>
          <div className="text-xs text-[#666980] mt-1">ประเมินตามราคาต่อหน่วย</div>
        </div>

        <div className="bg-[#FBF1DF]/85 border border-[#EFE0C1] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[#8A5A19]">สินค้าใกล้หมด</span>
            <AlertTriangle className="w-4 h-4 text-[#8A5A19]" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#8A5A19]">
            {kpi.lowStockCount.toLocaleString()}
          </div>
          <div className="text-xs text-[#666980] mt-1">ต่ำกว่าจุดสั่งซื้อขั้นต่ำ</div>
        </div>

        <div className="bg-[#F7E4E9]/85 border border-[#ECCAD4] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[#943B52]">สินค้าหมดสต๊อก</span>
            <PackageX className="w-4 h-4 text-[#943B52]" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#943B52]">
            {kpi.outOfStockCount.toLocaleString()}
          </div>
          <div className="text-xs text-[#666980] mt-1">ต้องจัดซื้อเติมเร่งด่วน</div>
        </div>

        <div className="bg-white border border-[#E8E5F1] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[#666980]">รับเข้า / เบิกออกงวดนี้</span>
            <ArrowLeftRightMini />
          </div>
          <div className="flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-lg font-bold text-[#1F6B52]">+{formatQty(kpi.monthIn)}</span>
            <span className="text-[#666980]">/</span>
            <span className="text-lg font-bold text-[#943B52]">-{formatQty(kpi.monthOut)}</span>
          </div>
          <div className="text-xs text-[#666980] mt-1">
            {formatPeriodLabel(selectedPeriod, settings.dateCalendar)}
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Monthly In vs Out */}
        <div className="lg:col-span-7 bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#333547]">
                กราฟรับเข้า - เบิกออกประจำเดือน
              </h2>
              <p className="text-xs text-[#666980]">
                เปรียบเทียบปริมาณการเคลื่อนไหวสต๊อกรายเดือน
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFEDF5" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#666980' }} />
                <YAxis tick={{ fontSize: 12, fill: '#666980' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E8E5F1',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="inQty" name="รับเข้า / ปรับเพิ่ม" fill="#68B59B" radius={[6, 6, 0, 0]} />
                <Bar dataKey="outQty" name="เบิกออก / ปรับลด" fill="#8C7AB8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category Breakdown */}
        <div className="lg:col-span-5 bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#333547]">
              สัดส่วนอะไหล่ตามหมวดหมู่
            </h2>
            <p className="text-xs text-[#666980]">จำนวนรายการในแต่ละกลุ่มอะไหล่</p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryChartData}
                  dataKey="count"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={84}
                  paddingAngle={2}
                >
                  {categoryChartData.map((_, idx) => (
                    <Cell
                      key={idx}
                      fill={PASTEL_CHART_COLORS[idx % PASTEL_CHART_COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E8E5F1',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1.5 max-h-28 overflow-y-auto">
            {categoryChartData.map((c, idx) => (
              <div key={c.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: PASTEL_CHART_COLORS[idx % PASTEL_CHART_COLORS.length] }}
                  />
                  <span className="truncate text-[#333547]">{c.name}</span>
                </div>
                <span className="font-mono tabular-nums text-[#666980] shrink-0">
                  {c.count} รายการ
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top 10 Issued + Low Stock Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Top 10 Issued */}
        <div className="lg:col-span-5 bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#333547]">
              Top 10 สินค้าเบิกออกสูงสุด
            </h2>
            <p className="text-xs text-[#666980]">จัดอันดับตามจำนวนหน่วยที่เบิกใช้จริง</p>
          </div>
          {topIssuedParts.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center text-center text-xs text-[#666980] border border-dashed border-[#E8E5F1] rounded-xl p-6">
              ยังไม่มีรายการเบิกออกในระบบ เมื่อมีการเบิกอะไหล่อันดับจะแสดงที่นี่
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topIssuedParts}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFEDF5" />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#666980' }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={130}
                    tick={{ fontSize: 11, fill: '#333547' }}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E8E5F1',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="qty" name="จำนวนเบิก" fill="#6495C6" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Low Stock Alert Table */}
        <div className="lg:col-span-7 bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#333547]">
                รายการอะไหล่ใกล้หมด / หมดสต๊อก
              </h2>
              <p className="text-xs text-[#666980]">
                แสดงรายการที่ยอดคงเหลือต่ำกว่าหรือเท่ากับจำนวนขั้นต่ำ
              </p>
            </div>
            {canAccessRoute(userProfile, 'parts') && (
              <button
                type="button"
                onClick={() => onNavigate('parts')}
                className="text-xs font-medium text-[#5B468A] hover:underline whitespace-nowrap"
              >
                ดูทั้งหมด
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8E5F1] text-xs font-medium text-[#666980]">
                  <th className="py-2.5 pr-3">รหัสสินค้า</th>
                  <th className="py-2.5 px-3">ชื่ออะไหล่</th>
                  <th className="py-2.5 px-3 text-right">คงเหลือ</th>
                  <th className="py-2.5 px-3 text-right">ขั้นต่ำ</th>
                  <th className="py-2.5 pl-3 text-right">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E5F1] text-sm">
                {lowStockList.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-[#666980]">
                      สต๊อกทุกรายการอยู่ในเกณฑ์ปกติ
                    </td>
                  </tr>
                ) : (
                  lowStockList.map((item) => (
                    <tr key={item.id} className="hover:bg-[#F8F7FC] transition-colors">
                      <td className="py-2.5 pr-3 font-mono text-xs text-[#5B468A] whitespace-nowrap">
                        {item.partCode}
                      </td>
                      <td className="py-2.5 px-3 max-w-[240px] truncate text-[#333547]">
                        {item.partName}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                        {formatQty(item.onHand)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#666980]">
                        {formatQty(item.minStock)}
                      </td>
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap text-xs font-semibold">
                        {item.onHand <= 0 ? (
                          <span className="text-[#943B52]">สินค้าหมด</span>
                        ) : (
                          <span className="text-[#8A5A19]">ใกล้หมด</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Stock Movements */}
      <div className="bg-white border border-[#E8E5F1] rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-[#333547]">
              ความเคลื่อนไหวสต๊อกล่าสุด
            </h2>
            <p className="text-xs text-[#666980]">
              บันทึกจาก Stock Transaction Ledger แบบเรียลไทม์
            </p>
          </div>
          {canAccessRoute(userProfile, 'reports') && (
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-[#5B468A] hover:underline"
            >
              เปิดรายงานเต็ม
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E8E5F1] text-xs font-medium text-[#666980]">
                <th className="py-2.5 pr-3">วันเวลา</th>
                <th className="py-2.5 px-3">เลขที่เอกสาร</th>
                <th className="py-2.5 px-3">ประเภท</th>
                <th className="py-2.5 px-3">อะไหล่</th>
                <th className="py-2.5 px-3">คลัง/จุดเก็บ</th>
                <th className="py-2.5 px-3 text-right">จำนวน</th>
                <th className="py-2.5 pl-3 text-right">คงเหลือหลังทำรายการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E5F1] text-sm">
              {recentMovements.map((tx) => (
                <tr key={tx.id} className="hover:bg-[#F8F7FC]">
                  <td className="py-2.5 pr-3 text-xs text-[#666980] whitespace-nowrap">
                    {formatDateTime(tx.createdAt, settings.dateCalendar)}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-xs text-[#333547] whitespace-nowrap">
                    {tx.docNo}
                  </td>
                  <td className="py-2.5 px-3 text-xs font-semibold whitespace-nowrap">
                    <TxTypeText type={tx.txType} />
                  </td>
                  <td className="py-2.5 px-3 max-w-[240px] truncate">
                    <span className="font-mono text-xs text-[#5B468A] mr-1.5">{tx.partCode}</span>
                    {tx.partName}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-xs text-[#666980] whitespace-nowrap">
                    {tx.warehouseCode} / {tx.locationCode}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                    {formatQty(tx.qty)}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-[#333547]">
                    {formatQty(tx.balanceAfter)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const ArrowLeftRightMini = () => (
  <svg className="w-4 h-4 text-[#666980]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M7 16V4m0 0L3 8m4-4l4 4M17 8v12m0 0l4-4m-4 4l-4-4" />
  </svg>
);

export const TxTypeText: React.FC<{ type: string }> = ({ type }) => {
  switch (type) {
    case 'IN':
      return <span className="text-[#1F6B52]">รับเข้า (IN)</span>;
    case 'OUT':
      return <span className="text-[#943B52]">เบิกออก (OUT)</span>;
    case 'ADJUST_IN':
      return <span className="text-[#2B5B84]">ปรับเพิ่ม (+ADJ)</span>;
    case 'ADJUST_OUT':
      return <span className="text-[#8A5A19]">ปรับลด (-ADJ)</span>;
    case 'TRANSFER_IN':
      return <span className="text-[#1F6B52]">รับโอน (TR-IN)</span>;
    case 'TRANSFER_OUT':
      return <span className="text-[#5B468A]">โอนออก (TR-OUT)</span>;
    default:
      return <span className="text-[#666980]">ยอดยกมา (OPEN)</span>;
  }
};
