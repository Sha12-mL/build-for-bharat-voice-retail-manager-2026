import { BillRecord, DailySalesPoint } from '../types';

export type DayKey = DailySalesPoint['dayKey'];

const WEEKDAY_META: {
  dayKey: DayKey;
  kannadaLabel: string;
  englishLabel: string;
  fullLabel: string;
}[] = [
  { dayKey: 'Mon', kannadaLabel: 'ಸೋಮ', englishLabel: 'Mon', fullLabel: 'ಸೋಮವಾರ (Mon)' },
  { dayKey: 'Tue', kannadaLabel: 'ಮಂಗಳ', englishLabel: 'Tue', fullLabel: 'ಮಂಗಳವಾರ (Tue)' },
  { dayKey: 'Wed', kannadaLabel: 'ಬುಧ', englishLabel: 'Wed', fullLabel: 'ಬುಧವಾರ (Wed)' },
  { dayKey: 'Thu', kannadaLabel: 'ಗುರು', englishLabel: 'Thu', fullLabel: 'ಗುರುವಾರ (Thu)' },
  { dayKey: 'Fri', kannadaLabel: 'ಶುಕ್ರ', englishLabel: 'Fri', fullLabel: 'ಶುಕ್ರವಾರ (Fri)' },
  { dayKey: 'Sat', kannadaLabel: 'ಶನಿ', englishLabel: 'Sat', fullLabel: 'ಶನಿವಾರ (Sat)' },
  { dayKey: 'Sun', kannadaLabel: 'ಭಾನು', englishLabel: 'Sun', fullLabel: 'ಭಾನುವಾರ (Sun)' },
];

const JS_DAY_TO_KEY: DayKey[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

const MONTH_NAMES_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalDayKey(date: Date): DayKey {
  return JS_DAY_TO_KEY[date.getDay()];
}

export function formatShortDayMonth(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = MONTH_NAMES_SHORT[date.getMonth()];
  return `${d} ${m}`;
}

export function formatBillCreatedAtStamp(date: Date, timeStr = '11:30 AM'): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = MONTH_NAMES_SHORT[date.getMonth()];
  const y = date.getFullYear();
  return `${d} ${m} ${y}, ${timeStr}`;
}

export interface WeekDaySlot {
  dayKey: DayKey;
  kannadaLabel: string;
  englishLabel: string;
  fullLabel: string;
  date: Date;
  dateKey: string;
  shortDateLabel: string;
  isToday: boolean;
}

/**
 * Returns the Monday–Sunday week containing `referenceDate` using local calendar dates.
 */
export function getMonToSunWeekDays(referenceDate: Date = new Date()): WeekDaySlot[] {
  const todayLocal = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const todayKey = toLocalDateKey(todayLocal);
  const offsetFromMonday = (todayLocal.getDay() + 6) % 7;
  const monday = new Date(todayLocal);
  monday.setDate(todayLocal.getDate() - offsetFromMonday);

  return WEEKDAY_META.map((meta, idx) => {
    const slotDate = new Date(monday);
    slotDate.setDate(monday.getDate() + idx);
    const dateKey = toLocalDateKey(slotDate);
    return {
      ...meta,
      date: slotDate,
      dateKey,
      shortDateLabel: formatShortDayMonth(slotDate),
      isToday: dateKey === todayKey,
    };
  });
}

export function parseBillLocalDateKey(
  bill: BillRecord,
  referenceDate: Date = new Date()
): string | null {
  if (bill.dateIso && /^\d{4}-\d{2}-\d{2}$/.test(bill.dateIso)) {
    return bill.dateIso;
  }

  const rawCreated = (bill.createdAt || '').replace(/\s*\(Updated\)\s*$/i, '').trim();
  const match = rawCreated.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/);
  if (match) {
    const day = parseInt(match[1], 10);
    const mon = MONTH_INDEX[match[2].toLowerCase()];
    const year = parseInt(match[3], 10);
    if (!Number.isNaN(day) && mon !== undefined && !Number.isNaN(year)) {
      return toLocalDateKey(new Date(year, mon, day));
    }
  }

  if (bill.dayKey) {
    const week = getMonToSunWeekDays(referenceDate);
    const matchSlot = week.find((w) => w.dayKey === bill.dayKey);
    if (matchSlot) return matchSlot.dateKey;
  }

  return null;
}

