import { createFileRoute } from "@tanstack/react-router";
import { Clock, Download, FileSpreadsheet, Loader2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/admin/DataTable";
import {
  FuelBadge,
  PageHeader,
  Panel,
  PaymentTypeBadge,
  StatCard,
  StatusBadge,
} from "@/components/admin/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAdmin } from "@/lib/admin-store";
import {
  adminService,
  detectCurrentShift,
  exportCsv,
  extractFuelType,
  extractPaymentType,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatNumber,
  formatTime12h,
  FUEL_TYPE_OPTIONS,
  PAYMENT_TYPE_OPTIONS,
  rangeBounds,
  type Pagination,
  type RangeKey,
  type ReportSummaryResponse,
  type ShiftConfig,
} from "@/services/adminService";

export const Route = createFileRoute("/_admin/reports")({
  head: () => ({
    meta: [
      { title: "Reports — Vardan FuelOps Admin" },
      {
        name: "description",
        content:
          "Customer, worker, transaction, discount and group reports with date ranges and CSV export.",
      },
      { property: "og:title", content: "Reports — Vardan FuelOps Admin" },
      {
        property: "og:description",
        content: "Date-ranged petrol pump reports with summary metrics and CSV export.",
      },
    ],
  }),
  component: ReportsPage,
});

const rangeOptions: { key: RangeKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "quarter", label: "90 days" },
  { key: "custom", label: "Custom" },
];

const categories = [
  { key: "transactions", label: "Transactions" },
  { key: "discount", label: "Discount" },
  { key: "customers", label: "Customers" },
  { key: "workers", label: "Workers" },
  { key: "groups", label: "Groups" },
] as const;

type Category = (typeof categories)[number]["key"];

