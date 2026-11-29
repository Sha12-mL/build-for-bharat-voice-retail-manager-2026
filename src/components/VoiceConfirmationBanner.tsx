import React, { useEffect, useState } from 'react';
import { AppLanguage, InventoryItem } from '../types';
import { getItemDisplayName } from '../utils/i18n';

export interface PendingListItem {
  rowId: string;
  itemId: string;
  name: string;
  englishName: string;
  quantity: number;
  unit: 'kg' | 'pkt' | 'ltr';
  unitPrice: number;
  itemTotal: number;
  isCustom?: boolean;
}

export interface PendingVoiceConfirmationView {
  id: string;
  intent: 'ADD_TO_CART' | 'ADD_STOCK' | 'UPDATE_PRICE';
  rawText: string;
  questionNative: string;
  questionRoman: string;
  summaryNative: string;
  projectedTotal: number;
  items?: PendingListItem[];
  status?: 'pending' | 'declined';
}

interface VoiceConfirmationBannerProps {
  pending: PendingVoiceConfirmationView;
  language: AppLanguage;
  inventory?: InventoryItem[];
  isListening?: boolean;
  onUpdateItems?: (items: PendingListItem[]) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onDismiss?: () => void;
  onToggleMic?: () => void;
}

function formatMoney(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

export const VoiceConfirmationBanner: React.FC<VoiceConfirmationBannerProps> = ({
  pending,
  language,
  inventory = [],
  isListening = false,
  onUpdateItems,
  onConfirm,
  onCancel,
  onDismiss,
  onToggleMic,
}) => {
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [decisionLockedId, setDecisionLockedId] = useState<string | null>(null);

  useEffect(() => {
    setEditingRowId(null);
    setDecisionLockedId(null);
  }, [pending.id]);

  const isLocked = decisionLockedId === pending.id;

  const yesNative =
    language === 'kn'
      ? 'ಹೌದು'
      : language === 'te'
      ? 'అవును'
      : language === 'ta'
      ? 'ஆம்'
      : language === 'ml'
      ? 'അതെ'
      : language === 'hi'
      ? 'हाँ'
      : language === 'mr'
      ? 'हो'
      : '';

  const noNative =
    language === 'kn'
      ? 'ಇಲ್ಲ'
      : language === 'te'
      ? 'వద్దు'
      : language === 'ta'
      ? 'வேண்டாம்'
      : language === 'ml'
      ? 'വേണ്ട'
      : language === 'hi'
      ? 'नहीं'
      : language === 'mr'
      ? 'नाही'
      : '';

  const yesLabel = yesNative ? `YES (${yesNative})` : 'YES';
  const noLabel = noNative ? `NO (${noNative})` : 'NO';

  const items = pending.items ?? [];
  const isItemizedCartList = pending.intent === 'ADD_TO_CART' && items.length > 0;
  const computedGrandTotal = isItemizedCartList
    ? Math.round(items.reduce((sum, it) => sum + it.itemTotal, 0) * 100) / 100
    : Math.round(pending.projectedTotal * 100) / 100;

  const updateRow = (rowId: string, updater: (row: PendingListItem) => PendingListItem) => {
    if (!onUpdateItems || isLocked) return;
    const next = items.map((row) => {
      if (row.rowId !== rowId) return row;
      const updated = updater(row);
      const safeQty = Math.max(0.25, Math.round(updated.quantity * 100) / 100);
      const safePrice = Math.max(0, Math.round(updated.unitPrice * 100) / 100);
      return {
        ...updated,
        quantity: safeQty,
        unitPrice: safePrice,
        itemTotal: Math.round(safePrice * safeQty * 100) / 100,
      };
    });
    onUpdateItems(next);
  };

  const removeRow = (rowId: string) => {
    if (!onUpdateItems || isLocked) return;
    const next = items.filter((row) => row.rowId !== rowId);
    onUpdateItems(next);
  };

  const handleSelectProduct = (rowId: string, selectedItemId: string) => {
    const inv = inventory.find((i) => i.id === selectedItemId);
    if (!inv) return;
    updateRow(rowId, (row) => ({
      ...row,
      itemId: inv.id,
      name: getItemDisplayName(inv.id, inv.kannadaName, inv.englishName, language),
      englishName: inv.englishName.split('(')[0].trim(),
      unit: inv.unit,
      unitPrice: inv.sellingPrice,
      isCustom: false,
    }));
  };

  const handleConfirmClick = () => {
    if (isLocked) return;
    setDecisionLockedId(pending.id);
    onConfirm();
  };

  const handleCancelClick = () => {
    if (isLocked) return;
    setDecisionLockedId(pending.id);
    onCancel();
  };

  return (
    <div
      role="dialog"
      aria-label="Confirm voice action"
      className="no-print mx-3 mb-2 rounded-2xl bg-[#fffaf7] border-2 border-[#a43700] shadow-xl p-3 flex flex-col gap-2.5 shrink-0"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onToggleMic}
            title={isListening ? 'Listening for your response' : 'Tap to speak Yes or No'}
            className="relative w-8 h-8 rounded-full bg-[#a43700] hover:bg-[#802a00] text-white flex items-center justify-center shrink-0 cursor-pointer shadow-xs active:scale-95 transition-transform"
          >
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#a43700] opacity-40" />
            <span className="material-symbols-outlined text-[18px] relative z-10">mic</span>
          </button>
          <div className="flex flex-col min-w-0">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#a43700]">
              {pending.status === 'declined'
                ? 'On Hold · Review & Edit List'
                : isItemizedCartList
                ? 'Customer Item List · Confirm Bill Addition'
                : 'Voice Confirmation Required'}
            </span>
            <span className="text-[11px] font-semibold text-[#5a4138] truncate">
              {pending.status === 'declined'
                ? 'Items not added to bill. You can edit quantities or confirm anytime.'
                : `Heard: “${pending.rawText}”`}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              pending.status === 'declined'
                ? 'bg-[#ffe082] text-[#5d4037]'
                : isListening
                ? 'bg-[#c8e6c9] text-[#1b5e20] animate-pulse'
                : 'bg-[#ffdbcf] text-[#380d00]'
            }`}
          >
            {pending.status === 'declined'
              ? 'Not Added'
              : isListening
              ? 'Listening...'
              : 'Say Yes / No'}
          </span>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss banner"
              className="w-6 h-6 rounded-full text-[#5a4138] hover:bg-[#ffdbcf] flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">close</span>
            </button>
          )}
        </div>
      </div>

      {isItemizedCartList ? (
        <div className="flex flex-col rounded-xl bg-white border border-[#e3bfb2]/70 overflow-hidden">
          <div className="px-2.5 py-1.5 bg-[#f7f9fb] border-b border-[#eceef0] flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#5a4138]">
            <span>Itemized List ({items.length})</span>
            <span>Unit Price · Qty · Total</span>
          </div>

          <div className="divide-y divide-[#eceef0] max-h-[34dvh] overflow-y-auto">
            {items.map((row, idx) => {
              const isEditing = editingRowId === row.rowId;
              const step = row.unit === 'pkt' ? 1 : 0.5;
              const showEngSub =
                row.englishName &&
                row.englishName.toLowerCase() !== row.name.toLowerCase();

              return (
                <div key={row.rowId} className="p-2.5 flex flex-col gap-2">
                  {/* Main itemized row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <span className="w-5 h-5 rounded-full bg-[#eceef0] text-[#5a4138] text-[10px] font-extrabold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                        {idx + 1}
                      </span>
                      <div className="flex flex-col min-w-0">
                        <span className="text-[13px] font-bold text-[#191c1e] leading-snug break-words">
                          {row.name}
                        </span>
                        <span className="text-[11px] text-[#5a4138] tabular-nums">
                          {showEngSub ? `${row.englishName} · ` : ''}
                          {formatMoney(row.quantity)} {row.unit} × ₹{formatMoney(row.unitPrice)}/{row.unit}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[14px] font-extrabold text-[#191c1e] tabular-nums mr-1">
                        ₹{formatMoney(row.itemTotal)}
                      </span>
                      {onUpdateItems && (
                        <>
                          <button
                            type="button"
                            aria-label={`Edit ${row.englishName}`}
                            onClick={() => setEditingRowId(isEditing ? null : row.rowId)}
                            className={`p-1 rounded-lg cursor-pointer ${
                              isEditing
                                ? 'bg-[#ffdbcf] text-[#a43700]'
                                : 'text-[#545f73] hover:bg-[#f2f4f6] hover:text-[#a43700]'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[16px]">edit</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${row.englishName}`}
                            onClick={() => removeRow(row.rowId)}
                            className="p-1 rounded-lg text-[#545f73] hover:bg-[#ffdad6]/60 hover:text-[#ba1a1a] cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[16px]">delete</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Quick inline quantity adjustment */}
                  {onUpdateItems && (
                    <div className="flex items-center justify-between gap-2 pl-7">
                      <span className="text-[11px] font-semibold text-[#545f73] tabular-nums">
                        Rate: ₹{formatMoney(row.unitPrice)} / {row.unit}
                      </span>
                      <div className="flex items-center gap-1 bg-[#f2f4f6] rounded-lg p-0.5 border border-[#e0e3e5]">
                        <button
                          type="button"
                          aria-label={`Decrease quantity of ${row.englishName}`}
                          onClick={() =>
                            updateRow(row.rowId, (r) => ({
                              ...r,
                              quantity: Math.max(0.25, r.quantity - step),
                            }))
                          }
                          className="w-6 h-6 rounded bg-white shadow-xs flex items-center justify-center font-bold text-[#191c1e] text-xs cursor-pointer"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min="0.25"
                          step="0.25"
                          aria-label={`Quantity for ${row.englishName}`}
                          value={row.quantity}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (Number.isFinite(val) && val > 0) {
                              updateRow(row.rowId, (r) => ({ ...r, quantity: val }));
                            }
                          }}
                          className="w-12 text-center bg-transparent text-[12px] font-bold text-[#191c1e] tabular-nums focus:outline-none"
                        />
                        <span className="text-[11px] font-semibold text-[#5a4138] pr-1">
                          {row.unit}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase quantity of ${row.englishName}`}
                          onClick={() =>
                            updateRow(row.rowId, (r) => ({
                              ...r,
                              quantity: r.quantity + step,
                            }))
                          }
                          className="w-6 h-6 rounded bg-white shadow-xs flex items-center justify-center font-bold text-[#191c1e] text-xs cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Expanded inline details editor (swap product or edit unit/name/price) */}
                  {isEditing && onUpdateItems && (
                    <div className="ml-7 p-2 rounded-lg bg-[#f7f9fb] border border-[#e0e3e5] flex flex-col gap-1.5">
                      {inventory.length > 0 && (
                        <label className="flex flex-col gap-0.5 text-[10px] font-bold text-[#5a4138]">
                          <span>Product</span>
                          <select
                            value={inventory.some((i) => i.id === row.itemId) ? row.itemId : '__custom__'}
                            onChange={(e) => {
                              if (e.target.value !== '__custom__') {
                                handleSelectProduct(row.rowId, e.target.value);
                              }
                            }}
                            className="bg-white border border-[#e0e3e5] rounded-lg px-2 py-1 text-xs font-semibold text-[#191c1e]"
                          >
                            {!inventory.some((i) => i.id === row.itemId) && (
                              <option value="__custom__">{row.name} (Custom)</option>
                            )}
                            {inventory.map((inv) => (
                              <option key={inv.id} value={inv.id}>
                                {inv.englishName} — ₹{inv.sellingPrice}/{inv.unit}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <div className="grid grid-cols-3 gap-1.5">
                        <label className="flex flex-col gap-0.5 text-[10px] font-bold text-[#5a4138]">
                          <span>Name</span>
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) =>
                              updateRow(row.rowId, (r) => ({
                                ...r,
                                name: e.target.value,
                                englishName: e.target.value,
                              }))
                            }
                            className="bg-white border border-[#e0e3e5] rounded-lg px-2 py-1 text-xs font-semibold text-[#191c1e]"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5 text-[10px] font-bold text-[#5a4138]">
                          <span>Unit</span>
                          <select
                            value={row.unit}
                            onChange={(e) =>
                              updateRow(row.rowId, (r) => ({
                                ...r,
                                unit: e.target.value as 'kg' | 'pkt' | 'ltr',
                              }))
                            }
                            className="bg-white border border-[#e0e3e5] rounded-lg px-2 py-1 text-xs font-semibold text-[#191c1e]"
                          >
                            <option value="kg">kg</option>
                            <option value="pkt">pkt</option>
                            <option value="ltr">ltr</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-0.5 text-[10px] font-bold text-[#5a4138]">
                          <span>Unit Price (₹)</span>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={row.unitPrice}
                            onChange={(e) => {
                              const p = parseFloat(e.target.value);
                              if (Number.isFinite(p) && p >= 0) {
                                updateRow(row.rowId, (r) => ({ ...r, unitPrice: p }));
                              }
                            }}
                            className="bg-white border border-[#e0e3e5] rounded-lg px-2 py-1 text-xs font-semibold text-[#191c1e] tabular-nums"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="px-3 py-2 bg-[#f2f4f6] border-t border-[#e0e3e5] flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#191c1e]">
              Grand Total
            </span>
            <span className="text-base font-extrabold text-[#006b2f] tabular-nums">
              ₹{formatMoney(computedGrandTotal)}
            </span>
          </div>
        </div>
      ) : (
        <p className="text-[13px] font-bold text-[#191c1e] leading-snug">
          {pending.questionNative}
        </p>
      )}

      {isItemizedCartList && (
        <div className="flex flex-col gap-0.5">
          <p className="text-[13px] font-extrabold text-[#191c1e] leading-snug">
            Do you want to add these items to the customer bill?
          </p>
          {language !== 'en' && (
            <p className="text-[12px] font-semibold text-[#5a4138] leading-snug">
              {pending.questionNative}
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={isLocked}
          onClick={handleConfirmClick}
          className="h-10 rounded-xl bg-[#006b2f] hover:bg-[#1e8642] disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1 shadow-xs cursor-pointer active:scale-[0.98]"
        >
          <span className="material-symbols-outlined text-[17px]">check_circle</span>
          <span>{yesLabel}</span>
        </button>
        <button
          type="button"
          disabled={isLocked}
          onClick={handleCancelClick}
          className="h-10 rounded-xl bg-[#ffdad6] hover:bg-[#ffc6bf] disabled:opacity-50 text-[#93000a] font-bold text-xs flex items-center justify-center gap-1 cursor-pointer active:scale-[0.98]"
        >
          <span className="material-symbols-outlined text-[17px]">cancel</span>
          <span>{noLabel}</span>
        </button>
      </div>
    </div>
  );
};
