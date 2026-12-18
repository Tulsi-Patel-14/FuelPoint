import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowDownLeft, ArrowUpRight, Bell, Check, CheckCheck, ChevronLeft, ChevronRight, ExternalLink, Eye, Fuel, Megaphone, Send, Tags, UserPlus, Wrench } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PageHeader, Panel } from "@/components/admin/primitives";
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
import { Textarea } from "@/components/ui/textarea";
import { useAdmin } from "@/lib/admin-store";
import {
  adminService,
  formatDateTime,
  type AdminNotificationActionType,
  type SendNotificationPayload,
  type SentNotificationResult,
} from "@/services/adminService";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_admin/notifications")({
  validateSearch: (search: Record<string, unknown>) => ({
    highlight: (search["highlight"] as string) || undefined,
  }),
  head: () => ({
    meta: [
      { title: "Notifications — Vardan FuelOps Admin" },
      {
        name: "description",
        content:
          "Admin notification centre: new customer registrations awaiting group assignment and system alerts.",
      },
      { property: "og:title", content: "Notifications — Vardan FuelOps Admin" },
      {
        property: "og:description",
        content: "Registrations awaiting group assignment, worker alerts and system updates.",
      },
    ],
  }),
  component: NotificationsPage,
});

const icons: Record<string, typeof Bell> = {
  registration: UserPlus,
  group: Tags,
  worker: Wrench,
  system: Fuel,
  announcement: Fuel,
  advertisement: Megaphone,
};

const ACTION_BOX_OPTIONS: Array<{
  id: AdminNotificationActionType;
  label: string;
  buttonLabel: string;
  hint: string;
  icon: typeof Eye;
}> = [
  {
    id: "VIEW_DETAILS",
    label: "View Details",
    buttonLabel: "View Details",
    hint: "Open full notification details",
    icon: Eye,
  },
  {
    id: "ACKNOWLEDGE",
    label: "Acknowledge (Got It)",
    buttonLabel: "Got It",
    hint: "Let user confirm with Got It",
    icon: Check,
  },
  {
    id: "OPEN_LINK",
    label: "Open Link",
    buttonLabel: "Open Link",
    hint: "Redirect user to a website/offer",
    icon: ExternalLink,
  },
];

const filters = [
  { key: "all", label: "All" },
  { key: "sent", label: "Sent & Ads" },
  { key: "read", label: "Read" },
  { key: "registration", label: "Registrations" },
] as const;

const isSentNotification = (n: { type?: string; audience?: string }) =>
  n.type === "announcement" ||
  n.type === "advertisement" ||
  Boolean(n.audience && n.audience !== "ADMIN");

const AUDIENCE_BADGE: Record<string, string> = {
  ALL: "Customers & Workers",
  CUSTOMER: "Customers",
  WORKER: "Workers",
  ADMIN: "Admin",
  USER: "User",
};

const PAGE_SIZE = 5;

