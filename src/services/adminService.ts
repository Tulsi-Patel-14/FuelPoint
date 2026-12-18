import type {
  AdminProfile,
  Customer,
  FuelType,
  Group,
  GroupFuelType,
  Notification,
  PaymentType,
  SeriesPoint,
  ShiftConfig,
  Transaction,
  Worker,
} from "./types";
import { DEFAULT_GROUP_ID } from "./types";

export type { FuelType, GroupFuelType, PaymentType, ShiftConfig };

export const FUEL_TYPE_OPTIONS: readonly FuelType[] = ["Petrol", "Diesel", "CNG"];

export const GROUP_FUEL_TYPE_OPTIONS: { value: GroupFuelType; label: string }[] = [
  { value: "All", label: "All Fuels" },
  { value: "Petrol", label: "Petrol" },
  { value: "Diesel", label: "Diesel" },
  { value: "CNG", label: "CNG" },
];

export const PAYMENT_TYPE_OPTIONS: { value: PaymentType; label: string }[] = [
  { value: "Cash", label: "Cash" },
  { value: "UPI", label: "UPI" },
  { value: "Card", label: "Card" },
  { value: "Online", label: "Online" },
];

export const normalizePaymentType = (raw?: string | null): PaymentType | string | undefined => {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return undefined;
  const val = trimmed.toLowerCase();
  if (val === "cash") return "Cash";
  if (val === "upi") return "UPI";
  if (
    val === "card" ||
    val === "credit" ||
    val === "debit" ||
    val === "credit_card" ||
    val === "debit_card"
  ) {
    return "Card";
  }
  if (
    val === "online" ||
    val === "wallet" ||
    val === "netbanking" ||
    val === "net_banking" ||
    val === "bank"
  ) {
    return "Online";
  }
  return trimmed;
};

export const extractPaymentType = (t: any): PaymentType | string | undefined => {
  const raw =
    t?.paymentType ??
    t?.paymentMode ??
    t?.paymentMethod ??
    t?.payMode ??
    t?.payment_mode ??
    t?.payment_type ??
    t?.payment ??
    t?.mode;
  if (raw == null) return undefined;
  return normalizePaymentType(String(raw));
};

export const normalizeFuelType = (raw?: string | null): FuelType | string | undefined => {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return undefined;
  const val = trimmed.toLowerCase();
  if (val === "petrol") return "Petrol";
  if (val === "diesel") return "Diesel";
  if (val === "cng") return "CNG";
  return trimmed;
};

export const extractFuelType = (t: any): FuelType | string | undefined => {
  const raw = t?.fuelType ?? t?.fuel ?? t?.fuel_type;
  if (raw == null) return undefined;
  return normalizeFuelType(String(raw));
};

export const normalizeGroupFuelType = (raw?: string | null): GroupFuelType | undefined => {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return undefined;
  const val = trimmed.toLowerCase();
  if (val === "all" || val === "all fuels") return "All";
  if (val === "petrol") return "Petrol";
  if (val === "diesel") return "Diesel";
  if (val === "cng") return "CNG";
  return undefined;
};

export const calculatePercentageDiscount = ({
  discountPercent,
  amount,
}: {
  discountPercent: number;
  amount: number;
}): { discountAmount: number; finalAmount: number } => {
  const safeAmount = Math.max(0, Number(amount) || 0);
  const safePct = Math.min(100, Math.max(0, Number(discountPercent) || 0));
  const discountAmount = Math.min(safeAmount, Number(((safeAmount * safePct) / 100).toFixed(2)));
  const finalAmount = Math.max(0, Number((safeAmount - discountAmount).toFixed(2)));
  return { discountAmount, finalAmount };
};

export const normalizeTimeHHmm = (raw?: string | null): string => {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return "";
  const match = trimmed.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return "";
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (isNaN(hours) || isNaN(mins) || hours < 0 || hours > 23 || mins < 0 || mins > 59) {
    return "";
  }
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
};

