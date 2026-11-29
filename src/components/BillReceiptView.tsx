import React, { useState } from 'react';
import { AppLanguage, BillRecord, StoreProfile } from '../types';
import { getItemDisplayName, getUI } from '../utils/i18n';

interface BillReceiptViewProps {
  bill: BillRecord;
  profile: StoreProfile;
  language: AppLanguage;
  wasUpdated?: boolean;
  onAddExtraItemsToBill: (bill: BillRecord) => void;
  onCreateNextBill: () => void;
  onShowToast: (msg: string, variant?: 'default' | 'error' | 'success') => void;
}

export const BillReceiptView: React.FC<BillReceiptViewProps> = ({
  bill,
  profile,
  language,
  wasUpdated = false,
  onAddExtraItemsToBill,
  onCreateNextBill,
  onShowToast,
}) => {
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const ui = getUI(language);

  const handleWhatsAppShare = async () => {
    const lines = [
      `*${profile.storeNameEnglish.toUpperCase()} (${profile.storeNameLocal})*`,
      `Bill No: ${bill.id} | ${bill.createdAt}`,
      `--------------------------------`,
      ...bill.items.map(
        (it, idx) =>
          `${idx + 1}. ${it.englishName} (${it.quantity} ${it.unit} x ₹${it.rate}) = ₹${it.total.toFixed(2)}`
      ),
      `--------------------------------`,
      `Grand Total: *₹${bill.grandTotal.toFixed(2)}* (${bill.paymentMode})`,
      `${ui.thankYou} Thank you!`,
    ];
    const message = lines.join('\n');

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Receipt ${bill.id}`,
          text: message,
        });
        onShowToast('WhatsApp ಮೂಲಕ ರವಾನಿಸಲಾಗಿದೆ! (Shared Receipt)', 'success');
        return;
      } catch {
        // User cancelled or unsupported; fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(message);
      onShowToast('ರಶೀದಿ ವಿವರ ಕಾಪಿ ಆಗಿದೆ — WhatsApp ನಲ್ಲಿ ಪೇಸ್ಟ್ ಮಾಡಿ! (Copied for WhatsApp)', 'success');
    } catch {
      onShowToast('ರಶೀದಿ ಸಿದ್ಧವಾಗಿದೆ (Receipt ready to share)', 'success');
    }
  };

  const handlePrint = () => {
    onShowToast('ಪ್ರಿಂಟರ್ ಸಿದ್ಧವಾಗಿದೆ... (Printing Receipt)');
    setTimeout(() => {
      window.print();
    }, 200);
  };

  return (
    <div className="flex flex-col w-full pb-4">
      {/* Status Feedback Banner */}
      {!bannerDismissed && (
        <div className="no-print w-full bg-[#006b2f] text-white rounded-2xl p-4 shadow-sm mb-4 flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-[#1e8642] flex items-center justify-center shrink-0 mt-0.5">
            <span className="material-symbols-outlined material-symbols-filled text-[24px] text-[#f7fff3]">
              check_circle
            </span>
          </div>
          <div className="flex flex-col min-w-0 flex-1">
            <div className="text-[16px] font-bold text-white leading-snug">
              {wasUpdated ? ui.billUpdatedBanner : ui.billConfirmedBanner}
            </div>
            <p className="text-[13px] text-white/90 mt-0.5 leading-normal">
              {wasUpdated
                ? 'Extra items merged & stock adjusted by net difference'
                : 'Stock deducted instantly in inventory'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Dismiss banner"
            onClick={() => setBannerDismissed(true)}
            className="text-white/80 hover:text-white p-1 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>
      )}

      {/* Thermal Paper Bill Receipt Container */}
      <div className="relative bg-white text-[#191c1e] rounded-2xl shadow-md overflow-hidden border border-[#eceef0]">
        {/* Top Decorative Serrated Edge */}
        <div className="w-full h-2.5 bg-[#f7f9fb] overflow-hidden opacity-90">
          <div
            className="w-full h-full bg-repeat-x"
            style={{
              backgroundImage: 'radial-gradient(circle, #f7f9fb 4px, transparent 5px)',
              backgroundSize: '12px 12px',
              backgroundPosition: '-6px -6px',
            }}
          />
        </div>

        <div className="p-4 flex flex-col gap-4">
          {/* Store Header Info */}
          <div className="text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-full bg-[#ffdbcf] flex items-center justify-center text-[#380d00] mb-1.5">
              <span className="material-symbols-outlined material-symbols-filled text-[28px]">
                storefront
              </span>
            </div>
            <h2 className="text-[22px] font-extrabold text-[#a43700] tracking-tight uppercase">
              {profile.storeNameEnglish}
            </h2>
            <p className="text-[18px] text-[#191c1e] font-bold">{profile.storeNameLocal}</p>
            {profile.address && (
              <p className="text-[13px] text-[#545f73] mt-1">{profile.address}</p>
            )}
            {profile.phone && (
              <p className="text-[13px] text-[#545f73]">
                Ph: <span className="font-semibold text-[#191c1e]">{profile.phone}</span>
              </p>
            )}
            {(profile.gstin || profile.fssai) && (
              <div className="flex flex-wrap items-center justify-center gap-2 mt-2 text-[11px] text-[#545f73]">
                {profile.gstin && (
                  <span>
                    GSTIN: <strong className="text-[#191c1e]">{profile.gstin}</strong>
                  </span>
                )}
                {profile.gstin && profile.fssai && <span aria-hidden="true">·</span>}
                {profile.fssai && (
                  <span>
                    FSSAI: <strong className="text-[#191c1e]">{profile.fssai}</strong>
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="w-full border-t-2 border-dashed border-[#e3bfb2]/70" />

          {/* Bill Metadata Grid */}
          <div className="grid grid-cols-2 gap-y-2 gap-x-3 bg-[#f2f4f6] p-3.5 rounded-xl text-left">
            <div>
              <span className="text-[11px] text-[#545f73] font-semibold block">
                {ui.billNoLabel}
              </span>
              <span className="text-[14px] text-[#191c1e] font-bold tabular-nums">{bill.id}</span>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-[#545f73] font-semibold block">
                {ui.dateTimeLabel}
              </span>
              <span className="text-[13px] text-[#191c1e] font-medium">{bill.createdAt}</span>
            </div>
            <div>
              <span className="text-[11px] text-[#545f73] font-semibold block">
                Cashier
              </span>
              <span className="text-[13px] text-[#191c1e] font-medium">{profile.ownerName}</span>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-[#545f73] font-semibold block">
                {ui.modeLabel}
              </span>
              <span className="inline-flex items-center gap-1 text-[13px] text-[#006b2f] font-bold">
                <span className="material-symbols-outlined material-symbols-filled text-[15px]">
                  {bill.paymentMode === 'UPI'
                    ? 'qr_code_2'
                    : bill.paymentMode === 'Cash'
                    ? 'payments'
                    : 'menu_book'}
                </span>
                {bill.paymentMode === 'UPI'
                  ? 'UPI (PhonePe)'
                  : bill.paymentMode === 'Cash'
                  ? ui.cashMode
                  : `${ui.khataMode} (${bill.customerName || 'Customer'})`}
              </span>
            </div>
          </div>

          <div className="w-full border-t-2 border-dashed border-[#e3bfb2]/70" />

          {/* Itemized Table */}
          <div className="flex flex-col gap-2">
            <div className="flex justify-between items-center text-xs font-bold text-[#545f73] uppercase px-1">
              <span>{ui.itemsCol}</span>
              <span>{ui.totalCol}</span>
            </div>

            {bill.items.map((item, idx) => (
              <div
                key={`${item.itemId}-${idx}`}
                className="flex items-start justify-between bg-[#eceef0]/55 p-3 rounded-xl"
              >
                <div className="flex flex-col min-w-0 pr-2">
                  <span className="text-[16px] text-[#191c1e] font-bold leading-tight">
                    {idx + 1}.{' '}
                    {getItemDisplayName(item.itemId, item.kannadaName, item.englishName, language)}
                  </span>
                  <span className="text-[13px] text-[#545f73]">{item.englishName}</span>
                  <span className="text-[13px] text-[#a43700] font-semibold mt-0.5 tabular-nums">
                    {item.quantity} {item.unit} × ₹{item.rate.toFixed(2)}
                  </span>
                </div>
                <span className="text-[18px] text-[#191c1e] font-bold shrink-0 self-center tabular-nums">
                  ₹ {item.total.toFixed(2)}
                </span>
              </div>
            ))}
          </div>

          <div className="w-full border-t-2 border-dashed border-[#e3bfb2]/70" />

          {/* Cost Breakdown */}
          <div className="flex flex-col gap-1.5 px-1">
            <div className="flex justify-between items-center text-[#545f73] text-[15px]">
              <span>
                {ui.itemsTotalLabel} ({bill.items.length} items)
              </span>
              <span className="font-semibold text-[#191c1e] tabular-nums">
                ₹ {bill.subtotal.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between items-center text-[#006b2f] text-[15px]">
              <span className="font-semibold">{ui.roundOffLabel}</span>
              <span className="font-bold tabular-nums">- ₹ {bill.discount.toFixed(2)}</span>
            </div>
          </div>

          {/* Grand Total Callout Box */}
          <div className="bg-[#ffdbcf]/45 p-4 rounded-xl flex items-center justify-between">
            <div>
              <span className="text-[13px] font-bold text-[#a43700] block leading-none">
                {ui.grandTotalLabel}
              </span>
              <span className="text-[18px] font-extrabold text-[#380d00] leading-tight">
                GRAND TOTAL
              </span>
            </div>
            <div className="text-right">
              <span className="text-[28px] text-[#a43700] font-extrabold tracking-tight tabular-nums">
                ₹ {bill.grandTotal.toFixed(2)}
              </span>
            </div>
          </div>

          {/* Payment Status Stamp */}
          <div className="bg-[#1e8642]/10 p-3 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined material-symbols-filled text-[#006b2f] text-[22px]">
                verified
              </span>
              <div className="flex flex-col">
                <span className="text-[13px] text-[#006b2f] font-bold leading-tight">
                  {bill.paymentMode === 'Khata' ? ui.khataStatus : ui.paidStatus}
                </span>
                <span className="text-[12px] text-[#545f73] tabular-nums">
                  {bill.paymentRef ? `UPI Ref: ${bill.paymentRef}` : `Mode: ${bill.paymentMode}`}
                </span>
              </div>
            </div>
            <span
              className={`font-bold text-xs px-2.5 py-1 rounded-full uppercase tracking-wider ${
                bill.paymentMode === 'Khata'
                  ? 'bg-[#d8e3fb] text-[#111c2d]'
                  : 'bg-[#006b2f] text-white'
              }`}
            >
              {bill.paymentMode === 'Khata' ? 'KHATA' : 'PAID'}
            </span>
          </div>

          <div className="text-center py-2 flex flex-col items-center justify-center">
            <p className="text-[17px] font-bold text-[#191c1e]">{ui.thankYou}</p>
            <p className="text-[13px] text-[#545f73] font-semibold">Thank You, Visit Again!</p>
          </div>
        </div>

        {/* Bottom Serrated Cut Metaphor */}
        <div className="w-full h-3 bg-[#f7f9fb] overflow-hidden opacity-90">
          <div
            className="w-full h-full bg-repeat-x"
            style={{
              backgroundImage: 'radial-gradient(circle, #f7f9fb 4px, transparent 5px)',
              backgroundSize: '12px 12px',
              backgroundPosition: '-6px 2px',
            }}
          />
        </div>
      </div>

      {/* Big Thumb-Friendly Action Buttons */}
      <div className="no-print flex flex-col gap-3 mt-5">
        <button
          type="button"
          onClick={handleWhatsAppShare}
          className="w-full min-h-[56px] py-3.5 px-4 bg-[#006b2f] hover:bg-[#1e8642] text-white rounded-2xl font-bold text-[15px] flex items-center justify-center gap-2 shadow-md active:translate-y-0.5 transition-all cursor-pointer"
        >
          <span className="material-symbols-outlined text-[24px]">chat</span>
          <span>{ui.shareWhatsappBtn}</span>
        </button>

        <button
          type="button"
          onClick={handlePrint}
          className="w-full min-h-[56px] py-3.5 px-4 bg-[#e0e3e5] hover:bg-[#d8dadc] text-[#191c1e] rounded-2xl font-bold text-[15px] flex items-center justify-center gap-2 shadow-xs active:translate-y-0.5 transition-all cursor-pointer"
        >
          <span className="material-symbols-outlined text-[24px]">print</span>
          <span>{ui.printReceiptBtn}</span>
        </button>

        <button
          type="button"
          onClick={() => onAddExtraItemsToBill(bill)}
          className="w-full min-h-[54px] py-3 px-4 bg-[#a43700] hover:bg-[#cd4700] text-white rounded-2xl font-bold text-[14px] flex items-center justify-center gap-2 shadow-sm active:translate-y-0.5 transition-all cursor-pointer"
        >
          <span className="material-symbols-outlined text-[22px]">playlist_add</span>
          <span>{ui.addExtraToBillBtn}</span>
        </button>

        <button
          type="button"
          onClick={onCreateNextBill}
          className="w-full min-h-[50px] py-3 px-4 bg-transparent hover:bg-[#a43700]/5 text-[#a43700] rounded-2xl font-bold text-[15px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-[22px]">add_circle</span>
          <span>{ui.createNextBillBtn}</span>
        </button>
      </div>
    </div>
  );
};