function NotificationsPage() {
  const searchParams = Route.useSearch();
  const navigate = useNavigate();
  const { notifications, markRead, markAllRead, refreshNotifications, customers } = useAdmin();
  const [filter, setFilter] = useState<string>("all");
  const [page, setPage] = useState<number>(1);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const itemRefs = useRef<Map<string, HTMLLIElement | null>>(new Map());

  useEffect(() => {
    void refreshNotifications();
  }, [refreshNotifications]);

  // Send Push Notification form state
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState<SendNotificationPayload["audience"]>("ALL");
  const [selectedActions, setSelectedActions] = useState<AdminNotificationActionType[]>([]);
  const [linkUrl, setLinkUrl] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [lastResult, setLastResult] = useState<SentNotificationResult | null>(null);
  const sendingRef = useRef(false);

  const toggleAction = (id: AdminNotificationActionType) => {
    setSelectedActions((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((a) => a !== id) : [...prev, id];
      if (!next.includes("OPEN_LINK")) {
        setLinkUrl("");
      }
      return next;
    });
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingRef.current) return;

    const cleanTitle = title.trim();
    const cleanMessage = message.trim();
    if (!cleanTitle) {
      toast.error("Notification title is required.");
      return;
    }
    if (!cleanMessage) {
      toast.error("Notification message is required.");
      return;
    }

    const hasOpenLink = selectedActions.includes("OPEN_LINK");
    const cleanLinkUrl = linkUrl.trim();
    if (hasOpenLink) {
      if (!cleanLinkUrl) {
        toast.error("Redirect URL is required when Open Link is selected.");
        return;
      }
      try {
        const parsed = new URL(cleanLinkUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          toast.error("URL must start with http:// or https://.");
          return;
        }
      } catch {
        toast.error("Enter a valid URL (e.g. https://example.com).");
        return;
      }
    }

    let isoSchedule: string | undefined;
    if (scheduledAt) {
      const parsed = new Date(scheduledAt);
      if (isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        toast.error("Scheduled date/time must be in the future.");
        return;
      }
      isoSchedule = parsed.toISOString();
    }

    sendingRef.current = true;
    setIsSending(true);
    setLastResult(null);

    try {
      const actionItems = selectedActions.map((id) => {
        const meta = ACTION_BOX_OPTIONS.find((opt) => opt.id === id);
        return {
          id,
          label: meta?.buttonLabel ?? id,
          actionType: id,
        };
      });

      const result = await adminService.sendNotification({
        title: cleanTitle,
        message: cleanMessage,
        audience,
        ...(selectedActions.length > 0
          ? {
              actionType: selectedActions[0],
              actions: actionItems,
            }
          : {}),
        ...(hasOpenLink && cleanLinkUrl ? { linkUrl: cleanLinkUrl } : {}),
        ...(isoSchedule ? { scheduledAt: isoSchedule } : {}),
      });
      setLastResult(result);
      if (result.deliveryStatus === "SCHEDULED") {
        toast.success("Notification scheduled successfully.");
      } else if (result.deliveryStatus === "FAILED") {
        toast.error(result.failureReason || "Notification saved, but push delivery failed.");
      } else {
        toast.success("Notification sent successfully.");
      }
      setTitle("");
      setMessage("");
      setSelectedActions([]);
      setLinkUrl("");
      setScheduledAt("");
      void refreshNotifications();
    } catch (err: any) {
      toast.error(err.message || "Failed to send notification.");
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  const sentCount = notifications.filter((n) => isSentNotification(n)).length;
  const readCount = notifications.filter((n) => n.read).length;
  const registrationCount = notifications.filter((n) => n.type === "registration").length;

  const list = notifications.filter((n) =>
    filter === "all"
      ? true
      : filter === "sent"
        ? isSentNotification(n)
        : filter === "read" ? n.read : n.type === "registration",
  );

  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginatedList = list.slice(startIdx, startIdx + PAGE_SIZE);

  useEffect(() => {
    const targetId = searchParams.highlight;
    if (!targetId || notifications.length === 0) return;

    const existsInAll = notifications.some((n) => n.id === targetId);
    if (!existsInAll) return;

    const idxInCurrent = list.findIndex((n) => n.id === targetId);
    if (idxInCurrent === -1) {
      if (filter !== "all") {
        setFilter("all");
      }
      return;
    }

    const targetPage = Math.floor(idxInCurrent / PAGE_SIZE) + 1;
    if (safePage !== targetPage) {
      setPage(targetPage);
      return;
    }

    const rafId = window.requestAnimationFrame(() => {
      const el = itemRefs.current.get(targetId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setHighlightedId(targetId);
        void navigate({
          to: "/notifications",
          search: { highlight: undefined },
          replace: true,
        });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [searchParams.highlight, notifications, list, filter, safePage, navigate]);

  useEffect(() => {
    if (!highlightedId) return;
    const timer = window.setTimeout(() => setHighlightedId(null), 3000);
    return () => window.clearTimeout(timer);
  }, [highlightedId]);

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle="Everything that needs an admin decision, in one place."
      />

      <Panel
        title="Send push notification"
        description="Broadcast a push notification to Customer and/or Worker mobile apps."
      >
        <form onSubmit={handleSendNotification} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="notif-title">Title</Label>
              <Input
                id="notif-title"
                placeholder="e.g. Weekend Fuel Offer"
                value={title}
                maxLength={120}
                disabled={isSending}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Target audience</Label>
              <Select
                value={audience}
                disabled={isSending}
                onValueChange={(v) => setAudience(v as SendNotificationPayload["audience"])}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Customers &amp; Workers</SelectItem>
                  <SelectItem value="CUSTOMER">Customers only</SelectItem>
                  <SelectItem value="WORKER">Workers only</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="notif-message">Message</Label>
            <Textarea
              id="notif-message"
              rows={3}
              placeholder="Write the notification message..."
              value={message}
              maxLength={500}
              disabled={isSending}
              onChange={(e) => setMessage(e.target.value)}
              required
            />
          </div>

          <div className="space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Notification actions (optional)</Label>
                <span className="text-[11px] text-muted-foreground">Select one or more buttons</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {ACTION_BOX_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const checked = selectedActions.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isSending}
                      onClick={() => toggleAction(opt.id)}
                      className={cn(
                        "flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors",
                        checked
                          ? "border-primary bg-primary/5 ring-1 ring-primary"
                          : "border-border bg-background hover:bg-muted/50",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition-colors",
                          checked
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-muted-foreground/40 bg-background",
                        )}
                      >
                        {checked && <Check className="size-3" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <Icon className={cn("size-3.5", checked ? "text-primary" : "text-muted-foreground")} />
                          <span className="text-xs font-semibold text-foreground">{opt.label}</span>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground">{opt.hint}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedActions.includes("OPEN_LINK") && (
              <div className="space-y-1.5">
                <Label htmlFor="notif-link-url">
                  Redirect URL <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="notif-link-url"
                  type="url"
                  maxLength={500}
                  placeholder="https://example.com/offer"
                  value={linkUrl}
                  disabled={isSending}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  required
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="w-full space-y-1.5 sm:w-64">
              <Label htmlFor="notif-schedule">Schedule for later (optional)</Label>
              <Input
                id="notif-schedule"
                type="datetime-local"
                value={scheduledAt}
                disabled={isSending}
                onChange={(e) => setScheduledAt(e.target.value)}
              />
            </div>

            <Button type="submit" disabled={isSending}>
              <Send className="size-4" />
              {isSending ? "Sending…" : scheduledAt ? "Schedule notification" : "Send notification"}
            </Button>
          </div>

          {lastResult && (
            <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">Status: {lastResult.deliveryStatus}</span>
              {typeof lastResult.successCount === "number" && (
                <span>
                  {" "}
                  · Delivered: {lastResult.successCount}
                  {typeof lastResult.failureCount === "number" && lastResult.failureCount > 0
                    ? ` · Failed: ${lastResult.failureCount}`
                    : ""}
                </span>
              )}
              {lastResult.failureReason && <span> · {lastResult.failureReason}</span>}
            </div>
          )}
        </form>
      </Panel>

      <Panel
        title="Notification centre"
        description="Newest first"
        className="mt-6"
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              try {
                await markAllRead();
                toast.success("All notifications marked as read");
              } catch (err: any) {
                toast.error(err.message || "Failed to mark all notifications as read");
              }
            }}
          >
            <CheckCheck className="size-4" /> Mark all read
          </Button>
        }
      >
        <div className="mb-4 flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1">
          {filters.map((f) => {
            const count =
              f.key === "all"
                ? notifications.length
                : f.key === "sent"
                  ? sentCount
                  : f.key === "read"
                    ? readCount
                    : registrationCount;
            return (
              <button
                key={f.key}
                onClick={() => {
                  setFilter(f.key);
                  setPage(1);
                }}
                className={
                  filter === f.key
                    ? "rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                    : "rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted"
                }
              >
                {f.label} ({count})
              </button>
            );
          })}
        </div>

        <ul className="divide-y divide-border">
          {paginatedList.map((n) => {
            const Icon = icons[n.type] ?? Bell;
            const sent = isSentNotification(n);
            return (
              <li
                key={n.id}
                ref={(el) => {
                  if (el) {
                    itemRefs.current.set(n.id, el);
                  } else {
                    itemRefs.current.delete(n.id);
                  }
                }}
                className={cn(
                  "flex flex-wrap items-start gap-3 border-l-2 px-3 py-4 transition-all",
                  sent
                    ? "border-l-sky-500/70 bg-sky-500/[0.03]"
                    : "border-l-emerald-500/80 bg-emerald-500/[0.04]",
                  !n.read && !sent && "bg-emerald-500/[0.08]",
                  highlightedId === n.id && "ring-2 ring-primary bg-primary/10 rounded-md",
                )}
              >
                <span
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-lg",
                    sent
                      ? "bg-sky-500/12 text-sky-600 dark:text-sky-400"
                      : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
                  )}
                >
                  <Icon className="size-[18px]" />
                </span>
                <div className="min-w-56 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        sent
                          ? "bg-sky-500/12 text-sky-700 dark:text-sky-300"
                          : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
                      )}
                    >
                      {sent ? (
                        <>
                          <ArrowUpRight className="size-3" /> Sent
                        </>
                      ) : (
                        <>
                          <ArrowDownLeft className="size-3" /> Received
                        </>
                      )}
                    </span>
                    <p className="text-sm font-semibold text-foreground">{n.title}</p>
                    {!n.read && !sent && <span className="size-2 rounded-full bg-emerald-500" />}
                    {sent && n.audience && n.audience !== "ADMIN" && (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        To: {AUDIENCE_BADGE[n.audience] ?? n.audience}
                      </span>
                    )}
                    {sent && n.deliveryStatus && (
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                        {n.deliveryStatus}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{n.message}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatDateTime(n.createdAt)}
                    {typeof n.totalTargets === "number" && n.totalTargets > 0
                      ? ` · Sent to ${n.totalTargets} device${n.totalTargets === 1 ? "" : "s"}`
                      : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {n.customerId && (
                    <Button asChild size="sm" variant="outline">
                      <Link to="/customers">Open customer</Link>
                    </Button>
                  )}
                  {!sent && !n.read && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        try {
                          await markRead(n.id);
                          toast.success("Notification marked as read");
                        } catch (err: any) {
                          toast.error(err.message || "Failed to mark notification as read");
                        }
                      }}
                    >
                      Mark read
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
          {list.length === 0 && (
            <li className="py-12 text-center text-sm text-muted-foreground">
              Nothing here — you're all caught up.
            </li>
          )}
        </ul>

        {list.length > PAGE_SIZE && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">
              Showing {startIdx + 1}–{Math.min(startIdx + PAGE_SIZE, list.length)} of {list.length}
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="size-4" /> Prev
              </Button>
              <span className="text-xs font-medium text-muted-foreground">
                Page {safePage} of {totalPages}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </Panel>
    </>
  );
}