export function deduplicateCompletedBills(bills: BillRecord[]): BillRecord[] {
  const seen = new Set<string>();
  const out: BillRecord[] = [];
  for (const bill of bills) {
    if (!bill || !bill.id) continue;
    if (bill.status === 'cancelled' || bill.status === 'deleted') continue;
    if (seen.has(bill.id)) continue;
    seen.add(bill.id);
    out.push(bill);
  }
  return out;
}

export function computeBillProfit(bill: BillRecord): number {
  return bill.items.reduce((sum, li) => {
    if (li.costPrice === null || li.costPrice === undefined) return sum;
    return sum + Math.round((li.rate - li.costPrice) * li.quantity);
  }, 0);
}

/**
 * Computes Mon–Sun daily sales totals directly from completed, deduplicated bills
 * grouped by local transaction date. Preserves the Mon–Sun reporting convention.
 */
export function computeWeeklySalesFromBills(
  bills: BillRecord[],
  referenceDate: Date = new Date()
): DailySalesPoint[] {
  const slots = getMonToSunWeekDays(referenceDate);
  const byDateKey = new Map<string, DailySalesPoint>();

  const points: DailySalesPoint[] = slots.map((slot) => {
    const pt: DailySalesPoint = {
      dayKey: slot.dayKey,
      kannadaLabel: slot.kannadaLabel,
      englishLabel: slot.englishLabel,
      fullLabel: slot.fullLabel,
      dateKey: slot.dateKey,
      shortDateLabel: slot.shortDateLabel,
      isToday: slot.isToday,
      sales: 0,
      bills: 0,
      profit: 0,
    };
    byDateKey.set(slot.dateKey, pt);
    return pt;
  });

  const validBills = deduplicateCompletedBills(bills);
  for (const bill of validBills) {
    const dateKey = parseBillLocalDateKey(bill, referenceDate);
    if (!dateKey) continue;
    const bucket = byDateKey.get(dateKey);
    if (!bucket) continue;
    bucket.sales = Math.round((bucket.sales + Math.max(0, bill.grandTotal)) * 100) / 100;
    bucket.bills += 1;
    bucket.profit = Math.round((bucket.profit + computeBillProfit(bill)) * 100) / 100;
  }

  return points;
}

export interface TodayLedgerSummary {
  todaySales: number;
  todayBills: number;
  todayProfit: number;
  upiTotal: number;
  cashTotal: number;
  khataTotal: number;
}

export function computeTodaySummaryFromBills(
  bills: BillRecord[],
  referenceDate: Date = new Date()
): TodayLedgerSummary {
  const todayKey = toLocalDateKey(referenceDate);
  const validBills = deduplicateCompletedBills(bills);

  let todaySales = 0;
  let todayBills = 0;
  let todayProfit = 0;
  let upiTotal = 0;
  let cashTotal = 0;
  let khataTotal = 0;

  for (const bill of validBills) {
    const billDateKey = parseBillLocalDateKey(bill, referenceDate);
    if (billDateKey !== todayKey) continue;
    const amount = Math.max(0, bill.grandTotal);
    todaySales = Math.round((todaySales + amount) * 100) / 100;
    todayBills += 1;
    todayProfit = Math.round((todayProfit + computeBillProfit(bill)) * 100) / 100;
    if (bill.paymentMode === 'UPI') upiTotal = Math.round((upiTotal + amount) * 100) / 100;
    else if (bill.paymentMode === 'Cash') cashTotal = Math.round((cashTotal + amount) * 100) / 100;
    else khataTotal = Math.round((khataTotal + amount) * 100) / 100;
  }

  return {
    todaySales,
    todayBills,
    todayProfit,
    upiTotal,
    cashTotal,
    khataTotal,
  };
}

export function getYesterdaySalesFromBills(
  bills: BillRecord[],
  referenceDate: Date = new Date()
): number {
  const yesterday = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() - 1
  );
  const yKey = toLocalDateKey(yesterday);
  const validBills = deduplicateCompletedBills(bills);
  let total = 0;
  for (const bill of validBills) {
    if (parseBillLocalDateKey(bill, referenceDate) === yKey) {
      total += Math.max(0, bill.grandTotal);
    }
  }
  return Math.round(total * 100) / 100;
}

/**
 * Generates initial completed bills mapped to Mon..Today of the current Mon–Sun week
 * so the dashboard Weekly Sales chart and Today's Ledger derive 100% from real completed bills.
 */
