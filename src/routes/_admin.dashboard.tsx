import { Link, createFileRoute } from "@tanstack/react-router";
import {
  AlertCircle,
  BadgePercent,
  CalendarClock,
  Clock,
  Users,
  Wrench,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DonutChart,
  HorizontalBarChart,
  TrendAreaChart,
} from "@/components/admin/charts";
import { DataTable, type Column } from "@/components/admin/DataTable";
import {
  FuelBadge,
  PageHeader,
  Panel,
  PaymentTypeBadge,
  StatCard,
  StatusBadge,
} from "@/components/admin/primitives";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAdmin } from "@/lib/admin-store";
import {
  adminService,
  buildOverview,
  buildSeries,
  detectCurrentShift,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatNumber,
  formatTime12h,
  groupDistribution,
  isLocalToday,
  workerActivity,
  type DashboardData,
  type ShiftConfig,
} from "@/services/adminService";
import type { Transaction } from "@/services/types";

export const Route = createFileRoute("/_admin/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — FuelPoint Admin" },
      {
        name: "description",
        content: "Live analytics for scans, discounts, customer registrations and worker activity.",
      },
      { property: "og:title", content: "Dashboard — FuelPoint Admin" },
      {
        property: "og:description",
        content: "Live petrol pump analytics: scans, discounts, registrations and workers.",
      },
    ],
  }),
  component: DashboardPage,
});

const ranges = [
  { key: 7, label: "7 days" },
  { key: 30, label: "30 days" },
  { key: 90, label: "90 days" },
] as const;

interface TodayWorkerRow {
  id: string;
  name: string;
  shift: string;
  status: string;
  transactions: number;
  totalSales: number;
  discountGiven: number;
  netCollected: number;
}

interface DashboardTransactionRow extends Transaction {
  resolvedWorkerName: string;
  resolvedShift: string;
  netAmount: number;
}