export const formatTime12h = (hhmm?: string | null): string => {
  const normalized = normalizeTimeHHmm(hhmm);
  if (!normalized) return "";
  const [hStr, mStr] = normalized.split(":");
  const h = Number(hStr);
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${mStr} ${period}`;
};

export const calculateShiftDurationLabel = (
  startTime?: string | null,
  endTime?: string | null,
): string => {
  const start = normalizeTimeHHmm(startTime);
  const end = normalizeTimeHHmm(endTime);
  if (!start || !end) return "";
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  if (sh === undefined || sm === undefined || eh === undefined || em === undefined) return "";
  const startMin = sh * 60 + sm;
  let endMin = eh * 60 + em;
  if (endMin <= startMin) {
    endMin += 24 * 60;
  }
  const diff = endMin - startMin;
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
};

export const getLocalTodayBounds = (now: Date = new Date()): { start: Date; end: Date } => {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return { start, end };
};

export const isLocalToday = (value?: string | null, now: Date = new Date()): boolean => {
  if (!value) return false;
  const d = new Date(value);
  if (isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
};

export const detectCurrentShift = (
  shifts: ShiftConfig[],
  now: Date = new Date(),
): ShiftConfig | null => {
  const nowMin = now.getHours() * 60 + now.getMinutes();
  for (const s of shifts) {
    const start = normalizeTimeHHmm(s.startTime);
    const end = normalizeTimeHHmm(s.endTime);
    if (!start || !end) continue;
    const [sh, sm] = start.split(":").map(Number);
    const [eh, em] = end.split(":").map(Number);
    if (sh === undefined || sm === undefined || eh === undefined || em === undefined) continue;
    const startMin = sh * 60 + sm;
    const endMin = eh * 60 + em;
    if (startMin === endMin) continue;
    if (startMin < endMin) {
      if (nowMin >= startMin && nowMin < endMin) return s;
    } else {
      if (nowMin >= startMin || nowMin < endMin) return s;
    }
  }
  return null;
};

const API_BASE_URL = (import.meta.env as any).VITE_API_BASE_URL || 'http://localhost:5000/api/v1/admin';

export const setToken = (newToken: string) => {
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    localStorage.setItem('adminToken', newToken);
  }
};

export interface CustomerQueryParams {
  page?: number | undefined;
  limit?: number | undefined;
  search?: string | undefined;
  groupId?: string | undefined;
  status?: string | undefined;
  all?: boolean | undefined;
}

export interface WorkerQueryParams {
  page?: number | undefined;
  limit?: number | undefined;
  search?: string | undefined;
  status?: string | undefined;
  shift?: string | undefined;
  sortBy?: string | undefined;
  sortOrder?: 'asc' | 'desc' | undefined;
  all?: boolean | undefined;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedCustomers {
  customers: Customer[];
  pagination: Pagination;
}

export interface PaginatedWorkers {
  workers: Worker[];
  pagination: Pagination;
}

export interface CustomerSummaryResponse {
  totalCustomers: number;
  newRegistrations7d: number;
  activeCustomers: number;
  usedPumpCustomers: number;
}

export interface WorkerSummaryResponse {
  totalWorkers: number;
  activeWorkers: number;
  totalScans: number;
  discountProcessed: number;
}

export interface GroupSummaryResponse {
  totalGroups: number;
  activeGroups: number;
  groupedCustomers: number;
  discountGenerated: number;
}

export interface ReportSummaryResponse {
  dateRange: { start: string; end: string };
  transactions: {
    transactions: number;
    revenue: number;
    litresDispensed: number;
    avgTicket: number;
  };
  discount: {
    discountGiven: number;
    effectiveRate: number;
    discountedScans: number;
    avgDiscountPerScan: number;
  };
  customers: {
    newRegistrations: number;
    totalCustomers: number;
    active: number;
    unassigned: number;
  };
  workers: {
    workers: number;
    active: number;
    scansInRange: number;
    discountProcessed: number;
  };
  groups: {
    groups: number;
    activeGroups: number;
    groupDiscount: number;
    groupedCustomers: number;
  };
  scansInRange: number;
  registrationsInRange: number;
}

export interface ReportDataParams {
  category: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
  fuelType?: string | undefined;
  paymentType?: string | undefined;
  shift?: string | undefined;
}

export interface ReportDataResponse<T = any> {
  data: T[];
  pagination: Pagination;
}

export interface ExportReportParams {
  category: string;
  startDate?: string;
  endDate?: string;
  format: 'csv' | 'excel';
  fuelType?: string | undefined;
  paymentType?: string | undefined;
  shift?: string | undefined;
}

export interface StationSettings {
  stationName: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export type AdminNotificationActionType =
  | "VIEW_DETAILS"
  | "ACKNOWLEDGE"
  | "OPEN_LINK";

export interface SendNotificationPayload {
  title: string;
  message: string;
  audience: "CUSTOMER" | "WORKER" | "ALL";
  actionType?: AdminNotificationActionType;
  actions?: Array<{ id: AdminNotificationActionType; label: string; actionType: AdminNotificationActionType }>;
  linkUrl?: string;
  scheduledAt?: string;
}

export interface SentNotificationResult {
  id: string;
  title: string;
  message: string;
  audience: "CUSTOMER" | "WORKER" | "ALL" | "USER" | "ADMIN";
  deliveryStatus: "PENDING" | "SCHEDULED" | "PROCESSING" | "SENT" | "PARTIAL" | "FAILED";
  scheduledAt?: string | null;
  sentAt?: string | null;
  totalTargets?: number | null;
  successCount?: number | null;
  failureCount?: number | null;
  failureReason?: string | null;
  createdAt: string;
}

export type AdDisplayFormat =
  | "CIRCLE"
  | "SQUARE"
  | "RECTANGLE"
  | "FULL_PAGE"
  | "BOTTOM_LARGE_SQUARE";

export type AdScheduleType = "ALWAYS" | "DAILY" | "WEEKLY" | "MONTHLY";

export interface Advertisement {
  id: string;
  title: string;
  description?: string | null;
  mediaType: "IMAGE" | "VIDEO";
  mediaUrl?: string | null;
  linkUrl?: string | null;
  audience: "ALL" | "CUSTOMER" | "WORKER" | "ADMIN";
  displayFormat: AdDisplayFormat;
  scheduleType: AdScheduleType;
  scheduleDays?: number[];
  maxViewsPerDay?: number | null;
  maxViewsPerWeek?: number | null;
  maxViewsPerMonth?: number | null;
  displayOrder: number;
  active: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardData {
  days: number;
  overview: {
    totalCustomers: number;
    totalWorkers: number;
    activeWorkers: number;
    totalDiscount: number;
    totalRevenue: number;
    totalTransactions: number;
    todayTransactions: number;
    todayDiscount: number;
    avgDiscountPercent: number;
    deltaRegistrations: number;
    deltaDiscount: number;
  };
  series: SeriesPoint[];
  groupDistribution: Array<{
    id: string;
    name: string;
    discountPercent: number;
    active: boolean;
    customers: number;
    transactions: number;
    discountGenerated: number;
  }>;
  workerActivity: Array<{
    id: string;
    name: string;
    scans: number;
    transactions: number;
    discountProcessed: number;
  }>;
  recentTransactions: Transaction[];
}

export const extractErrorMessage = async (response: Response, defaultMessage: string = "Request failed"): Promise<string> => {
  try {
    const text = await response.text();
    if (text) {
      try {
        const json = JSON.parse(text);
        if (json && typeof json === 'object') {
          if (typeof json.message === 'string' && json.message.trim()) {
            return json.message.trim();
          }
          if (typeof json.error === 'string' && json.error.trim()) {
            return json.error.trim();
          }
        }
      } catch {
        if (text.length < 150 && !text.startsWith('<')) {
          return text.trim();
        }
      }
    }
  } catch {
    // network or stream error
  }

  if (response.status === 401) return "Invalid email or password.";
  if (response.status === 403) return "Access denied. Admin privileges required.";
  if (response.status === 404) return "Requested resource not found.";
  if (response.status === 429) return "Too many requests. Please try again shortly.";
  if (response.status >= 500) return "Server error occurred. Please try again later.";

  return defaultMessage;
};

const fetchApiRaw = async (endpoint: string, options: RequestInit = {}) => {
  const currentToken = typeof window !== 'undefined' ? (localStorage.getItem('adminToken') || '') : '';

  const headers = new Headers(options.headers);
  if (currentToken) {
    headers.set('Authorization', `Bearer ${currentToken}`);
  }
  if (!headers.has('Content-Type') && !(typeof FormData !== 'undefined' && options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });
  if (!response.ok) {
    const message = await extractErrorMessage(response, `Request failed (${response.status})`);
    const err = new Error(message);
    (err as any).status = response.status;
    throw err;
  }
  return await response.json();
};

const fetchApi = async (endpoint: string, options: RequestInit = {}) => {
  const json = await fetchApiRaw(endpoint, options);
  console.log("FETCH API:", endpoint, typeof json.data, Array.isArray(json.data));
  return json.data;
};

const mapWorker = (w: any): Worker => {
  const txns = Array.isArray(w.transactions) ? w.transactions : [];
  const txnsCount = typeof w.transactions === 'number'
    ? w.transactions
    : (typeof w.transactionsCount === 'number' ? w.transactionsCount : txns.length);
  const discount = typeof w.discountProcessed === 'number'
    ? w.discountProcessed
    : txns.reduce((sum: number, t: any) => sum + (t.discountAmount || 0), 0);
  const customers = typeof w.customersScanned === 'number'
    ? w.customersScanned
    : new Set(txns.map((t: any) => t.customerId)).size;
  let lastAct = w.lastActivity || w.joinedAt || new Date().toISOString();
  if (txns.length > 0 && !w.lastActivity) {
    const sorted = [...txns].sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    lastAct = sorted[0].createdAt;
  }

  return {
    id: w.id,
    name: w.fullName || w.name || "Unknown",
    email: w.user?.email || w.email || "",
    phone: w.user?.mobile || w.phone || "",
    shift: w.shift || "",
    status: (w.user?.status?.toLowerCase() || w.status || "active") as any,
    joinedAt: w.joinedAt || new Date().toISOString(),
    scans: w.scans || 0,
    customersScanned: customers,
    transactions: txnsCount,
    discountProcessed: discount,
    lastActivity: lastAct,
    transactionsList: txns.map(mapTransaction),
  };
};

const mapCustomer = (c: any): Customer => {
  let lastAct = c.lastActivity || c.joinedAt || null;
  if (c.transactions && c.transactions.length > 0) {
    const sorted = [...c.transactions].sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    lastAct = sorted[0].createdAt;
  }
  return {
    id: c.id,
    name: c.fullName || "Unknown",
    email: c.user?.email || "",
    phone: c.user?.mobile || "",
    vehicle: c.vehicle || "",
    groupId: c.groupId || DEFAULT_GROUP_ID,
    status: (c.user?.status?.toLowerCase() || "active") as any,
    registeredAt: c.joinedAt || new Date().toISOString(),
    lastActivity: lastAct,
    transactions: c.transactions?.length || 0,
    totalSpend: c.transactions?.reduce((sum: number, t: any) => sum + (t.finalAmount || t.amount || 0), 0) || 0,
    discountReceived: c.transactions?.reduce((sum: number, t: any) => sum + (t.discountAmount || 0), 0) || 0,
    transactionsList: c.transactions || [],
  };
};

const mapGroup = (g: any): Group => ({
  ...g,
  fuelType: normalizeGroupFuelType(g.fuelType ?? g.fuel ?? g.fuel_type),
});

const mapShift = (s: any, index: number): ShiftConfig => ({
  id: String(s?.id ?? s?._id ?? s?.shiftId ?? index + 1),
  key: s?.key ?? s?.code ?? undefined,
  name: String(s?.name ?? s?.shiftName ?? s?.label ?? "").trim(),
  startTime: normalizeTimeHHmm(s?.startTime ?? s?.start_time ?? s?.fromTime),
  endTime: normalizeTimeHHmm(s?.endTime ?? s?.end_time ?? s?.toTime),
});

const extractShiftList = (json: any): any[] => {
  if (Array.isArray(json)) return json;
  if (Array.isArray(json?.data)) return json.data;
  if (Array.isArray(json?.data?.shifts)) return json.data.shifts;
  if (Array.isArray(json?.shifts)) return json.shifts;
  return [];
};

const mapTransaction = (t: any): Transaction => {
  const amt = Number(t.amount || 0);
  const discAmt = Number(t.discountAmount || 0);
  const finalAmt =
    t.finalAmount !== undefined && t.finalAmount !== null
      ? Number(t.finalAmount)
      : Math.max(0, amt - discAmt);

  return {
    id: t.id,
    customerId: t.customerId,
    customerName: t.customer?.fullName || t.customer?.name || t.customerName || "",
    workerId: t.workerId,
    workerName: t.worker?.fullName || t.worker?.name || t.workerName || "",
    groupId: t.customer?.groupId || t.groupId || DEFAULT_GROUP_ID,
    amount: amt,
    finalAmount: finalAmt,
    discountPercent: t.discountPercent ?? t.discountValue ?? 0,
    discountAmount: discAmt,
    litres: t.litres || 0,
    fuel: extractFuelType(t),
    paymentType: extractPaymentType(t),
    workerShift: t.worker?.shift || t.workerShift || t.shift || undefined,
    createdAt: t.createdAt || new Date().toISOString(),
  };
};

const mapCustomerPayload = (data: Partial<Customer>) => {
  const payload: any = {
    fullName: data.name,
    mobile: data.phone,
    email: data.email,
    vehicle: data.vehicle,
    groupId: data.groupId === DEFAULT_GROUP_ID ? null : data.groupId,
    status: data.status?.toUpperCase(),
  };
  if (data.password) {
    payload.password = data.password;
  }
  return payload;
};

const mapWorkerPayload = (data: Partial<Worker>) => {
  const payload: any = {
    fullName: data.name,
    mobile: data.phone,
    email: data.email,
    shift: data.shift,
    status: data.status?.toUpperCase(),
  };
  if (data.password) {
    payload.password = data.password;
  }
  return payload;
};

export const adminService = {
  login: async (email: string, password?: string): Promise<{ token: string }> => {
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    if (!response.ok) {
      const message = await extractErrorMessage(response, "Invalid admin credentials");
      throw new Error(message);
    }
    const json = await response.json();
    return json.data;
  },
  globalSearch: async (q: string): Promise<any[]> => {
    return await fetchApi(`/search?q=${encodeURIComponent(q)}`);
  },
  requestPasswordReset: async (email: string): Promise<{ message: string }> => {
    const response = await fetch(`${API_BASE_URL}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim() }),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(json.message || `Request failed (${response.status})`);
    }
    return json;
  },
  resetPassword: async (data: { token: string; password: string; confirmPassword?: string }): Promise<{ message: string }> => {
    const response = await fetch(`${API_BASE_URL}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(json.message || `Reset failed (${response.status})`);
    }
    return json;
  },
  verifyResetToken: async (token: string): Promise<{ valid: boolean; message: string }> => {
    const response = await fetch(`${API_BASE_URL}/auth/verify-reset-token?token=${encodeURIComponent(token.trim())}`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok || !json.valid) {
      throw new Error(json.message || "This password reset link is invalid or has expired.");
    }
    return json;
  },
  getGroupSummary: async (): Promise<GroupSummaryResponse> => fetchApi('/groups/summary'),
  getGroups: async (): Promise<Group[]> => {
    const raw = await fetchApi('/groups');
    return Array.isArray(raw) ? raw.map(mapGroup) : [];
  },
  getGroupsRaw: async (): Promise<{ success: boolean; data: Group[]; stats?: any }> => {
    const raw = await fetchApiRaw('/groups');
    return {
      ...raw,
      data: Array.isArray(raw.data) ? raw.data.map(mapGroup) : [],
    };
  },
  createGroup: async (group: Partial<Group>): Promise<Group> => {
    const raw = await fetchApi('/groups', {
      method: 'POST',
      body: JSON.stringify({
        name: group.name,
        discountPercent: Number(group.discountPercent),
        fuelType: group.fuelType || "All",
        description: group.description,
        isDefault: group.isDefault,
      }),
    });
    return mapGroup(raw);
  },
  updateGroup: async (id: string, group: Partial<Group>): Promise<Group> => {
    const raw = await fetchApi(`/groups/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        name: group.name,
        discountPercent: group.discountPercent !== undefined ? Number(group.discountPercent) : undefined,
        fuelType: group.fuelType || "All",
        description: group.description,
        isDefault: group.isDefault,
        active: group.active,
      }),
    });
    return mapGroup(raw);
  },
  toggleGroupActive: async (id: string): Promise<Group> => {
    const raw = await fetchApi(`/groups/${id}/toggle`, { method: 'PATCH' });
    return mapGroup(raw);
  },
  deleteGroup: async (id: string): Promise<void> => {
    await fetchApi(`/groups/${id}`, { method: 'DELETE' });
  },
  getCustomerSummary: async (): Promise<CustomerSummaryResponse> => fetchApi('/customers/summary'),
  getCustomers: async (params?: CustomerQueryParams): Promise<Customer[]> => {
    const query = new URLSearchParams();
    if (params?.all) query.set('all', 'true');
    if (params?.page) query.set('page', params.page.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    if (params?.search) query.set('search', params.search);
    if (params?.groupId && params.groupId !== 'all') query.set('groupId', params.groupId);
    if (params?.status && params.status !== 'all') query.set('status', params.status);

    const qStr = query.toString() ? `?${query.toString()}` : '';
    const raw = await fetchApi(`/customers${qStr}`);
    return Array.isArray(raw) ? raw.map(mapCustomer) : (raw?.data ? raw.data.map(mapCustomer) : []);
  },
  getCustomersPaginated: async (params?: CustomerQueryParams): Promise<PaginatedCustomers> => {
    const query = new URLSearchParams();
    if (params?.page) query.set('page', params.page.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    if (params?.search) query.set('search', params.search);
    if (params?.groupId && params.groupId !== 'all') query.set('groupId', params.groupId);
    if (params?.status && params.status !== 'all') query.set('status', params.status);

    const qStr = query.toString() ? `?${query.toString()}` : '';
    const json = await fetchApiRaw(`/customers${qStr}`);
    const items = Array.isArray(json.data) ? json.data.map(mapCustomer) : [];
    return {
      customers: items,
      pagination: json.pagination || {
        page: params?.page || 1,
        limit: params?.limit || 10,
        total: items.length,
        totalPages: 1
      }
    };
  },
  createCustomer: async (customer: Partial<Customer>): Promise<Customer> => {
    const raw = await fetchApi('/customers', { method: 'POST', body: JSON.stringify(mapCustomerPayload(customer)) });
    return mapCustomer(raw);
  },
  updateCustomer: async (id: string, customer: Partial<Customer>): Promise<Customer> => {
    const raw = await fetchApi(`/customers/${id}`, { method: 'PUT', body: JSON.stringify(mapCustomerPayload(customer)) });
    return mapCustomer(raw);
  },
  deleteCustomer: async (id: string): Promise<void> => fetchApi(`/customers/${id}`, { method: 'DELETE' }),
  getWorkerSummary: async (): Promise<WorkerSummaryResponse> => fetchApi('/workers/summary'),
  getWorkers: async (params?: WorkerQueryParams): Promise<Worker[]> => {
    const query = new URLSearchParams();
    if (params?.all) query.set('all', 'true');
    if (params?.page) query.set('page', params.page.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    if (params?.search) query.set('search', params.search);
    if (params?.status && params.status !== 'all') query.set('status', params.status);
    if (params?.shift && params.shift !== 'all') query.set('shift', params.shift);
    if (params?.sortBy) query.set('sortBy', params.sortBy);
    if (params?.sortOrder) query.set('sortOrder', params.sortOrder);

    const qStr = query.toString() ? `?${query.toString()}` : '';
    const raw = await fetchApi(`/workers${qStr}`);
    return Array.isArray(raw) ? raw.map(mapWorker) : (raw?.data ? raw.data.map(mapWorker) : []);
  },
  getWorkersPaginated: async (params?: WorkerQueryParams): Promise<PaginatedWorkers> => {
    const query = new URLSearchParams();
    if (params?.page) query.set('page', params.page.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    if (params?.search) query.set('search', params.search);
    if (params?.status && params.status !== 'all') query.set('status', params.status);
    if (params?.shift && params.shift !== 'all') query.set('shift', params.shift);
    if (params?.sortBy) query.set('sortBy', params.sortBy);
    if (params?.sortOrder) query.set('sortOrder', params.sortOrder);

    const qStr = query.toString() ? `?${query.toString()}` : '';
    const json = await fetchApiRaw(`/workers${qStr}`);
    const items = Array.isArray(json.data) ? json.data.map(mapWorker) : [];
    return {
      workers: items,
      pagination: json.pagination || {
        page: params?.page || 1,
        limit: params?.limit || 10,
        total: items.length,
        totalPages: 1
      }
    };
  },
  createWorker: async (worker: Partial<Worker>): Promise<Worker> => {
    const raw = await fetchApi('/workers', { method: 'POST', body: JSON.stringify(mapWorkerPayload(worker)) });
    return mapWorker(raw);
  },
  updateWorker: async (id: string, worker: Partial<Worker>): Promise<Worker> => {
    const raw = await fetchApi(`/workers/${id}`, { method: 'PUT', body: JSON.stringify(mapWorkerPayload(worker)) });
    return mapWorker(raw);
  },
  deleteWorker: async (id: string): Promise<void> => fetchApi(`/workers/${id}`, { method: 'DELETE' }),
  getTransactions: async (): Promise<Transaction[]> => {
    const raw = await fetchApi('/transactions');
    const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.data) ? raw.data : []);
    return list.map(mapTransaction);
  },
  getTodayTransactions: async (): Promise<Transaction[]> => {
    const { start, end } = getLocalTodayBounds();
    const query = new URLSearchParams({
      category: 'transactions',
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      page: '1',
      limit: '200',
    });
    const raw = await fetchApiRaw(`/reports/data?${query.toString()}`);
    const list = Array.isArray(raw?.data) ? raw.data : [];
    return list.map(mapTransaction);
  },
  listAdvertisements: async (): Promise<Advertisement[]> => {
    const data = await fetchApi('/advertisements');
    return Array.isArray(data) ? data : [];
  },

  saveAdvertisement: async (form: FormData, id?: string): Promise<Advertisement> => {
    return fetchApi(id ? `/advertisements/${id}` : '/advertisements', {
      method: id ? 'PUT' : 'POST',
      body: form,
    });
  },

  toggleAdvertisement: async (id: string): Promise<Advertisement> => {
    return fetchApi(`/advertisements/${id}/toggle`, { method: 'PATCH' });
  },

  deleteAdvertisement: async (id: string): Promise<void> => {
    await fetchApiRaw(`/advertisements/${id}`, { method: 'DELETE' });
  },

  getDashboard: async (days: number = 30): Promise<DashboardData> => {
    const raw = await fetchApi(`/dashboard?days=${days}`);
    return {
      ...raw,
      recentTransactions: (raw.recentTransactions || []).map(mapTransaction)
    };
  },
  getNotifications: async (): Promise<Notification[]> => fetchApi('/notifications'),
  markNotificationRead: async (id: string): Promise<Notification> => {
    return fetchApi(`/notifications/${id}/read`, { method: 'PATCH' });
  },
  markAllNotificationsRead: async (): Promise<void> => {
    return fetchApi('/notifications/mark-all-read', { method: 'POST' });
  },
  sendNotification: async (payload: SendNotificationPayload): Promise<SentNotificationResult> => {
    return fetchApi('/notifications/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getStationSettings: async (): Promise<StationSettings | null> => {
    return fetchApi('/stations');
  },
  updateStationSettings: async (data: StationSettings): Promise<StationSettings> => {
    return fetchApi('/stations/default', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  getProfile: async () => fetchApi('/profile'),
  updateProfile: async (data: { name?: string; email?: string; phone?: string; location?: string }): Promise<AdminProfile> => {
    return fetchApi('/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  changePassword: async (data: { currentPassword: string; newPassword: string; confirmPassword: string }): Promise<{ success: boolean; message: string }> => {
    return fetchApiRaw('/profile/password', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  getToday: () => new Date(),
  getReportSummary: async (params?: { startDate?: string; endDate?: string; fuelType?: string | undefined; paymentType?: string | undefined; shift?: string | undefined }): Promise<ReportSummaryResponse> => {
    const query = new URLSearchParams();
    if (params?.startDate) query.set('startDate', params.startDate);
    if (params?.endDate) query.set('endDate', params.endDate);
    if (params?.fuelType && params.fuelType !== 'all') query.set('fuelType', params.fuelType);
    if (params?.paymentType && params.paymentType !== 'all') {
      query.set('paymentType', params.paymentType);
      query.set('paymentMode', params.paymentType);
    }
    if (params?.shift && params.shift !== 'all') query.set('shift', params.shift);
    const qStr = query.toString() ? `?${query.toString()}` : '';
    return fetchApi(`/reports/summary${qStr}`);
  },
  getReportData: async (params: ReportDataParams): Promise<ReportDataResponse> => {
    const query = new URLSearchParams();
    query.set('category', params.category);
    if (params.startDate) query.set('startDate', params.startDate);
    if (params.endDate) query.set('endDate', params.endDate);
    if (params.page) query.set('page', params.page.toString());
    if (params.limit) query.set('limit', params.limit.toString());
    if (params.fuelType && params.fuelType !== 'all') query.set('fuelType', params.fuelType);
    if (params.paymentType && params.paymentType !== 'all') {
      query.set('paymentType', params.paymentType);
      query.set('paymentMode', params.paymentType);
    }
    if (params.shift && params.shift !== 'all') query.set('shift', params.shift);
    const qStr = `?${query.toString()}`;
    const raw = await fetchApiRaw(`/reports/data${qStr}`);
    return {
      data: Array.isArray(raw.data) ? raw.data : [],
      pagination: raw.pagination || {
        page: params.page || 1,
        limit: params.limit || 10,
        total: (raw.data || []).length,
        totalPages: 1,
      },
    };
  },
  exportReport: async (params: ExportReportParams): Promise<void> => {
    const query = new URLSearchParams();
    query.set('category', params.category);
    if (params.startDate) query.set('startDate', params.startDate);
    if (params.endDate) query.set('endDate', params.endDate);
    if (params.fuelType && params.fuelType !== 'all') query.set('fuelType', params.fuelType);
    if (params.paymentType && params.paymentType !== 'all') {
      query.set('paymentType', params.paymentType);
      query.set('paymentMode', params.paymentType);
    }
    if (params.shift && params.shift !== 'all') query.set('shift', params.shift);
    query.set('format', params.format);

    const currentToken = typeof window !== 'undefined' ? (localStorage.getItem('adminToken') || '') : '';
    const headers: Record<string, string> = {};
    if (currentToken) {
      headers['Authorization'] = `Bearer ${currentToken}`;
    }

    const response = await fetch(`${API_BASE_URL}/reports/export?${query.toString()}`, {
      headers,
    });

    if (!response.ok) {
      const errText = await response.text();
      let msg = 'Nothing to export for this range.';
      try {
        const parsed = JSON.parse(errText);
        if (parsed.message) msg = parsed.message;
      } catch {
        // default
      }
      throw new Error(msg);
    }

    const blob = await response.blob();
    const disposition = response.headers.get('content-disposition');
    let filename = `${params.category}-report.${params.format === 'csv' ? 'csv' : 'xlsx'}`;
    if (disposition) {
      const match = disposition.match(/filename="?([^";]+)"?/);
      if (match && match[1]) {
        filename = match[1];
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },
  getShifts: async (): Promise<ShiftConfig[]> => {
    const json = await fetchApiRaw('/shifts');
    const list = extractShiftList(json);
    return list.map((item: any, idx: number) => mapShift(item, idx));
  },
  updateShift: async (
    id: string,
    shift: Pick<ShiftConfig, "name" | "startTime" | "endTime">,
  ): Promise<ShiftConfig> => {
    const body = JSON.stringify({
      name: shift.name.trim(),
      startTime: shift.startTime,
      endTime: shift.endTime,
    });
    let json: any;
    try {
      json = await fetchApiRaw(`/shifts/${id}`, {
        method: 'PUT',
        body,
      });
    } catch (err: any) {
      if (err?.status === 404 || err?.status === 405) {
        json = await fetchApiRaw(`/shifts/${id}`, {
          method: 'PATCH',
          body,
        });
      } else {
        throw err;
      }
    }
    return mapShift(json?.data ?? json, 0);
  },
  updateShifts: async (shifts: ShiftConfig[]): Promise<ShiftConfig[]> => {
    const payload = {
      shifts: shifts.map((s) => ({
        ...(s.id ? { id: s.id } : {}),
        ...(s.key ? { key: s.key } : {}),
        name: s.name.trim(),
        startTime: s.startTime,
        endTime: s.endTime,
      })),
    };
    try {
      const json = await fetchApiRaw('/shifts', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      const list = extractShiftList(json);
      return list.map((item: any, idx: number) => mapShift(item, idx));
    } catch (err: any) {
      if ((err?.status === 404 || err?.status === 405) && shifts.every((s) => Boolean(s.id))) {
        return await Promise.all(
          shifts.map((s) =>
            adminService.updateShift(s.id, {
              name: s.name,
              startTime: s.startTime,
              endTime: s.endTime,
            }),
          ),
        );
      }
      throw err;
    }
  },
};

export { DEFAULT_GROUP_ID };

/* ---------- formatting helpers ---------- */

export const formatCurrency = (value: number | null | undefined) =>
  `₹${Math.round(value || 0).toLocaleString("en-IN")}`;

export const formatNumber = (value: number | null | undefined) => (value || 0).toLocaleString("en-IN");

export const formatDate = (value: string | null) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    })
    : "—";

export const formatDateTime = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    })
    : "—";

const TODAY = new Date();
export const relativeDays = (value: string | null) => {
  if (!value) return "Never";
  const diff = Math.floor((TODAY.getTime() - new Date(value).getTime()) / 86400000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 30) return `${diff} days ago`;
  return `${Math.floor(diff / 30)} mo ago`;
};

const dayKey = (value: string) => value.slice(0, 10);
export const todayKey = () => TODAY.toISOString().slice(0, 10);

/* ---------- analytics ---------- */

export interface Overview {
  totalCustomers: number;
  totalWorkers: number;
  activeWorkers: number;
  totalGroups: number;
  totalTransactions: number;
  totalDiscount: number;
  totalRevenue: number;
  todayTransactions: number;
  todayDiscount: number;
  newRegistrations7d: number;
  activeCustomers: number;
  usedPumpCustomers: number;
  unassignedCustomers: number;
  avgDiscountPercent: number;
}

export function buildOverview(
  customers: Customer[],
  workers: Worker[],
  groups: Group[],
  transactions: Transaction[],
): Overview {
  const tk = todayKey();
  const totalDiscount = transactions.reduce((s, t) => s + (t.discountAmount || 0), 0);
  const totalRevenue = transactions.reduce((s, t) => s + (t.amount || 0), 0);
  return {
    totalCustomers: customers.length,
    totalWorkers: workers.length,
    activeWorkers: workers.filter((w) => w.status === "active").length,
    totalGroups: groups.filter((g) => g.active).length,
    totalTransactions: transactions.length,
    totalDiscount,
    totalRevenue,
    todayTransactions: transactions.filter((t) => dayKey(t.createdAt) === tk).length,
    todayDiscount: transactions
      .filter((t) => dayKey(t.createdAt) === tk)
      .reduce((s, t) => s + (t.discountAmount || 0), 0),
    newRegistrations7d: customers.filter(
      (c) => TODAY.getTime() - new Date(c.registeredAt).getTime() <= 7 * 86400000,
    ).length,
    activeCustomers: customers.filter((c) => c.status === "active").length,
    usedPumpCustomers: customers.filter((c) => c.transactions > 0).length,
    unassignedCustomers: customers.filter((c) => c.groupId === DEFAULT_GROUP_ID).length,
    avgDiscountPercent: totalRevenue ? (totalDiscount / totalRevenue) * 100 : 0,
  };
}

export function buildSeries(
  customers: Customer[],
  transactions: Transaction[],
  days: number,
): SeriesPoint[] {
  const buckets = new Map<string, SeriesPoint>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(TODAY.getTime() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    buckets.set(key, {
      date: key,
      label: d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
      transactions: 0,
      discount: 0,
      registrations: 0,
      revenue: 0,
    });
  }
  transactions.forEach((t) => {
    const b = buckets.get(dayKey(t.createdAt));
    if (!b) return;
    b.transactions += 1;
    b.discount += (t.discountAmount || 0);
    b.revenue += (t.amount || 0);
  });
  customers.forEach((c) => {
    const b = buckets.get(dayKey(c.registeredAt));
    if (b) b.registrations += 1;
  });
  return [...buckets.values()];
}

export function groupDistribution(customers: Customer[], groups: Group[], transactions: Transaction[]) {
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    discountPercent: g.discountPercent,
    active: g.active,
    customers: customers.filter((c) => c.groupId === g.id).length,
    discountGenerated: transactions
      .filter((t) => t.groupId === g.id)
      .reduce((s, t) => s + (t.discountAmount || 0), 0),
    transactions: transactions.filter((t) => t.groupId === g.id).length,
  }));
}

export function workerActivity(workers: Worker[]) {
  return [...workers]
    .sort((a, b) => (b.scans || 0) - (a.scans || 0))
    .map((w) => ({ name: w.name.split(" ")[0], scans: w.scans, transactions: w.transactions }));
}

export type RangeKey = "today" | "week" | "month" | "quarter" | "custom";

export function rangeBounds(range: RangeKey, from?: string, to?: string) {
  const now = new Date();
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (range === "week") start.setDate(start.getDate() - 6);
  if (range === "month") start.setDate(start.getDate() - 29);
  if (range === "quarter") start.setDate(start.getDate() - 89);
  if (range === "custom") {
    const customStart = from ? new Date(`${from}T00:00:00`) : start;
    const customEnd = to ? new Date(`${to}T23:59:59.999`) : end;
    const validStart = isNaN(customStart.getTime()) ? start : customStart;
    const validEnd = isNaN(customEnd.getTime()) ? end : customEnd;
    if (validStart.getTime() > validEnd.getTime()) {
      const swappedStart = new Date(validEnd);
      swappedStart.setHours(0, 0, 0, 0);
      const swappedEnd = new Date(validStart);
      swappedEnd.setHours(23, 59, 59, 999);
      return { start: swappedStart, end: swappedEnd };
    }
    return { start: validStart, end: validEnd };
  }
  return { start, end };
}

export function inRange(value: string, bounds: { start: Date; end: Date }) {
  const t = new Date(value).getTime();
  return t >= bounds.start.getTime() && t <= bounds.end.getTime();
}

export function exportCsv(filename: string, rows: Record<string, string | number>[]) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]!);
  const body = rows.map((r) =>
    headers
      .map((h) => {
        const v = String(r[h] ?? "");
        return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
      })
      .join(","),
  );
  const csv = [headers.join(","), ...body].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