export function getInitialWeekBills(referenceDate: Date = new Date()): BillRecord[] {
  const slots = getMonToSunWeekDays(referenceDate);
  const todayIdx = Math.max(0, slots.findIndex((s) => s.isToday));
  const todaySlot = slots[todayIdx];

  const todayBills: BillRecord[] = [
    {
      id: '#MGS-2025-0841',
      createdAt: formatBillCreatedAtStamp(todaySlot.date, '05:30 PM'),
      dateIso: todaySlot.dateKey,
      status: 'completed',
      dayKey: todaySlot.dayKey,
      items: [
        {
          itemId: 'rice-sona-masoori',
          kannadaName: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ',
          englishName: 'Sona Masoori Rice',
          unit: 'kg',
          quantity: 5,
          rate: 52,
          costPrice: 44,
          total: 260,
        },
        {
          itemId: 'dal-toor',
          kannadaName: 'ತೊಗರಿ ಬೇಳೆ (ಪ್ರೀಮಿಯಂ)',
          englishName: 'Toor Dal Premium Cleaned',
          unit: 'kg',
          quantity: 2,
          rate: 165,
          costPrice: 142,
          total: 330,
        },
      ],
      subtotal: 590,
      discount: 0,
      grandTotal: 590,
      paymentMode: 'UPI',
      paymentRef: '429810238110',
    },
    {
      id: '#MGS-2025-0840',
      createdAt: formatBillCreatedAtStamp(todaySlot.date, '03:15 PM'),
      dateIso: todaySlot.dateKey,
      status: 'completed',
      dayKey: todaySlot.dayKey,
      items: [
        {
          itemId: 'oil-sunpure',
          kannadaName: 'ಸನ್‌ಪ್ಯೂರ್ ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ',
          englishName: 'Sunpure Sunflower Oil',
          unit: 'pkt',
          quantity: 2,
          rate: 131,
          costPrice: 118,
          total: 262,
        },
        {
          itemId: 'sugar-white',
          kannadaName: 'ಬಿಳಿ ಸಕ್ಕರೆ',
          englishName: 'White Crystal Sugar',
          unit: 'kg',
          quantity: 3,
          rate: 48,
          costPrice: 41,
          total: 144,
        },
      ],
      subtotal: 406,
      discount: 1,
      grandTotal: 405,
      paymentMode: 'Cash',
    },
  ];

  // Prior completed bills on earlier days of the current Mon–Sun week (up to todayIdx - 1)
  const priorTemplates: Omit<BillRecord, 'createdAt' | 'dateIso' | 'dayKey' | 'status'>[] = [
    {
      id: '#MGS-2025-0835',
      items: [
        { itemId: 'rice-sona-masoori', kannadaName: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ', englishName: 'Sona Masoori Rice', unit: 'kg', quantity: 10, rate: 52, costPrice: 44, total: 520 },
        { itemId: 'dal-toor', kannadaName: 'ತೊಗರಿ ಬೇಳೆ (ಪ್ರೀಮಿಯಂ)', englishName: 'Toor Dal Premium Cleaned', unit: 'kg', quantity: 4, rate: 165, costPrice: 142, total: 660 },
        { itemId: 'oil-sunpure', kannadaName: 'ಸನ್‌ಪ್ಯೂರ್ ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ', englishName: 'Sunpure Sunflower Oil', unit: 'pkt', quantity: 5, rate: 131, costPrice: 118, total: 655 },
      ],
      subtotal: 1835,
      discount: 0,
      grandTotal: 1835,
      paymentMode: 'UPI',
      paymentRef: '429809912301',
    },
    {
      id: '#MGS-2025-0836',
      items: [
        { itemId: 'atta-aashirvaad', kannadaName: 'ಗೋಧಿ ಹಿಟ್ಟು', englishName: 'Whole Wheat Flour (Atta)', unit: 'kg', quantity: 10, rate: 62, costPrice: 54, total: 620 },
        { itemId: 'ghee-nandini', kannadaName: 'ನಂದಿನಿ ಶುದ್ಧ ತುಪ್ಪ', englishName: 'Nandini Pure Cow Ghee', unit: 'pkt', quantity: 4, rate: 315, costPrice: 280, total: 1260 },
        { itemId: 'sugar-white', kannadaName: 'ಬಿಳಿ ಸಕ್ಕರೆ', englishName: 'White Crystal Sugar', unit: 'kg', quantity: 8, rate: 48, costPrice: 41, total: 384 },
      ],
      subtotal: 2264,
      discount: 0,
      grandTotal: 2264,
      paymentMode: 'Cash',
    },
    {
      id: '#MGS-2025-0837',
      items: [
        { itemId: 'rice-sona-masoori', kannadaName: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ', englishName: 'Sona Masoori Rice', unit: 'kg', quantity: 15, rate: 52, costPrice: 44, total: 780 },
        { itemId: 'dal-moong', kannadaName: 'ಹೆಸರು ಬೇಳೆ', englishName: 'Yellow Moong Dal', unit: 'kg', quantity: 6, rate: 132, costPrice: 114, total: 792 },
        { itemId: 'tea-brooke', kannadaName: 'ರೆಡ್ ಲೇಬಲ್ ಚಹಾ ಪುಡಿ', englishName: 'Red Label Tea Powder', unit: 'pkt', quantity: 6, rate: 145, costPrice: 128, total: 870 },
      ],
      subtotal: 2442,
      discount: 0,
      grandTotal: 2442,
      paymentMode: 'UPI',
      paymentRef: '429809954320',
    },
    {
      id: '#MGS-2025-0838',
      items: [
        { itemId: 'oil-sunpure', kannadaName: 'ಸನ್‌ಪ್ಯೂರ್ ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ', englishName: 'Sunpure Sunflower Oil', unit: 'pkt', quantity: 6, rate: 131, costPrice: 118, total: 786 },
        { itemId: 'coffee-bru', kannadaName: 'ಬ್ರೂ ಇನ್‌ಸ್ಟಂಟ್ ಕಾಫಿ', englishName: 'Bru Instant Coffee', unit: 'pkt', quantity: 5, rate: 110, costPrice: 95, total: 550 },
        { itemId: 'jaggery-organic', kannadaName: 'ಸಾವಯವ ಬೆಲ್ಲ', englishName: 'Organic Mandya Jaggery', unit: 'kg', quantity: 5, rate: 68, costPrice: 56, total: 340 },
      ],
      subtotal: 1676,
      discount: 0,
      grandTotal: 1676,
      paymentMode: 'Cash',
    },
    {
      id: '#MGS-2025-0839A',
      items: [
        { itemId: 'dal-toor', kannadaName: 'ತೊಗರಿ ಬೇಳೆ (ಪ್ರೀಮಿಯಂ)', englishName: 'Toor Dal Premium Cleaned', unit: 'kg', quantity: 10, rate: 165, costPrice: 142, total: 1650 },
        { itemId: 'rice-sona-masoori', kannadaName: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ', englishName: 'Sona Masoori Rice', unit: 'kg', quantity: 20, rate: 52, costPrice: 44, total: 1040 },
        { itemId: 'soap-mysore', kannadaName: 'ಮೈಸೂರು ಸ್ಯಾಂಡಲ್ ಸೋಪ್', englishName: 'Mysore Sandal Bath Soap', unit: 'pkt', quantity: 10, rate: 40, costPrice: 34, total: 400 },
      ],
      subtotal: 3090,
      discount: 0,
      grandTotal: 3090,
      paymentMode: 'UPI',
      paymentRef: '429810011223',
    },
    {
      id: '#MGS-2025-0839B',
      items: [
        { itemId: 'rice-sona-masoori', kannadaName: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ', englishName: 'Sona Masoori Rice', unit: 'kg', quantity: 25, rate: 52, costPrice: 44, total: 1300 },
        { itemId: 'ghee-nandini', kannadaName: 'ನಂದಿನಿ ಶುದ್ಧ ತುಪ್ಪ', englishName: 'Nandini Pure Cow Ghee', unit: 'pkt', quantity: 5, rate: 315, costPrice: 280, total: 1575 },
        { itemId: 'oil-sunpure', kannadaName: 'ಸನ್‌ಪ್ಯೂರ್ ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ', englishName: 'Sunpure Sunflower Oil', unit: 'pkt', quantity: 8, rate: 131, costPrice: 118, total: 1048 },
      ],
      subtotal: 3923,
      discount: 0,
      grandTotal: 3923,
      paymentMode: 'UPI',
      paymentRef: '429810122334',
    },
  ];

  const earlierBills: BillRecord[] = [];
  for (let i = todayIdx - 1; i >= 0; i--) {
    const tpl = priorTemplates[i];
    const slot = slots[i];
    if (tpl && slot) {
      earlierBills.push({
        ...tpl,
        createdAt: formatBillCreatedAtStamp(slot.date, '06:15 PM'),
        dateIso: slot.dateKey,
        status: 'completed',
        dayKey: slot.dayKey,
      });
    }
  }

  return [...todayBills, ...earlierBills];
}