function ReportsPage() {
  const { shifts, workers } = useAdmin();
  const [range, setRange] = useState<RangeKey>("month");
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState<Category>("transactions");
  const [fuelFilter, setFuelFilter] = useState<string>("all");
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [shiftFilter, setShiftFilter] = useState<string>("all");

  // Server-side pagination & table state
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [tableRows, setTableRows] = useState<any[]>([]);
  const [filteredShiftRows, setFilteredShiftRows] = useState<any[] | null>(null);
  const [backendIgnoredShift, setBackendIgnoredShift] = useState(false);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [summaryData, setSummaryData] = useState<ReportSummaryResponse | null>(null);
  const [isLoadingTable, setIsLoadingTable] = useState(false);
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const summaryReqRef = useRef(0);
  const tableReqRef = useRef(0);

  const bounds = useMemo(() => rangeBounds(range, from, to), [range, from, to]);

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

  const workerShiftLookup = useMemo(() => {
    const byId = new Map<string, string>();
    const byName = new Map<string, string>();
    workers.forEach((w) => {
      const s = w.shift?.trim() || "";
      if (!s) return;
      if (w.id) byId.set(w.id, s);
      if (w.name) byName.set(w.name.trim().toLowerCase(), s);
    });
    return { byId, byName };
  }, [workers]);

  const resolveRowShift = useCallback(
    (row: any, cat: Category): string => {
      if (cat === "workers") {
        const direct = String(row?.shift ?? "").trim();
        if (direct) return direct;
        return (
          workerShiftLookup.byId.get(String(row?.id ?? "")) ||
          workerShiftLookup.byName.get(String(row?.name ?? "").trim().toLowerCase()) ||
          ""
        );
      }
      const direct = String(row?.workerShift ?? row?.shift ?? "").trim();
      if (direct) return direct;
      return (
        workerShiftLookup.byId.get(String(row?.workerId ?? "")) ||
        workerShiftLookup.byName.get(String(row?.workerName ?? "").trim().toLowerCase()) ||
        ""
      );
    },
    [workerShiftLookup],
  );

  const showFuelFilter =
    category === "transactions" || category === "discount" || category === "groups";
  const showPaymentFilter = category === "transactions" || category === "discount";
  const showShiftFilter =
    category === "transactions" || category === "discount" || category === "workers";

  const activeShiftName = useMemo<string | null>(() => {
    if (!showShiftFilter || shiftFilter === "all") return null;
    return shiftFilter;
  }, [showShiftFilter, shiftFilter]);

  const hasActiveFilters =
    (showFuelFilter && fuelFilter !== "all") ||
    (showPaymentFilter && paymentFilter !== "all") ||
    (showShiftFilter && shiftFilter !== "all");

  const handleCategoryChange = (next: Category) => {
    setCategory(next);
    setPage(1);
  };

  const handleRangeChange = (next: RangeKey) => {
    setRange(next);
    setPage(1);
  };

  const handleFuelChange = (next: string) => {
    setFuelFilter(next);
    setPage(1);
  };

  const handlePaymentChange = (next: string) => {
    setPaymentFilter(next);
    setPage(1);
  };

  const handleShiftChange = (next: string) => {
    setShiftFilter(next);
    setPage(1);
  };

  const handleResetFilters = () => {
    setFuelFilter("all");
    setPaymentFilter("all");
    setShiftFilter("all");
    setPage(1);
  };

  // 1. Fetch Summary for Top Cards
  const fetchSummary = useCallback(async () => {
    const reqId = ++summaryReqRef.current;
    setIsLoadingSummary(true);
    try {
      const data = await adminService.getReportSummary({
        startDate: bounds.start.toISOString(),
        endDate: bounds.end.toISOString(),
        fuelType: showFuelFilter && fuelFilter !== "all" ? fuelFilter : undefined,
        paymentType: showPaymentFilter && paymentFilter !== "all" ? paymentFilter : undefined,
        shift: activeShiftName ?? undefined,
      });
      if (reqId === summaryReqRef.current) {
        setSummaryData(data);
      }
    } catch (err: any) {
      if (reqId === summaryReqRef.current) {
        console.error("Failed to load report summary", err);
      }
    } finally {
      if (reqId === summaryReqRef.current) {
        setIsLoadingSummary(false);
      }
    }
  }, [bounds, fuelFilter, paymentFilter, showFuelFilter, showPaymentFilter, activeShiftName]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  // 2. Fetch Server-side Paginated Data for Table
  const fetchTableData = useCallback(async () => {
    const reqId = ++tableReqRef.current;

    setIsLoadingTable(true);
    try {
      const useShiftBatch = Boolean(showShiftFilter && activeShiftName);
      const res = await adminService.getReportData({
        category,
        startDate: bounds.start.toISOString(),
        endDate: bounds.end.toISOString(),
        page: useShiftBatch ? 1 : page,
        limit: useShiftBatch ? 500 : pageSize,
        fuelType: showFuelFilter && fuelFilter !== "all" ? fuelFilter : undefined,
        paymentType: showPaymentFilter && paymentFilter !== "all" ? paymentFilter : undefined,
        shift: activeShiftName ?? undefined,
      });
      if (reqId === tableReqRef.current) {
        if (useShiftBatch && activeShiftName) {
          const target = activeShiftName.trim().toLowerCase();
          const matched = res.data.filter(
            (row) => resolveRowShift(row, category).trim().toLowerCase() === target,
          );
          const ignored = res.data.length > matched.length;
          setBackendIgnoredShift(ignored);
          if (ignored || res.data.length <= 500) {
            setFilteredShiftRows(matched);
            setTableRows(matched);
          } else {
            setFilteredShiftRows(null);
            setTableRows(res.data);
            setPagination(res.pagination);
          }
        } else {
          setFilteredShiftRows(null);
          setBackendIgnoredShift(false);
          setTableRows(res.data);
          setPagination(res.pagination);
        }
      }
    } catch (err: any) {
      if (reqId === tableReqRef.current) {
        console.error("Failed to load report data", err);
        toast.error(err.message || "Failed to load report data");
      }
    } finally {
      if (reqId === tableReqRef.current) {
        setIsLoadingTable(false);
      }
    }
  }, [category, bounds, page, pageSize, fuelFilter, paymentFilter, showFuelFilter, showPaymentFilter, showShiftFilter, activeShiftName, resolveRowShift]);

  useEffect(() => {
    fetchTableData();
  }, [fetchTableData]);

  const displayedRows = useMemo(() => {
    if (filteredShiftRows !== null) {
      const startIdx = (page - 1) * pageSize;
      return filteredShiftRows.slice(startIdx, startIdx + pageSize);
    }
    return tableRows;
  }, [filteredShiftRows, tableRows, page, pageSize]);

  const displayedPagination = useMemo<Pagination>(() => {
    if (filteredShiftRows !== null) {
      const total = filteredShiftRows.length;
      return {
        page,
        limit: pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    }
    return pagination;
  }, [filteredShiftRows, pagination, page, pageSize]);

  // 3. Stat Cards values populated from API (or shift-filtered rows when backend ignores shift)
  const summary: [string, string][] = useMemo(() => {
    if (showShiftFilter && activeShiftName && backendIgnoredShift && filteredShiftRows !== null) {
      if (category === "transactions") {
        const count = filteredShiftRows.length;
        const revenue = filteredShiftRows.reduce((s, r) => s + Number(r.amount || 0), 0);
        const litres = Math.round(filteredShiftRows.reduce((s, r) => s + Number(r.litres || 0), 0));
        const avg = count > 0 ? Math.round(revenue / count) : 0;
        return [
          ["Transactions", formatNumber(count)],
          ["Revenue", formatCurrency(revenue)],
          ["Litres dispensed", formatNumber(litres)],
          ["Avg ticket", formatCurrency(avg)],
        ];
      }
      if (category === "discount") {
        const discountGiven = filteredShiftRows.reduce((s, r) => s + Number(r.discountAmount || 0), 0);
        const revenue = filteredShiftRows.reduce((s, r) => s + Number(r.amount || 0), 0);
        const effectiveRate = revenue > 0 ? Number(((discountGiven / revenue) * 100).toFixed(2)) : 0;
        const discountedScans = filteredShiftRows.filter((r) => Number(r.discountAmount || 0) > 0).length;
        const avgDisc = filteredShiftRows.length > 0 ? Math.round(discountGiven / filteredShiftRows.length) : 0;
        return [
          ["Discount given", formatCurrency(discountGiven)],
          ["Effective rate", `${effectiveRate}%`],
          ["Discounted scans", formatNumber(discountedScans)],
          ["Avg discount/scan", formatCurrency(avgDisc)],
        ];
      }
      if (category === "workers") {
        const count = filteredShiftRows.length;
        const active = filteredShiftRows.filter(
          (w) => String(w.status || "").toLowerCase() === "active",
        ).length;
        const scans = filteredShiftRows.reduce((s, w) => s + Number(w.scans || 0), 0);
        const discount = filteredShiftRows.reduce((s, w) => s + Number(w.discountProcessed || 0), 0);
        return [
          ["Workers", formatNumber(count)],
          ["Active", formatNumber(active)],
          ["Scans in range", formatNumber(scans)],
          ["Discount processed", formatCurrency(discount)],
        ];
      }
    }

    const t = summaryData?.transactions;
    const d = summaryData?.discount;
    const c = summaryData?.customers;
    const w = summaryData?.workers;
    const g = summaryData?.groups;

    const cardsMap: Record<Category, [string, string][]> = {
      transactions: [
        ["Transactions", summaryData ? formatNumber(t?.transactions) : "—"],
        ["Revenue", summaryData ? formatCurrency(t?.revenue) : "—"],
        ["Litres dispensed", summaryData ? formatNumber(t?.litresDispensed) : "—"],
        ["Avg ticket", summaryData ? formatCurrency(t?.avgTicket) : "—"],
      ],
      discount: [
        ["Discount given", summaryData ? formatCurrency(d?.discountGiven) : "—"],
        ["Effective rate", summaryData ? `${d?.effectiveRate ?? 0}%` : "—"],
        ["Discounted scans", summaryData ? formatNumber(d?.discountedScans) : "—"],
        ["Avg discount/scan", summaryData ? formatCurrency(d?.avgDiscountPerScan) : "—"],
      ],
      customers: [
        ["New registrations", summaryData ? formatNumber(c?.newRegistrations) : "—"],
        ["Total customers", summaryData ? formatNumber(c?.totalCustomers) : "—"],
        ["Active", summaryData ? formatNumber(c?.active) : "—"],
        ["Unassigned", summaryData ? formatNumber(c?.unassigned) : "—"],
      ],
      workers: [
        ["Workers", summaryData ? formatNumber(w?.workers) : "—"],
        ["Active", summaryData ? formatNumber(w?.active) : "—"],
        ["Scans in range", summaryData ? formatNumber(w?.scansInRange) : "—"],
        ["Discount processed", summaryData ? formatCurrency(w?.discountProcessed) : "—"],
      ],
      groups: [
        ["Groups", summaryData ? formatNumber(g?.groups) : "—"],
        ["Active groups", summaryData ? formatNumber(g?.activeGroups) : "—"],
        ["Group discount", summaryData ? formatCurrency(g?.groupDiscount) : "—"],
        ["Grouped customers", summaryData ? formatNumber(g?.groupedCustomers) : "—"],
      ],
    };

    return cardsMap[category];
  }, [summaryData, category, showShiftFilter, activeShiftName, backendIgnoredShift, filteredShiftRows]);

  // 4. Server-Side Export CSV & Excel via Backend API
  const handleExport = async (kind: "csv" | "excel") => {
    setIsExporting(true);
    try {
      if (showShiftFilter && activeShiftName && backendIgnoredShift && filteredShiftRows !== null && kind === "csv") {
        if (filteredShiftRows.length === 0) {
          toast.error("Nothing to export for the selected shift.");
          return;
        }
        const dateStamp = new Date().toISOString().slice(0, 10);
        if (category === "workers") {
          exportCsv(
            `${category}-${activeShiftName.toLowerCase().replace(/\s+/g, "-")}-report-${dateStamp}.csv`,
            filteredShiftRows.map((w) => ({
              ID: w.id || "",
              Worker: w.name || "",
              Shift: resolveRowShift(w, "workers") || "—",
              Status: w.status || "",
              Scans: w.scans ?? 0,
              Transactions: w.transactions ?? 0,
              DiscountProcessed: w.discountProcessed ?? 0,
              LastActivity: formatDate(w.lastActivity),
            })),
          );
        } else {
          exportCsv(
            `${category}-${activeShiftName.toLowerCase().replace(/\s+/g, "-")}-report-${dateStamp}.csv`,
            filteredShiftRows.map((t) => ({
              ID: t.id || "",
              Date: formatDateTime(t.createdAt),
              Customer: t.customerName || "",
              Worker: t.workerName || "",
              Shift: resolveRowShift(t, category) || "—",
              Fuel: extractFuelType(t) || "",
              Payment: extractPaymentType(t) || "",
              Amount: t.amount ?? 0,
              DiscountPercent: t.discountPercent ?? 0,
              DiscountAmount: t.discountAmount ?? 0,
            })),
          );
        }
        toast.success("CSV report downloaded", {
          description: `${activeShiftName} shift · ${formatDate(bounds.start.toISOString())} → ${formatDate(bounds.end.toISOString())}`,
        });
        return;
      }

      await adminService.exportReport({
        category,
        startDate: bounds.start.toISOString(),
        endDate: bounds.end.toISOString(),
        format: kind,
        fuelType: showFuelFilter && fuelFilter !== "all" ? fuelFilter : undefined,
        paymentType: showPaymentFilter && paymentFilter !== "all" ? paymentFilter : undefined,
        shift: activeShiftName ?? undefined,
      });
      toast.success(`${kind === "csv" ? "CSV" : "Excel"} report downloaded`, {
        description: `${formatDate(bounds.start.toISOString())} → ${formatDate(bounds.end.toISOString())}`,
      });
    } catch (err: any) {
      console.error(`Export ${kind} failed:`, err);
      toast.error(err.message || `Failed to export ${kind} report`);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Date-ranged reporting across customers, workers, scans, discounts and groups."
      />

      <Tabs value={category} onValueChange={(v) => handleCategoryChange(v as Category)}>
        <TabsList>
          {categories.map((c) => (
            <TabsTrigger key={c.key} value={c.key}>
              {c.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summary.map(([l, v], idx) => (
          <StatCard key={`${category}-${l}-${idx}`} label={l} value={v} />
        ))}
      </div>

      <Panel
        title={`${categories.find((c) => c.key === category)!.label} report`}
        description="Tabular detail for the selected range"
        className="mt-6"
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={isExporting}
              onClick={() => handleExport("csv")}
            >
              {isExporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              Export CSV
            </Button>
            <Button
              size="sm"
              disabled={isExporting}
              onClick={() => handleExport("excel")}
            >
              {isExporting ? <Loader2 className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />}
              Export Excel
            </Button>
          </div>
        }
      >
        <div className="mb-6 flex flex-wrap items-end gap-3 border-b border-border/40 pb-5">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-background p-1">
            {rangeOptions.map((r) => (
              <button
                key={r.key}
                onClick={() => handleRangeChange(r.key)}
                className={
                  range === r.key
                    ? "rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-sm"
                    : "rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted"
                }
              >
                {r.label}
              </button>
            ))}
          </div>
          {range === "custom" && (
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="from" className="text-xs">
                  From
                </Label>
                <Input
                  id="from"
                  type="date"
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    setPage(1);
                  }}
                  className="w-40"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="to" className="text-xs">
                  To
                </Label>
                <Input
                  id="to"
                  type="date"
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setPage(1);
                  }}
                  className="w-40"
                />
              </div>
            </div>
          )}
          {(showFuelFilter || showPaymentFilter || showShiftFilter) && (
            <div className="flex flex-wrap items-center gap-2">
              {showShiftFilter && (
                <Select value={shiftFilter} onValueChange={handleShiftChange}>
                  <SelectTrigger className="w-52">
                    <div className="flex items-center gap-1.5 truncate">
                      <Clock className="size-3.5 shrink-0 text-muted-foreground" />
                      <SelectValue placeholder="All shifts" />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All shifts</SelectItem>
                    {shiftOptions.map((opt) => {
                      const isCurrent =
                        currentShift &&
                        opt.name.trim().toLowerCase() === currentShift.name.trim().toLowerCase();
                      return (
                        <SelectItem key={opt.id} value={opt.name}>
                          {opt.name}
                          {isCurrent ? " (Current shift)" : ""}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              )}
              {showFuelFilter && (
                <Select value={fuelFilter} onValueChange={handleFuelChange}>
                  <SelectTrigger className="w-36">
                    <SelectValue placeholder="All fuels" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All fuels</SelectItem>
                    {FUEL_TYPE_OPTIONS.map((fuel) => (
                      <SelectItem key={fuel} value={fuel}>
                        {fuel}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {showPaymentFilter && (
                <Select value={paymentFilter} onValueChange={handlePaymentChange}>
                  <SelectTrigger className="w-36">
                    <SelectValue placeholder="All payments" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All payments</SelectItem>
                    {PAYMENT_TYPE_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {hasActiveFilters && (
                <Button variant="ghost" size="sm" onClick={handleResetFilters}>
                  <X className="size-3.5" />
                  Reset filters
                </Button>
              )}
            </div>
          )}
          <p className="ml-auto text-xs text-muted-foreground">
            {formatDate(bounds.start.toISOString())} → {formatDate(bounds.end.toISOString())} ·{" "}
            {formatNumber(
              category === "customers"
                ? (summaryData?.registrationsInRange ?? displayedPagination.total)
                : showShiftFilter && shiftFilter !== "all" && backendIgnoredShift
                  ? (category === "workers"
                    ? (filteredShiftRows ?? []).reduce((s, w) => s + Number(w.scans || 0), 0)
                    : displayedPagination.total)
                  : (summaryData?.scansInRange ?? displayedPagination.total)
            )}{" "}
            {category === "customers" ? "registrations" : "scans"} in range
          </p>
        </div>

        <div className="mt-4">
          {category === "workers" && (
            <DataTable
              rows={displayedRows}
              pageSize={pageSize}
              serverPagination={{
                currentPage: displayedPagination.page,
                totalPages: displayedPagination.totalPages,
                pageSize: displayedPagination.limit,
                totalItems: displayedPagination.total,
                onPageChange: (p) => setPage(p),
                onPageSizeChange: (s) => {
                  setPageSize(s);
                  setPage(1);
                },
              }}
              isLoading={isLoadingTable}
              emptyMessage={
                hasActiveFilters
                  ? "No workers match the selected shift."
                  : "No workers found."
              }
              columns={[
                { key: "name", header: "Worker", sortValue: (w) => w.name, render: (w) => <span className="font-medium">{w.name}</span> },
                {
                  key: "shift",
                  header: "Shift",
                  sortValue: (w) => resolveRowShift(w, "workers"),
                  render: (w) => {
                    const s = resolveRowShift(w, "workers");
                    if (!s) return <span className="text-muted-foreground">—</span>;
                    const timing = shiftTimingMap.get(s.trim().toLowerCase());
                    return (
                      <div>
                        <span className="text-sm">{s}</span>
                        {timing && <p className="text-[11px] text-muted-foreground">{timing}</p>}
                      </div>
                    );
                  },
                },
                { key: "status", header: "Status", sortValue: (w) => w.status, render: (w) => <StatusBadge status={w.status} /> },
                { key: "scans", header: "Scans", sortValue: (w) => w.scans, render: (w) => formatNumber(w.scans) },
                { key: "transactions", header: "Transactions", sortValue: (w) => w.transactions, render: (w) => formatNumber(w.transactions) },
                { key: "discount", header: "Discount processed", sortValue: (w) => w.discountProcessed, render: (w) => <span className="font-medium text-teal">{formatCurrency(w.discountProcessed)}</span> },
                { key: "lastActivity", header: "Last activity", sortValue: (w) => w.lastActivity, render: (w) => <span className="text-muted-foreground">{formatDate(w.lastActivity)}</span> },
              ]}
            />
          )}

          {category === "groups" && (
            <DataTable
              rows={tableRows}
              pageSize={pageSize}
              serverPagination={{
                currentPage: pagination.page,
                totalPages: pagination.totalPages,
                pageSize: pagination.limit,
                totalItems: pagination.total,
                onPageChange: (p) => setPage(p),
                onPageSizeChange: (s) => {
                  setPageSize(s);
                  setPage(1);
                },
              }}
              isLoading={isLoadingTable}
              emptyMessage="No groups found."
              columns={[
                { key: "name", header: "Group", sortValue: (g) => g.name, render: (g) => <span className="font-medium">{g.name}</span> },
                { key: "fuelType", header: "Fuel type", sortValue: (g) => g.fuelType ?? g.fuel ?? "", render: (g) => (g.fuelType || g.fuel) ? <FuelBadge fuel={g.fuelType || g.fuel} /> : <span className="text-muted-foreground">—</span> },
                { key: "discount", header: "Discount %", sortValue: (g) => g.discountPercent, render: (g) => `${g.discountPercent}%` },
                { key: "customers", header: "Customers", sortValue: (g) => g.customers, render: (g) => formatNumber(g.customers) },
                { key: "transactions", header: "Transactions", sortValue: (g) => g.transactions, render: (g) => formatNumber(g.transactions) },
                { key: "discountGenerated", header: "Discount generated", sortValue: (g) => g.discountGenerated, render: (g) => <span className="font-medium text-teal">{formatCurrency(g.discountGenerated)}</span> },
              ]}
            />
          )}

          {category === "customers" && (
            <DataTable
              rows={tableRows}
              pageSize={pageSize}
              serverPagination={{
                currentPage: pagination.page,
                totalPages: pagination.totalPages,
                pageSize: pagination.limit,
                totalItems: pagination.total,
                onPageChange: (p) => setPage(p),
                onPageSizeChange: (s) => {
                  setPageSize(s);
                  setPage(1);
                },
              }}
              isLoading={isLoadingTable}
              emptyMessage="No registrations in this range."
              columns={[
                { key: "name", header: "Customer", sortValue: (c) => c.name, render: (c) => <span className="font-medium">{c.name}</span> },
                { key: "registered", header: "Registered", sortValue: (c) => c.registeredAt, render: (c) => <span className="text-muted-foreground">{formatDate(c.registeredAt)}</span> },
                { key: "group", header: "Group", sortValue: (c) => c.groupName ?? "", render: (c) => c.groupName },
                { key: "transactions", header: "Transactions", sortValue: (c) => c.transactions, render: (c) => formatNumber(c.transactions) },
                { key: "discount", header: "Discount received", sortValue: (c) => c.discountReceived, render: (c) => <span className="font-medium text-teal">{formatCurrency(c.discountReceived)}</span> },
                { key: "status", header: "Status", sortValue: (c) => c.status, render: (c) => <StatusBadge status={c.status} /> },
              ]}
            />
          )}

          {(category === "transactions" || category === "discount") && (
            <DataTable
              rows={displayedRows}
              pageSize={pageSize}
              serverPagination={{
                currentPage: displayedPagination.page,
                totalPages: displayedPagination.totalPages,
                pageSize: displayedPagination.limit,
                totalItems: displayedPagination.total,
                onPageChange: (p) => setPage(p),
                onPageSizeChange: (s) => {
                  setPageSize(s);
                  setPage(1);
                },
              }}
              isLoading={isLoadingTable}
              emptyMessage={
                hasActiveFilters
                  ? "No transactions match the selected filters."
                  : "No transactions in this range."
              }
              columns={[
                { key: "id", header: "Txn", sortValue: (t) => t.id, render: (t) => <span className="font-mono text-xs text-muted-foreground">{t.id}</span> },
                { key: "date", header: "Date", sortValue: (t) => t.createdAt, render: (t) => <span className="text-muted-foreground">{formatDateTime(t.createdAt)}</span> },
                { key: "customer", header: "Customer", sortValue: (t) => t.customerName, render: (t) => <span className="font-medium">{t.customerName}</span> },
                {
                  key: "worker",
                  header: "Worker",
                  sortValue: (t) => t.workerName,
                  render: (t) => {
                    const s = resolveRowShift(t, category);
                    return (
                      <div>
                        <span>{t.workerName}</span>
                        {s && <p className="text-[11px] text-muted-foreground">{s} shift</p>}
                      </div>
                    );
                  },
                },
                { key: "fuel", header: "Fuel", sortValue: (t) => extractFuelType(t) ?? "", render: (t) => {
                  const fuelVal = extractFuelType(t);
                  return fuelVal ? <FuelBadge fuel={fuelVal} /> : <span className="text-muted-foreground">—</span>;
                } },
                { key: "payment", header: "Payment", sortValue: (t) => extractPaymentType(t) ?? "", render: (t) => {
                  const payVal = extractPaymentType(t);
                  return payVal ? <PaymentTypeBadge paymentType={payVal} /> : <span className="text-muted-foreground">—</span>;
                } },
                { key: "amount", header: "Amount", sortValue: (t) => t.amount, render: (t) => <span className="font-medium">{formatCurrency(t.amount)}</span> },
                { key: "discount", header: "Discount", sortValue: (t) => t.discountAmount, render: (t) => <span className="font-medium text-teal">-{formatCurrency(t.discountAmount)} ({t.discountPercent}%)</span> },
              ]}
            />
          )}
        </div>
      </Panel>
    </>
  );
}
