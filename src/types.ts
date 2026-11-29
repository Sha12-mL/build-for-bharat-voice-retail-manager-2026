export type ViewRoute =
  | 'dashboard'
  | 'billing'
  | 'stock'
  | 'reports'
  | 'receipt'
  | 'voice';

export type AppLanguage = 'kn' | 'hi' | 'te' | 'ta' | 'ml' | 'mr' | 'en';

export type VoiceLangCode =
  | 'kn-IN'
  | 'en-IN'
  | 'hi-IN'
  | 'te-IN'
  | 'ta-IN'
  | 'ml-IN'
  | 'mr-IN';

export interface StoreProfile {
  ownerName: string;
  storeNameEnglish: string;
  storeNameLocal: string;
  address: string;
  phone: string;
  gstin: string;
  fssai: string;
  avatar: string;
  updatedAt?: number;
}

export type ItemCategory = 'grains' | 'oils' | 'spices' | 'daily';

export type PaymentMode = 'UPI' | 'Cash' | 'Khata';

export interface StockHistoryEntry {
  id: string;
  date: string;
  change: string;
  note: string;
}

export interface RateHistoryEntry {
  id: string;
  date: string;
  previousPrice: number;
  newPrice: number;
  delta: number;
  source: 'Voice Update' | 'Manual Edit' | 'Weekly Market';
}

export interface InventoryItem {
  id: string;
  kannadaName: string;
  englishName: string;
  shortKannadaTag: string;
  category: ItemCategory;
  unit: 'kg' | 'pkt' | 'ltr';
  sellingPrice: number;
  costPrice: number | null;
  stock: number;
  maxCapacity: number;
  reorderAt: number;
  quickRestockAmount: number;
  quickRestockLabel: string;
  image: string;
  aliases: string[];
  history: StockHistoryEntry[];
  openingStock?: number;
  receivedToday?: number;
  soldToday?: number;
  soldInPeriod?: number;
  trackingDays?: number;
  rateUpdatedAt?: string;
  rateHistory?: RateHistoryEntry[];
}

export interface CartItem {
  itemId: string;
  quantity: number;
  listedAt?: string;
  listedDate?: string;
}

export interface BillLineItem {
  itemId: string;
  kannadaName: string;
  englishName: string;
  unit: string;
  quantity: number;
  rate: number;
  costPrice: number | null;
  total: number;
}

export interface BillRecord {
  id: string;
  createdAt: string;
  dateIso?: string;
  status?: 'completed' | 'cancelled' | 'deleted';
  dayKey: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
  items: BillLineItem[];
  subtotal: number;
  discount: number;
  grandTotal: number;
  paymentMode: PaymentMode;
  paymentRef?: string;
  customerName?: string;
}

export interface DailySalesPoint {
  dayKey: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
  kannadaLabel: string;
  englishLabel: string;
  fullLabel: string;
  dateKey?: string;
  shortDateLabel?: string;
  isToday?: boolean;
  sales: number;
  bills: number;
  profit: number;
}

export interface VoiceConversationItem {
  id: string;
  userText: string;
  timestamp: string;
  type: 'cart_add' | 'stock_check' | 'sales_summary' | 'price_update' | 'info';
  assistantTitle: string;
  assistantBody: string;
  miniTag?: {
    label: string;
    amount: string;
  };
  stockMeter?: {
    capacityLabel: string;
    remainingLabel: string;
    percent: number;
  };
  salesSnapshot?: {
    cash: number;
    upi: number;
  };
}

export interface ToastMessage {
  id: string;
  text: string;
  variant?: 'default' | 'error' | 'success';
}
