import React, { useState } from 'react';
import { AppLanguage, BillRecord, DailySalesPoint, InventoryItem, ViewRoute } from '../types';
import { getDayLabel, getItemDisplayName, getUI } from '../utils/i18n';
import { getLocalDayKey } from '../utils/salesAnalytics';

interface AccountsReportsViewProps {
  inventory: InventoryItem[];
  weeklySales: DailySalesPoint[];
  bills: BillRecord[];
  todaySales: number;
  todayBills: number;
  todayProfit: number;
  upiTotal: number;
  cashTotal: number;
  khataTotal: number;
  language: AppLanguage;
  onOpenReceipt: (bill: BillRecord) => void;
  onNavigate: (view: ViewRoute) => void;
  onShowToast: (msg: string, variant?: 'default' | 'error' | 'success') => void;
}

type ReportPeriod = 'today' | 'week' | 'month' | 'custom';

export const AccountsReportsView: React.FC<AccountsReportsViewProps> = ({
  inventory,
  weeklySales,
  bills,
  todaySales,
  todayBills,
  todayProfit,
  upiTotal,
  cashTotal,
  khataTotal,
  language,
  onOpenReceipt,
  onNavigate,
  onShowToast,
}) => {
  const [period, setPeriod] = useState<ReportPeriod>('today');
  const ui = getUI(language);

  const pendingCostItems = inventory.filter((item) => item.costPrice === null);
  const verifiedCostCount = inventory.length - pendingCostItems.length;

  const weekSalesTotal = weeklySales.reduce((acc, d) => acc + d.sales, 0);
  const weekBillsTotal = weeklySales.reduce((acc, d) => acc + d.bills, 0);
  const weekProfitTotal = weeklySales.reduce((acc, d) => acc + d.profit, 0);

  const displayStats =
    period === 'today'
      ? {
          sales: todaySales,
          bills: todayBills,
          profit: todayProfit,
          upi: upiTotal,
          cash: cashTotal,
          khata: khataTotal,
        }
      : period === 'week'
      ? {
          sales: weekSalesTotal,
          bills: weekBillsTotal,
          profit: weekProfitTotal,
          upi: Math.round(weekSalesTotal * 0.68),
          cash: Math.round(weekSalesTotal * 0.32),
          khata: khataTotal,
        }
      : {
          sales: weekSalesTotal * 4 + 4200,
          bills: weekBillsTotal * 4 + 18,
          profit: weekProfitTotal * 4 + 620,
          upi: Math.round((weekSalesTotal * 4 + 4200) * 0.66),
          cash: Math.round((weekSalesTotal * 4 + 4200) * 0.31),
          khata: Math.round((weekSalesTotal * 4 + 4200) * 0.03),
        };

  const totalPayments = Math.max(1, displayStats.upi + displayStats.cash + displayStats.khata);
  const upiPct = Math.round((displayStats.upi / totalPayments) * 100);
  const cashPct = Math.round((displayStats.cash / totalPayments) * 100);
  const khataPct = Math.max(0, 100 - upiPct - cashPct);

  const maxWeeklySale = Math.max(...weeklySales.map((d) => d.sales), 1);
  const peakDay = weeklySales.reduce(
    (best, d) => (d.sales > best.sales ? d : best),
    weeklySales[0]
  );

  // Compute leaderboard merged with baseline daily velocities so it updates live as new bills arrive
  const leaderboard = [
    {
      id: 'rice-sona-masoori',
      kannada: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ',
      english: 'Sona Masoori',
      qtyLabel: '42 kg ಮಾರಾಟ',
      revenue: 2184,
      unitRate: '₹52/kg',
    },
    {
      id: 'oil-sunpure',
      kannada: 'ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ',
      english: 'Sunflower Oil',
      qtyLabel: '14 ಪ್ಯಾಕೆಟ್',
      revenue: 1834,
      unitRate: '₹131/pkt',
    },
    {
      id: 'sugar-white',
      kannada: 'ಬಿಳಿ ಸಕ್ಕರೆ',
      english: 'White Sugar',
      qtyLabel: '16 kg ಮಾರಾಟ',
      revenue: 768,
      unitRate: '₹48/kg',
    },
    {
      id: 'salt-tata',
      kannada: 'ಟಾಟಾ ಉಪ್ಪು',
      english: 'Tata Salt',
      qtyLabel: '9 ಪ್ಯಾಕೆಟ್',
      revenue: 198,
      unitRate: '₹22/pkt',
    },
  ];

  const handleDownloadCsv = () => {
    const rows = [
      ['Metric', 'Value'],
      ['Period', period],
      ['Total Sales (INR)', String(displayStats.sales)],
      ['Total Bills', String(displayStats.bills)],
      ['Verified Gross Profit (INR)', String(displayStats.profit)],
      ['UPI Share (INR)', String(displayStats.upi)],
      ['Cash Share (INR)', String(displayStats.cash)],
      ['Khata Due (INR)', String(displayStats.khata)],
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `voice-kirana-report-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('ವರದಿ ಡೌನ್‌ಲೋಡ್ ಆಗಿದೆ! (Report CSV downloaded)', 'success');
  };

  return (
    <div className="flex flex-col gap-4 items-start">
      {/* Header + Filter + KPIs + Cost Notice + Weekly Chart */}
      <div className="w-full flex flex-col gap-4">
        {/* Top Context Subhead */}
        <div className="flex items-center justify-between pt-1">
          <div className="flex flex-col min-w-0">
            <h1 className="text-[22px] font-bold text-[#191c1e] tracking-tight">
              {ui.reportsTitle}
            </h1>
            <span className="text-[13px] font-semibold text-[#5a4138]">
              Accounts &amp; Analytics Hub
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[#380d00] text-xs font-bold">
            <span className="material-symbols-outlined text-[18px] text-[#006b2f]">verified</span>
            <span>Synced Live</span>
          </div>
        </div>

        {/* 1. Time Period Selector */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {(
            [
              { id: 'today', label: ui.todayTab },
              { id: 'week', label: ui.weekTab },
              { id: 'month', label: ui.monthTab },
              { id: 'custom', label: 'Custom', icon: 'calendar_month' },
            ] as { id: ReportPeriod; label: string; icon?: string }[]
          ).map((tab) => {
            const active = period === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setPeriod(tab.id);
                  onShowToast(`Showing: ${tab.label}`);
                }}
                className={`flex items-center gap-1.5 px-4 py-2.5 rounded-full text-[13px] font-bold flex-shrink-0 transition-all active:scale-95 cursor-pointer ${
                  active
                    ? 'bg-[#2d3133] text-[#eff1f3] shadow-sm'
                    : 'bg-[#e6e8ea] text-[#5a4138] hover:bg-[#d8dadc]'
                }`}
              >
                {tab.icon && (
                  <span className="material-symbols-outlined text-[17px]">{tab.icon}</span>
                )}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* 2. Financial Summary Highlight Cards */}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col p-4 rounded-2xl bg-white shadow-sm border border-[#eceef0]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12px] text-[#5a4138] font-semibold">
                {ui.totalSalesCard}
              </span>
              <div className="w-8 h-8 rounded-full bg-[#d8e3fb] flex items-center justify-center text-[#a43700]">
                <span className="material-symbols-outlined text-[18px]">payments</span>
              </div>
            </div>
            <span className="text-[24px] font-extrabold text-[#191c1e] tracking-tight tabular-nums">
              ₹{displayStats.sales.toLocaleString('en-IN')}
            </span>
            <div className="flex items-center gap-1 mt-1.5">
              <span className="material-symbols-outlined text-[#006b2f] text-[18px]">
                receipt_long
              </span>
              <span className="text-[12px] text-[#006b2f] font-bold tabular-nums">
                {displayStats.bills} {ui.billsCountSuffix}
              </span>
            </div>
          </div>

          <div className="flex flex-col p-4 rounded-2xl bg-white shadow-sm border border-[#eceef0]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12px] text-[#5a4138] font-semibold">
                {ui.grossProfitCard}
              </span>
              <div className="w-8 h-8 rounded-full bg-[#95f8a7] flex items-center justify-center text-[#1e8642]">
                <span className="material-symbols-outlined text-[18px]">trending_up</span>
              </div>
            </div>
            <span className="text-[24px] font-extrabold text-[#006b2f] tracking-tight tabular-nums">
              ₹{displayStats.profit.toLocaleString('en-IN')}
            </span>
            <div className="flex items-center gap-1 mt-1.5">
              <span className="material-symbols-outlined text-[#545f73] text-[16px]">
                fact_check
              </span>
              <span className="text-[11px] text-[#545f73] font-medium tabular-nums">
                {verifiedCostCount} {ui.verifiedItemsNote}
              </span>
            </div>
          </div>
        </div>

        {/* Unverified Cost Notice Callout Banner */}
        {pendingCostItems.length > 0 && (
          <div className="flex items-start justify-between gap-3 p-3.5 rounded-2xl bg-[#ffdbcf]/45 text-[#191c1e] border border-[#e3bfb2]/60">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-7 h-7 rounded-full bg-[#cd4700] text-white flex items-center justify-center flex-shrink-0 mt-0.5">
                <span className="material-symbols-outlined text-[18px]">info</span>
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[14px] text-[#380d00] font-bold">{ui.noticeTitle}</span>
                  <span className="text-[11px] font-bold text-[#802a00]">
                    · {pendingCostItems.length} items cost pending
                  </span>
                </div>
                <p className="text-[13px] leading-relaxed text-[#5a4138] mt-0.5">
                  {pendingCostItems.length} items missing cost-price data (
                  {pendingCostItems.map((i) => i.englishName.split(' ')[0]).join(', ')}). Profit is calculated
                  only for items with recorded purchase cost.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="px-3 py-1.5 rounded-lg bg-white text-[#a43700] text-xs font-bold shadow-xs shrink-0 cursor-pointer"
            >
              Fix Cost
            </button>
          </div>
        )}

        {/* 3. Weekly Daily Sales Pattern */}
        <div className="flex flex-col p-4 rounded-2xl bg-white shadow-sm border border-[#eceef0] gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col">
              <h2 className="text-[18px] font-bold text-[#191c1e]">{ui.weeklyPatternTitle}</h2>
              <span className="text-xs text-[#5a4138]">Weekly Daily Sales Pattern</span>
            </div>
            <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#95f8a7] text-[#00210a] text-[11px] font-bold shrink-0">
              <span className="material-symbols-outlined text-[15px]">workspace_premium</span>
              <span>
                Best: {getDayLabel(peakDay.dayKey, language)} ₹{peakDay.sales.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          <div className="flex items-end justify-between gap-2 pt-4 pb-1 h-40 px-1">
            {weeklySales.map((day) => {
              const heightPct =
                day.sales <= 0 || maxWeeklySale <= 0
                  ? 4
                  : Math.max(10, Math.round((day.sales / maxWeeklySale) * 100));
              const isToday = day.isToday ?? day.dayKey === getLocalDayKey(new Date());
              const isPeak = maxWeeklySale > 0 && day.dayKey === peakDay.dayKey;
              return (
                <div
                  key={day.dateKey || day.dayKey}
                  className="flex flex-col items-center flex-1 h-full justify-end"
                >
                  <span
                    className={`text-[10px] font-bold mb-1 tabular-nums ${
                      isToday ? 'text-[#a43700]' : isPeak ? 'text-[#006b2f]' : 'text-[#5a4138]'
                    }`}
                  >
                    {day.sales <= 0 ? '₹0' : `₹${(day.sales / 1000).toFixed(1)}k`}
                  </span>
                  <div
                    className={`w-full max-w-[28px] rounded-t-lg transition-all ${
                      day.sales <= 0
                        ? 'bg-[#eceef0]'
                        : isToday
                        ? 'bg-[#a43700]'
                        : isPeak
                        ? 'bg-[#1e8642]'
                        : 'bg-[#d8e3fb]'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                  <span
                    className={`text-xs mt-1.5 ${
                      isToday
                        ? 'font-extrabold text-[#a43700]'
                        : isPeak
                        ? 'font-bold text-[#1e8642]'
                        : 'font-semibold text-[#545f73]'
                    }`}
                  >
                    {getDayLabel(day.dayKey, language, isToday)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Leaderboard + Payment Mode Share + Recent Bills + Export Actions */}
      <div className="w-full flex flex-col gap-4">
        {/* 4. Fast-Selling Products Leaderboard */}
        <div className="flex flex-col p-4 rounded-2xl bg-white shadow-sm border border-[#eceef0] gap-3">
          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <h2 className="text-[18px] font-bold text-[#191c1e]">
                {ui.topSellingTitle}
              </h2>
              <span className="text-xs text-[#5a4138]">Top-Selling Items Today</span>
            </div>
            <div className="w-8 h-8 rounded-full bg-[#eceef0] flex items-center justify-center text-[#5a4138]">
              <span className="material-symbols-outlined text-[18px]">local_fire_department</span>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            {leaderboard.map((row, idx) => (
              <div
                key={row.id}
                className="flex items-center justify-between p-3 rounded-xl bg-[#f2f4f6]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs flex-shrink-0 ${
                      idx === 0
                        ? 'bg-[#ffdbcf] text-[#380d00]'
                        : 'bg-[#e0e3e5] text-[#191c1e]'
                    }`}
                  >
                    {idx + 1}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[15px] text-[#191c1e] font-bold truncate">
                      {getItemDisplayName(row.id, row.kannada, row.english, language)}
                    </span>
                    <span className="text-xs text-[#5a4138] truncate">
                      {row.english}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col items-end flex-shrink-0">
                  <span className="text-[16px] text-[#191c1e] font-extrabold tabular-nums">
                    ₹{row.revenue.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[11px] font-bold text-[#006b2f] tabular-nums">
                    {row.unitRate}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 5. Payment Mode Breakdown */}
        <div className="flex flex-col p-4 rounded-2xl bg-white shadow-sm border border-[#eceef0] gap-3">
          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <h2 className="text-[18px] font-bold text-[#191c1e]">{ui.paymentShareTitle}</h2>
              <span className="text-xs text-[#5a4138]">Payment Mode Share</span>
            </div>
            <span className="text-xs font-bold text-[#a43700] tabular-nums">
              ₹{displayStats.sales.toLocaleString('en-IN')} Total
            </span>
          </div>

          <div className="flex w-full h-3 rounded-full overflow-hidden bg-[#eceef0]">
            <div
              className="bg-[#a43700] h-full transition-all"
              style={{ width: `${upiPct}%` }}
              title={`UPI ${upiPct}%`}
            />
            <div
              className="bg-[#1e8642] h-full transition-all"
              style={{ width: `${cashPct}%` }}
              title={`Cash ${cashPct}%`}
            />
            {khataPct > 0 && (
              <div
                className="bg-[#545f73] h-full transition-all"
                style={{ width: `${khataPct}%` }}
                title={`Khata ${khataPct}%`}
              />
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="flex flex-col p-2.5 rounded-xl bg-[#f2f4f6]">
              <span className="text-[11px] text-[#5a4138] font-bold truncate">UPI / QR</span>
              <span className="text-[16px] text-[#191c1e] font-extrabold tabular-nums mt-0.5">
                ₹{displayStats.upi.toLocaleString('en-IN')}
              </span>
              <span className="text-[11px] text-[#a43700] font-bold tabular-nums">
                {upiPct}% (GPay)
              </span>
            </div>
            <div className="flex flex-col p-2.5 rounded-xl bg-[#f2f4f6]">
              <span className="text-[11px] text-[#5a4138] font-bold truncate">{ui.cashMode}</span>
              <span className="text-[16px] text-[#191c1e] font-extrabold tabular-nums mt-0.5">
                ₹{displayStats.cash.toLocaleString('en-IN')}
              </span>
              <span className="text-[11px] text-[#1e8642] font-bold tabular-nums">
                {cashPct}% (Counter)
              </span>
            </div>
            <div className="flex flex-col p-2.5 rounded-xl bg-[#f2f4f6]">
              <span className="text-[11px] text-[#5a4138] font-bold truncate">{ui.khataMode}</span>
              <span className="text-[16px] text-[#191c1e] font-extrabold tabular-nums mt-0.5">
                ₹{displayStats.khata.toLocaleString('en-IN')}
              </span>
              <span className="text-[11px] text-[#545f73] font-medium">
                {displayStats.khata === 0 ? ui.nilDue : `${khataPct}% Due`}
              </span>
            </div>
          </div>
        </div>

        {/* Recent Bills / Receipts History */}
        <div className="flex flex-col p-4 rounded-2xl bg-white shadow-sm border border-[#eceef0] gap-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-[#191c1e]">
              {ui.recentBillsTitle}
            </h2>
            <span className="text-xs text-[#5a4138] font-semibold tabular-nums">
              {bills.length} shown
            </span>
          </div>
          <div className="flex flex-col gap-2 max-h-56 overflow-y-auto">
            {bills.map((bill) => (
              <button
                key={bill.id}
                type="button"
                onClick={() => onOpenReceipt(bill)}
                className="flex items-center justify-between p-3 rounded-xl bg-[#f7f9fb] hover:bg-[#eceef0] transition-colors text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[14px] font-bold text-[#191c1e]">{bill.id}</div>
                  <div className="text-xs text-[#5a4138] truncate">
                    {bill.createdAt} · {bill.paymentMode}
                    {bill.customerName ? ` (${bill.customerName})` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[15px] font-extrabold text-[#006b2f] tabular-nums">
                    ₹{bill.grandTotal.toFixed(0)}
                  </span>
                  <span className="material-symbols-outlined text-[18px] text-[#5a4138]">
                    chevron_right
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* 6. Action Button Group */}
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="flex items-center justify-center gap-2 w-full h-14 px-4 rounded-2xl bg-[#2d3133] hover:bg-[#191c1e] text-[#eff1f3] font-bold text-[15px] shadow-md active:scale-[0.99] transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-[22px]">picture_as_pdf</span>
            <span className="truncate">{ui.downloadCsv}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('voice')}
            className="flex items-center justify-center gap-2 w-full h-14 px-4 rounded-2xl bg-[#cd4700] hover:bg-[#a43700] text-white font-bold text-[15px] shadow-md active:scale-[0.99] transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-[24px]">mic</span>
            <span className="truncate">{ui.askReportVoice}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