function DashboardPage() {
  const { customers, workers, groups, shifts, transactions } = useAdmin();
  const [days, setDays] = useState<number>(30);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [todayTxns, setTodayTxns] = useState<Transaction[]>([]);
  const [isLoadingToday, setIsLoadingToday] = useState<boolean>(true);
  const [shiftFilter, setShiftFilter] = useState<string>("all");
  const [txnScope, setTxnScope] = useState<"today" | "recent">("today");
  const [selectedWorkerRow, setSelectedWorkerRow] = useState<TodayWorkerRow | null>(null);

  const fetchDashboard = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await adminService.getDashboard(days);
      setDashboardData(data);
    } catch (err) {
      console.error("Failed to load dashboard data:", err);
    } finally {
      setIsLoading(false);
    }
  }, [days]);

  const fetchTodayTransactions = useCallback(async () => {
    setIsLoadingToday(true);
    try {
      const list = await adminService.getTodayTransactions();
      setTodayTxns(list);
    } catch (err) {
      console.error("Failed to load today's transactions:", err);
    } finally {
      setIsLoadingToday(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  useEffect(() => {
    fetchTodayTransactions();
  }, [fetchTodayTransactions]);

  // Fallback to client-computed overview if dashboard API is loading initially
  const fallbackOverview = useMemo(() => {
    const cutoff = adminService.getToday().getTime() - days * 86400000;
    const periodCustomers = customers.filter((c) => new Date(c.registeredAt).getTime() >= cutoff);
    const periodTransactions = transactions.filter((t) => new Date(t.createdAt).getTime() >= cutoff);
    return buildOverview(periodCustomers, workers, groups, periodTransactions);
  }, [customers, workers, groups, transactions, days]);

  const fallbackSeries = useMemo(
    () => buildSeries(customers, transactions, days),
    [customers, transactions, days],
  );
  const fallbackDist = useMemo(
    () => groupDistribution(customers, groups, transactions).filter((g) => g.customers > 0),
    [customers, groups, transactions],
  );
  const fallbackActivity = useMemo(() => workerActivity(workers).slice(0, 8), [workers]);
  const fallbackRecent = transactions.slice(0, 8);

  const overview = dashboardData?.overview || fallbackOverview;
  const series = dashboardData?.series || fallbackSeries;
  const dist = dashboardData?.groupDistribution || fallbackDist;
  const activity = dashboardData?.workerActivity || fallbackActivity;
  const recent = dashboardData?.recentTransactions || fallbackRecent;

  const deltaRegistrations = dashboardData?.overview?.deltaRegistrations ?? 0;
  const deltaDiscount = dashboardData?.overview?.deltaDiscount ?? 0;

  // Dynamic shift options strictly from backend shifts or backend workers
  const shiftOptions = useMemo<ShiftConfig[]>(() => {
    const configured = shifts.filter((s) => s.name.trim().length > 0);
    if (configured.length > 0) return configured;

    const derived = Array.from(
      new Set(workers.map((w) => w.shift?.trim()).filter((v): v is string => Boolean(v))),
    );
    return derived.map((name, i) => ({
      id: `derived-shift-${i + 1}`,
      name,
      startTime: "",
      endTime: "",
    }));
  }, [shifts, workers]);

  const currentShift = useMemo(() => detectCurrentShift(shifts), [shifts]);

  const activeShiftName = useMemo<string | null>(() => {
    if (shiftFilter === "all") return null;
    if (shiftFilter === "current") return currentShift?.name ?? null;
    return shiftFilter;
  }, [shiftFilter, currentShift]);

  const shiftTimingMap = useMemo(() => {
    const map = new Map<string, string>();
    shiftOptions.forEach((s) => {
      const start = formatTime12h(s.startTime);
      const end = formatTime12h(s.endTime);
      if (start && end) {
        map.set(s.name.trim().toLowerCase(), `${start} – ${end}`);
      }
    });
    return map;
  }, [shiftOptions]);

  const resolveWorkerInfo = useCallback(
    (t: Transaction) => {
      const matchedWorker =
        workers.find((w) => t.workerId && w.id === t.workerId) ||
        workers.find(
          (w) => t.workerName && w.name.trim().toLowerCase() === t.workerName.trim().toLowerCase(),
        );
      return {
        workerId: matchedWorker?.id || t.workerId || "",
        workerName: matchedWorker?.name || t.workerName || "Unknown",
        workerShift: matchedWorker?.shift || t.workerShift || "",
        workerStatus: matchedWorker?.status || "active",
      };
    },
    [workers],
  );

  // Deduplicated today's transactions from backend
  const mergedTodayTransactions = useMemo<Transaction[]>(() => {
    const byId = new Map<string, Transaction>();
    todayTxns.forEach((t) => {
      if (t.id) byId.set(t.id, t);
    });
    const supplemental = [...transactions, ...(dashboardData?.recentTransactions || [])];
    supplemental.forEach((t) => {
      if (t.id && isLocalToday(t.createdAt) && !byId.has(t.id)) {
        byId.set(t.id, t);
      }
    });
    return [...byId.values()].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [todayTxns, transactions, dashboardData]);

  const filteredTodayTransactions = useMemo<DashboardTransactionRow[]>(() => {
    if (shiftFilter === "current" && !currentShift) return [];
    return mergedTodayTransactions
      .map((t) => {
        const info = resolveWorkerInfo(t);
        const net =
          t.finalAmount !== undefined
            ? t.finalAmount
            : Math.max(0, (t.amount || 0) - (t.discountAmount || 0));
        return {
          ...t,
          resolvedWorkerName: info.workerName,
          resolvedShift: info.workerShift,
          netAmount: net,
        };
      })
      .filter((t) => {
        if (!activeShiftName) return true;
        return t.resolvedShift.trim().toLowerCase() === activeShiftName.trim().toLowerCase();
      });
  }, [mergedTodayTransactions, resolveWorkerInfo, shiftFilter, currentShift, activeShiftName]);

  const filteredRecentTransactions = useMemo<DashboardTransactionRow[]>(() => {
    if (shiftFilter === "current" && !currentShift) return [];
    return recent
      .map((t) => {
        const info = resolveWorkerInfo(t);
        const net =
          t.finalAmount !== undefined
            ? t.finalAmount
            : Math.max(0, (t.amount || 0) - (t.discountAmount || 0));
        return {
          ...t,
          resolvedWorkerName: info.workerName,
          resolvedShift: info.workerShift,
          netAmount: net,
        };
      })
      .filter((t) => {
        if (!activeShiftName) return true;
        return t.resolvedShift.trim().toLowerCase() === activeShiftName.trim().toLowerCase();
      });
  }, [recent, resolveWorkerInfo, shiftFilter, currentShift, activeShiftName]);

  // Table 1: Per-worker earnings & discounts for today (filtered by shift)
  const todayWorkerRows = useMemo<TodayWorkerRow[]>(() => {
    if (shiftFilter === "current" && !currentShift) return [];

    const rowMap = new Map<string, TodayWorkerRow>();

    workers.forEach((w) => {
      if (
        activeShiftName &&
        (w.shift || "").trim().toLowerCase() !== activeShiftName.trim().toLowerCase()
      ) {
        return;
      }
      rowMap.set(w.id, {
        id: w.id,
        name: w.name,
        shift: w.shift || "—",
        status: w.status,
        transactions: 0,
        totalSales: 0,
        discountGiven: 0,
        netCollected: 0,
      });
    });

    filteredTodayTransactions.forEach((t) => {
      const info = resolveWorkerInfo(t);
      const key = info.workerId || `name:${info.workerName.toLowerCase()}`;
      const existing = rowMap.get(key) ?? {
        id: info.workerId || key,
        name: info.workerName,
        shift: info.workerShift || "—",
        status: info.workerStatus,
        transactions: 0,
        totalSales: 0,
        discountGiven: 0,
        netCollected: 0,
      };
      existing.transactions += 1;
      existing.totalSales += Number(t.amount || 0);
      existing.discountGiven += Number(t.discountAmount || 0);
      existing.netCollected += Number(t.netAmount || 0);
      rowMap.set(key, existing);
    });

    return [...rowMap.values()].sort((a, b) => {
      if (b.netCollected !== a.netCollected) return b.netCollected - a.netCollected;
      if (b.transactions !== a.transactions) return b.transactions - a.transactions;
      return a.name.localeCompare(b.name);
    });
  }, [workers, filteredTodayTransactions, resolveWorkerInfo, shiftFilter, currentShift, activeShiftName]);

  const todayShiftTotals = useMemo(
    () =>
      filteredTodayTransactions.reduce(
        (acc, t) => {
          acc.transactions += 1;
          acc.totalSales += Number(t.amount || 0);
          acc.discountGiven += Number(t.discountAmount || 0);
          acc.netCollected += Number(t.netAmount || 0);
          return acc;
        },
        { transactions: 0, totalSales: 0, discountGiven: 0, netCollected: 0 },
      ),
    [filteredTodayTransactions],
  );

  const workerColumns: Column<TodayWorkerRow>[] = [
    {
      key: "name",
      header: "Worker",
      sortValue: (r) => r.name,
      render: (r) => (
        <div className="flex items-center gap-3">
          <span className="gradient-brand flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-primary-foreground">
            {r.name
              .split(" ")
              .map((n) => n[0])
              .join("")
              .slice(0, 2)}
          </span>
          <span className="font-medium text-foreground">{r.name}</span>
        </div>
      ),
    },
    {
      key: "shift",
      header: "Shift",
      sortValue: (r) => r.shift,
      render: (r) => {
        const timing = shiftTimingMap.get(r.shift.trim().toLowerCase());
        return (
          <div>
            <span className="text-sm">{r.shift}</span>
            {timing && <p className="text-[11px] text-muted-foreground">{timing}</p>}
          </div>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: "transactions",
      header: "Transactions",
      align: "right",
      sortValue: (r) => r.transactions,
      render: (r) => formatNumber(r.transactions),
    },
    {
      key: "totalSales",
      header: "Total sales",
      align: "right",
      sortValue: (r) => r.totalSales,
      render: (r) => <span className="font-medium">{formatCurrency(r.totalSales)}</span>,
    },
    {
      key: "discountGiven",
      header: "Discount given",
      align: "right",
      sortValue: (r) => r.discountGiven,
      render: (r) => (
        <span className="font-medium text-teal">−{formatCurrency(r.discountGiven)}</span>
      ),
    },
    {
      key: "netCollected",
      header: "Net collected",
      align: "right",
      sortValue: (r) => r.netCollected,
      render: (r) => (
        <span className="font-semibold text-foreground">{formatCurrency(r.netCollected)}</span>
      ),
    },
  ];

  const txnColumns: Column<DashboardTransactionRow>[] = [
    {
      key: "date",
      header: "Date",
      sortValue: (t) => t.createdAt,
      render: (t) => <span className="text-xs text-muted-foreground">{formatDateTime(t.createdAt)}</span>,
    },
    {
      key: "customer",
      header: "Customer",
      sortValue: (t) => t.customerName,
      render: (t) => <span className="font-medium text-foreground">{t.customerName || "Unknown"}</span>,
    },
    {
      key: "worker",
      header: "Worker",
      sortValue: (t) => t.resolvedWorkerName,
      render: (t) => (
        <div>
          <span className="text-sm text-foreground">{t.resolvedWorkerName}</span>
          {t.resolvedShift && (
            <p className="text-[11px] text-muted-foreground">{t.resolvedShift} shift</p>
          )}
        </div>
      ),
    },
    {
      key: "fuel",
      header: "Fuel",
      sortValue: (t) => String(t.fuel ?? ""),
      render: (t) => (t.fuel ? <FuelBadge fuel={t.fuel} /> : <span className="text-muted-foreground">—</span>),
    },
    {
      key: "payment",
      header: "Payment",
      sortValue: (t) => String(t.paymentType ?? ""),
      render: (t) =>
        t.paymentType ? (
          <PaymentTypeBadge paymentType={t.paymentType} />
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      sortValue: (t) => t.amount,
      render: (t) => <span className="font-medium">{formatCurrency(t.amount)}</span>,
    },
    {
      key: "discount",
      header: "Discount",
      align: "right",
      sortValue: (t) => t.discountAmount,
      render: (t) => (
        <span className="font-medium text-teal">
          −{formatCurrency(t.discountAmount)}
          {t.discountPercent != null ? ` (${t.discountPercent}%)` : ""}
        </span>
      ),
    },
    {
      key: "net",
      header: "Net paid",
      align: "right",
      sortValue: (t) => t.netAmount,
      render: (t) => (
        <span className="font-semibold text-foreground">{formatCurrency(t.netAmount)}</span>
      ),
    },
  ];

  const activeTransactionRows =
    txnScope === "today" ? filteredTodayTransactions : filteredRecentTransactions;

  const selectedWorkerProfile = useMemo(
    () =>
      selectedWorkerRow
        ? workers.find((w) => w.id === selectedWorkerRow.id) ?? null
        : null,
    [selectedWorkerRow, workers],
  );

  const selectedWorkerTodayTxns = useMemo(() => {
    if (!selectedWorkerRow) return [];
    return filteredTodayTransactions.filter(
      (t) =>
        (t.workerId && t.workerId === selectedWorkerRow.id) ||
        t.resolvedWorkerName.trim().toLowerCase() ===
          selectedWorkerRow.name.trim().toLowerCase(),
    );
  }, [selectedWorkerRow, filteredTodayTransactions]);

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Performance of scans, discounts and customer growth across your pump network."
        actions={
          <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1">
            {ranges.map((r) => (
              <button
                key={r.key}
                onClick={() => setDays(r.key)}
                className={
                  days === r.key
                    ? "rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                    : "rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted"
                }
              >
                {r.label}
              </button>
            ))}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total customers"
          value={formatNumber(overview.totalCustomers)}
          icon={Users}
          delta={deltaRegistrations}
          hint="in this period"
          to="/customers"
        />
        <StatCard
          label="Total workers"
          value={formatNumber(overview.totalWorkers)}
          icon={Wrench}
          tone="teal"
          hint={`${overview.activeWorkers} active now`}
          to="/workers"
        />
        <StatCard
          label="Total discount given"
          value={formatCurrency(overview.totalDiscount)}
          icon={BadgePercent}
          tone="teal"
          delta={deltaDiscount}
          hint={`avg ${(overview.avgDiscountPercent || 0).toFixed(2)}% of sales`}
          to="/reports"
        />
        <StatCard
          label="Today's transactions"
          value={formatNumber(overview.todayTransactions)}
          icon={CalendarClock}
          hint={`${formatCurrency(overview.todayDiscount)} discount today`}
          to="/reports"
        />
      </div>

      <div className="mt-6 space-y-6">
        {/* Table 1: Today's Worker Earnings & Discounts */}
        <Panel
          title="Today's worker earnings & discounts"
          description={
            activeShiftName
              ? `Per-worker sales and discounts today for ${activeShiftName} shift`
              : "Per-worker sales, discounts given, and net collections for today"
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Select value={shiftFilter} onValueChange={setShiftFilter}>
                <SelectTrigger className="h-9 w-48 text-xs">
                  <div className="flex items-center gap-1.5 truncate">
                    <Clock className="size-3.5 shrink-0 text-muted-foreground" />
                    <SelectValue placeholder="All shifts" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All shifts</SelectItem>
                  <SelectItem value="current">
                    Current shift{currentShift ? ` (${currentShift.name})` : ""}
                  </SelectItem>
                  {shiftOptions.map((opt) => (
                    <SelectItem key={opt.id} value={opt.name}>
                      {opt.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button asChild variant="outline" size="sm">
                <Link to="/workers">Manage workers</Link>
              </Button>
            </div>
          }
        >
          {shiftFilter === "current" && !currentShift && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-foreground">
              <span className="flex items-center gap-1.5">
                <AlertCircle className="size-3.5 text-warning shrink-0" />
                Current shift cannot be detected because shift start/end timings are not configured yet.
              </span>
              <Link
                to="/settings"
                className="font-semibold text-primary hover:underline"
              >
                Configure shifts in Settings →
              </Link>
            </div>
          )}

          <DataTable
            rows={todayWorkerRows}
            columns={workerColumns}
            pageSize={10}
            isLoading={isLoadingToday}
            emptyMessage="No worker activity found for the selected shift today."
            onRowClick={(row) => setSelectedWorkerRow(row)}
          />

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 sm:grid-cols-4">
            <div className="rounded-lg bg-muted/40 px-3 py-2.5">
              <p className="text-xs text-muted-foreground">Today&apos;s Txns</p>
              <p className="mt-0.5 text-sm font-semibold text-foreground">
                {formatNumber(todayShiftTotals.transactions)}
              </p>
            </div>
            <div className="rounded-lg bg-muted/40 px-3 py-2.5">
              <p className="text-xs text-muted-foreground">Total Sales</p>
              <p className="mt-0.5 text-sm font-semibold text-foreground">
                {formatCurrency(todayShiftTotals.totalSales)}
              </p>
            </div>
            <div className="rounded-lg bg-muted/40 px-3 py-2.5">
              <p className="text-xs text-muted-foreground">Discount Given</p>
              <p className="mt-0.5 text-sm font-semibold text-teal">
                −{formatCurrency(todayShiftTotals.discountGiven)}
              </p>
            </div>
            <div className="rounded-lg bg-muted/40 px-3 py-2.5">
              <p className="text-xs text-muted-foreground">Net Collected</p>
              <p className="mt-0.5 text-sm font-bold text-foreground">
                {formatCurrency(todayShiftTotals.netCollected)}
              </p>
            </div>
          </div>
        </Panel>

        <div className="grid gap-6 lg:grid-cols-3">
          <Panel
            title="Transactions & scans over time"
            description={`Daily scan volume for the last ${days} days`}
            className="lg:col-span-2"
          >
            <TrendAreaChart data={series} dataKey="transactions" height={280} />
          </Panel>
          <Panel
            title="Group-wise customers"
            description="Distribution across discount groups"
            actions={
              <div className="flex h-6 items-center rounded bg-muted px-2 text-xs font-semibold text-muted-foreground">
                {groups.length} groups
              </div>
            }
          >
            <DonutChart
              data={dist.map((g) => ({ name: g.name, value: g.customers }))}
              height={280}
            />
          </Panel>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Discount given over time" description="Rupees discounted per day">
            <TrendAreaChart
              data={series}
              dataKey="discount"
              color="var(--teal)"
              height={280}
              valueFormatter={formatCurrency}
            />
          </Panel>
          <Panel title="Worker scanning activity" description="Top performers by scans">
            <HorizontalBarChart
              data={activity}
              dataKey="scans"
              height={280}
              color="var(--primary)"
            />
          </Panel>
        </div>

        {/* Table 2: Today's / Recent Transactions */}
        <Panel
          title={txnScope === "today" ? "Today's transactions" : "Recent transactions"}
          description={
            activeShiftName
              ? `Transactions filtered by ${activeShiftName} shift`
              : txnScope === "today"
                ? "All pump transactions recorded today"
                : "Latest scans processed at the pump"
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg border border-border bg-background p-0.5">
                <button
                  type="button"
                  onClick={() => setTxnScope("today")}
                  className={
                    txnScope === "today"
                      ? "rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground cursor-pointer"
                      : "rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted cursor-pointer"
                  }
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setTxnScope("recent")}
                  className={
                    txnScope === "recent"
                      ? "rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground cursor-pointer"
                      : "rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted cursor-pointer"
                  }
                >
                  All recent
                </button>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to="/reports">View reports</Link>
              </Button>
            </div>
          }
        >
          <DataTable
            rows={activeTransactionRows}
            columns={txnColumns}
            pageSize={10}
            isLoading={txnScope === "today" ? isLoadingToday : isLoading}
            emptyMessage={
              txnScope === "today"
                ? "No transactions recorded today for the selected shift."
                : "No recent transactions found for the selected shift."
            }
          />
        </Panel>
      </div>

      <Dialog
        open={!!selectedWorkerRow}
        onOpenChange={(o) => !o && setSelectedWorkerRow(null)}
      >
        <DialogContent className="sm:max-w-xl">
          {selectedWorkerRow && (
            <>
              <DialogHeader>
                <DialogTitle>{selectedWorkerRow.name}</DialogTitle>
                <DialogDescription>
                  {[
                    selectedWorkerProfile?.email,
                    selectedWorkerProfile?.phone,
                    `${selectedWorkerRow.shift} shift${
                      shiftTimingMap.get(selectedWorkerRow.shift.trim().toLowerCase())
                        ? ` (${shiftTimingMap.get(selectedWorkerRow.shift.trim().toLowerCase())})`
                        : ""
                    }`,
                    selectedWorkerProfile?.joinedAt
                      ? `joined ${formatDate(selectedWorkerProfile.joinedAt)}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Today&apos;s Txns</p>
                  <p className="mt-1 text-sm font-semibold text-foreground">
                    {formatNumber(selectedWorkerRow.transactions)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Total Sales</p>
                  <p className="mt-1 text-sm font-semibold text-foreground">
                    {formatCurrency(selectedWorkerRow.totalSales)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Discount Given</p>
                  <p className="mt-1 text-sm font-semibold text-teal">
                    −{formatCurrency(selectedWorkerRow.discountGiven)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Net Collected</p>
                  <p className="mt-1 text-sm font-bold text-foreground">
                    {formatCurrency(selectedWorkerRow.netCollected)}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-border">
                <p className="border-b border-border px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase">
                  Today&apos;s transactions
                </p>
                <ul className="scrollbar-thin max-h-64 divide-y divide-border overflow-y-auto">
                  {selectedWorkerTodayTxns.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                    >
                      <span>
                        <span className="font-medium text-foreground">
                          {t.customerName || "Unknown"}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          <span>{formatDateTime(t.createdAt)}</span>
                          <FuelBadge fuel={t.fuel} />
                          <PaymentTypeBadge paymentType={t.paymentType} />
                        </span>
                      </span>
                      <span className="text-right">
                        <span className="font-semibold text-foreground">
                          {formatCurrency(t.netAmount)}
                        </span>
                        <span className="block text-xs text-teal">
                          −{formatCurrency(t.discountAmount)}
                          {t.discountPercent != null ? ` (${t.discountPercent}%)` : ""}
                        </span>
                      </span>
                    </li>
                  ))}
                  {selectedWorkerTodayTxns.length === 0 && (
                    <li className="px-4 py-6 text-center text-sm text-muted-foreground">
                      No transactions recorded today.
                    </li>
                  )}
                </ul>
              </div>

              <div className="flex items-center justify-between gap-3">
                <StatusBadge status={selectedWorkerRow.status} />
                <Button variant="default" onClick={() => setSelectedWorkerRow(null)}>
                  Close
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
