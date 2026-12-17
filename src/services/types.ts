export const DEFAULT_GROUP_ID = "grp-default";
export type GroupId = string;

export type FuelType = "Petrol" | "Diesel" | "CNG";
export type GroupFuelType = "All" | FuelType;
export type PaymentType = "Cash" | "UPI" | "Card" | "Online";

export interface Group {
  id: GroupId;
  name: string;
  discountPercent: number;
  fuelType?: GroupFuelType | undefined;
  description: string;
  active: boolean;
  createdAt: string;
  isDefault?: boolean;
  isDeleted?: boolean;
  customersCount?: number;
  transactionsCount?: number;
  discountGenerated?: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  vehicle: string;
  groupId: GroupId;
  registeredAt: string;
  lastActivity: string | null;
  transactions: number;
  totalSpend: number;
  discountReceived: number;
  status: "active" | "inactive" | "pending";
  password?: string;
  transactionsList?: any[];
}

export interface ShiftConfig {
  id: string;
  key?: string | undefined;
  name: string;
  startTime: string;
  endTime: string;
}

export interface Worker {
  id: string;
  name: string;
  email: string;
  phone: string;
  password?: string;
  shift: string;
  status: "active" | "offline" | "suspended";
  joinedAt: string;
  scans: number;
  customersScanned: number;
  transactions: number;
  discountProcessed: number;
  lastActivity: string;
  transactionsList?: Transaction[] | undefined;
}

export interface Transaction {
  id: string;
  customerId: string;
  customerName: string;
  workerId: string;
  workerName: string;
  groupId: GroupId;
  amount: number;
  finalAmount?: number | undefined;
  discountPercent: number;
  discountAmount: number;
  litres: number;
  fuel?: FuelType | string | undefined;
  paymentType?: PaymentType | string | undefined;
  workerShift?: string | undefined;
  createdAt: string;
}

export interface Notification {
  id: string;
  type: "registration" | "group" | "worker" | "system" | "announcement" | "advertisement" | string;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  customerId?: string;
  audience?: "USER" | "CUSTOMER" | "WORKER" | "ALL" | "ADMIN";
  deliveryStatus?: "PENDING" | "SCHEDULED" | "PROCESSING" | "SENT" | "PARTIAL" | "FAILED";
  totalTargets?: number | null;
  successCount?: number | null;
  failureCount?: number | null;
}

export interface AdminProfile {
  name: string;
  email: string;
  phone: string;
  role: string;
  location: string;
  joinedAt: string;
  initials: string;
}

export interface SeriesPoint {
  [key: string]: string | number;
  date: string;
  label: string;
  transactions: number;
  discount: number;
  registrations: number;
  revenue: number;
}
