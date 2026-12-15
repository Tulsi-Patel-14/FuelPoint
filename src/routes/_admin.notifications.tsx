import { Link, createFileRoute } from "@tanstack/react-router";
import { Bell, BellRing, CheckCheck, Send, Tags, UserPlus, Wrench } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { PageHeader, Panel, StatCard } from "@/components/admin/primitives";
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
  formatNumber,
  DEFAULT_GROUP_ID,
  type AdminNotificationActionType,
  type SendNotificationPayload,
  type SentNotificationResult,
} from "@/services/adminService";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_admin/notifications")({
  head: () => ({
    meta: [
      { title: "Notifications — FuelPoint Admin" },
      {
        name: "description",
        content:
          "Admin notification centre: new customer registrations awaiting group assignment and system alerts.",
      },
      { property: "og:title", content: "Notifications — FuelPoint Admin" },
      {
        property: "og:description",
        content: "Registrations awaiting group assignment, worker alerts and system updates.",
      },
    ],
  }),
  component: NotificationsPage,
});

const icons = {
  registration: UserPlus,
  group: Tags,
  worker: Wrench,
  system: Bell,
} as const;

const filters = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "registration", label: "Registrations" },
  { key: "system", label: "System" },
] as const;

function NotificationsPage() {
  const { notifications, unreadCount, markRead, markAllRead, customers } = useAdmin();
  const [filter, setFilter] = useState<string>("all");

  // Send Push Notification form state
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState<SendNotificationPayload["audience"]>("ALL");
  const [actionType, setActionType] = useState<AdminNotificationActionType>("NONE");
  const [transactionId, setTransactionId] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [lastResult, setLastResult] = useState<SentNotificationResult | null>(null);
  const sendingRef = useRef(false);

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
      const result = await adminService.sendNotification({
        title: cleanTitle,
        message: cleanMessage,
        audience,
        ...(actionType !== "NONE" ? { actionType } : {}),
        ...(actionType === "VIEW_TRANSACTION" || actionType === "VIEW_INVOICE"
          ? transactionId.trim()
            ? { transactionId: transactionId.trim() }
            : {}
          : {}),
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
      setActionType("NONE");
      setTransactionId("");
      setScheduledAt("");
    } catch (err: any) {
      toast.error(err.message || "Failed to send notification.");
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  const list = notifications.filter((n) =>
    filter === "all" ? true : filter === "unread" ? !n.read : n.type === filter,
  );

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle="Everything that needs an admin decision, in one place."
        actions={
          <Button
            variant="outline"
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
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Total notifications" value={formatNumber(notifications.length)} icon={Bell} />
        <StatCard label="Unread" value={formatNumber(unreadCount)} icon={BellRing} tone="warning" />
        <StatCard
          label="Registrations pending group"
          value={formatNumber(customers.filter((c) => c.groupId === DEFAULT_GROUP_ID).length)}
          icon={UserPlus}
          tone="teal"
        />
      </div>

      <Panel
        title="Send push notification"
        description="Broadcast a push notification to Customer and/or Worker mobile apps."
        className="mt-6"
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
                onValueChange={(v) => {
                  const nextAudience = v as SendNotificationPayload["audience"];
                  setAudience(nextAudience);
                  if (
                    nextAudience !== "CUSTOMER" &&
                    (actionType === "VIEW_TRANSACTION" || actionType === "VIEW_INVOICE")
                  ) {
                    setActionType("NONE");
                    setTransactionId("");
                  }
                }}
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

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Notification action (optional)</Label>
              <Select
                value={actionType}
                disabled={isSending}
                onValueChange={(v) => setActionType(v as AdminNotificationActionType)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">None (Normal notification)</SelectItem>
                  <SelectItem value="VIEW_DETAILS">View Details</SelectItem>
                  {audience === "CUSTOMER" && (
                    <>
                      <SelectItem value="VIEW_TRANSACTION">View Transaction &amp; Invoice</SelectItem>
                      <SelectItem value="VIEW_INVOICE">View Invoice</SelectItem>
                    </>
                  )}
                </SelectContent>
              </Select>
            </div>

            {(actionType === "VIEW_TRANSACTION" || actionType === "VIEW_INVOICE") &&
              audience === "CUSTOMER" && (
                <div className="space-y-1.5">
                  <Label htmlFor="notif-tx-id">Transaction ID (optional)</Label>
                  <Input
                    id="notif-tx-id"
                    placeholder="Paste Transaction ID to open directly"
                    value={transactionId}
                    disabled={isSending}
                    onChange={(e) => setTransactionId(e.target.value)}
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

      <Panel title="Notification centre" description="Newest first" className="mt-6">
        <div className="mb-4 flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1">
          {filters.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={
                filter === f.key
                  ? "rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                  : "rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted"
              }
            >
              {f.label}
            </button>
          ))}
        </div>

        <ul className="divide-y divide-border">
          {list.map((n) => {
            const Icon = icons[n.type];
            return (
              <li
                key={n.id}
                className={cn(
                  "flex flex-wrap items-start gap-3 px-1 py-4",
                  !n.read && "bg-accent/40",
                )}
              >
                <span
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-lg",
                    n.read ? "bg-muted text-muted-foreground" : "bg-primary/12 text-primary",
                  )}
                >
                  <Icon className="size-[18px]" />
                </span>
                <div className="min-w-56 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-foreground">{n.title}</p>
                    {!n.read && <span className="size-2 rounded-full bg-primary" />}
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">{n.message}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(n.createdAt)}</p>
                </div>
                <div className="flex items-center gap-2">
                  {n.customerId && (
                    <Button asChild size="sm" variant="outline">
                      <Link to="/customers">Open customer</Link>
                    </Button>
                  )}
                  {!n.read && (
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
      </Panel>
    </>
  );
}
