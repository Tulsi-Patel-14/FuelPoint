import { createFileRoute } from "@tanstack/react-router";
import {
  Calendar,
  Circle,
  ExternalLink,
  ImageIcon,
  Maximize2,
  Megaphone,
  PanelBottom,
  Pencil,
  Plus,
  RectangleHorizontal,
  Repeat,
  Square,
  Trash2,
  Upload,
  Video,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PageHeader, Panel } from "@/components/admin/primitives";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  adminService,
  type AdDisplayFormat,
  type AdScheduleType,
  type Advertisement,
} from "@/services/adminService";

export const Route = createFileRoute("/_admin/advertisements")({
  head: () => ({
    meta: [
      { title: "Advertisements — Vardan FuelOps Admin" },
      {
        name: "description",
        content: "Manage offers and promotions shown in the customer and worker mobile apps.",
      },
    ],
  }),
  component: AdvertisementsPage,
});

const MAX_MEDIA_MB = 50;
const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm";

const AUDIENCE_LABEL: Record<Advertisement["audience"], string> = {
  ALL: "Customers & Workers",
  CUSTOMER: "Customers only",
  WORKER: "Workers only",
  ADMIN: "Admin only",
};

const FORMAT_OPTIONS: Array<{
  value: AdDisplayFormat;
  label: string;
  shortLabel: string;
  hint: string;
  icon: typeof Circle;
}> = [
  {
    value: "CIRCLE",
    label: "Circle",
    shortLabel: "Circle",
    hint: "Full-page circle popup",
    icon: Circle,
  },
  {
    value: "SQUARE",
    label: "Square",
    shortLabel: "Square",
    hint: "Full-page square popup",
    icon: Square,
  },
  {
    value: "RECTANGLE",
    label: "Rectangle",
    shortLabel: "Rectangle",
    hint: "Full-page rectangle popup",
    icon: RectangleHorizontal,
  },
  {
    value: "FULL_PAGE",
    label: "Full Page",
    shortLabel: "Full Page",
    hint: "Full-screen popup overlay",
    icon: Maximize2,
  },
  {
    value: "BOTTOM_LARGE_SQUARE",
    label: "Bottom Large Square",
    shortLabel: "Bottom Lg Sq",
    hint: "Large square at bottom",
    icon: PanelBottom,
  },
];

const FORMAT_LABEL: Record<AdDisplayFormat, string> = {
  CIRCLE: "Circle",
  SQUARE: "Square",
  RECTANGLE: "Rectangle",
  FULL_PAGE: "Full Page",
  BOTTOM_LARGE_SQUARE: "Bottom Large Square",
};

const SCHEDULE_LABEL: Record<AdScheduleType, string> = {
  ALWAYS: "Always",
  DAILY: "Daily",
  WEEKLY: "Weekly",
  MONTHLY: "Monthly",
};

const WEEKDAYS = [
  { value: 0, label: "Sun" },
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
];

const MONTH_DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

type FormErrors = {
  title?: string;
  description?: string;
  linkUrl?: string;
  audience?: string;
  displayFormat?: string;
  scheduleType?: string;
  displayOrder?: string;
  endsAt?: string;
  maxViewsPerDay?: string;
  maxViewsPerWeek?: string;
  maxViewsPerMonth?: string;
};

type FormState = {
  id: string;
  title: string;
  description: string;
  linkUrl: string;
  audience: "" | "ALL" | "CUSTOMER" | "WORKER";
  displayFormat: "" | AdDisplayFormat;
  scheduleType: "" | AdScheduleType;
  scheduleDays: number[];
  maxViewsPerDay: string;
  maxViewsPerWeek: string;
  maxViewsPerMonth: string;
  displayOrder: string;
  active: boolean;
  startsAt: string;
  endsAt: string;
  existingMediaUrl: string | null;
  existingMediaType: "IMAGE" | "VIDEO";
  removeMedia: boolean;
};

const blank = (nextOrder: number): FormState => ({
  id: "",
  title: "",
  description: "",
  linkUrl: "",
  audience: "",
  displayFormat: "",
  scheduleType: "",
  scheduleDays: [],
  maxViewsPerDay: "",
  maxViewsPerWeek: "",
  maxViewsPerMonth: "",
  displayOrder: String(nextOrder),
  active: true,
  startsAt: "",
  endsAt: "",
  existingMediaUrl: null,
  existingMediaType: "IMAGE",
  removeMedia: false,
});

// <input type="datetime-local"> needs "YYYY-MM-DDTHH:mm" in local time.
const toLocalInput = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const formatScheduleSummary = (ad: Advertisement) => {
  const type = ad.scheduleType || "ALWAYS";
  const days = Array.isArray(ad.scheduleDays) ? ad.scheduleDays : [];
  if (type === "WEEKLY") {
    if (days.length === 0) return "Weekly (All days)";
    const names = days.map((d) => WEEKDAYS.find((w) => w.value === d)?.label ?? d).join(", ");
    return `Weekly (${names})`;
  }
  if (type === "MONTHLY") {
    if (days.length === 0) return "Monthly (All dates)";
    const list = days.length > 4 ? `${days.slice(0, 4).join(", ")} +${days.length - 4}` : days.join(", ");
    return `Monthly (Day ${list})`;
  }
  return SCHEDULE_LABEL[type];
};

const formatFrequencySummary = (ad: Advertisement) => {
  const type = ad.scheduleType || "ALWAYS";
  if (type === "ALWAYS") return "Unlimited";
  if (type === "DAILY") return ad.maxViewsPerDay ? `${ad.maxViewsPerDay}/day` : "Unlimited";
  if (type === "WEEKLY") return ad.maxViewsPerWeek ? `${ad.maxViewsPerWeek}/wk` : "Unlimited";
  if (type === "MONTHLY") return ad.maxViewsPerMonth ? `${ad.maxViewsPerMonth}/mo` : "Unlimited";
  return "Unlimited";
};

function MediaThumb({ ad }: { ad: Pick<Advertisement, "mediaUrl" | "mediaType"> }) {
  if (!ad.mediaUrl) {
    return (
      <span className="flex size-12 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <Megaphone className="size-5" />
      </span>
    );
  }
  if (ad.mediaType === "VIDEO") {
    return (
      <video src={ad.mediaUrl} className="size-12 rounded-md bg-black object-cover" muted preload="metadata" />
    );
  }
  return <img src={ad.mediaUrl} alt="" className="size-12 rounded-md object-cover" />;
}

function AdFormatPreview({
  format,
  mediaUrl,
  mediaType,
}: {
  format: "" | AdDisplayFormat;
  mediaUrl: string | null;
  mediaType: "IMAGE" | "VIDEO";
}) {
  const renderMedia = (className: string) => {
    if (!mediaUrl) {
      return (
        <div className={cn("flex items-center justify-center bg-sky-100 text-sky-700", className)}>
          <Megaphone className="size-5" />
        </div>
      );
    }
    if (mediaType === "VIDEO") {
      return (
        <video
          src={mediaUrl}
          autoPlay
          loop
          muted
          playsInline
          className={cn("bg-black object-contain", className)}
        />
      );
    }
    return <img src={mediaUrl} alt="Ad preview" className={cn("object-contain", className)} />;
  };

  return (
    <div className="rounded-xl border border-border bg-muted/40 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold text-foreground">Live App Preview</span>
        <Badge variant="secondary" className="text-[11px]">
          {format ? FORMAT_LABEL[format] : "Select shape"}
        </Badge>
      </div>

      {/* Miniature phone frame */}
      <div className="relative mx-auto flex h-64 w-44 flex-col overflow-hidden rounded-[22px] border-2 border-slate-700 bg-slate-100 shadow-sm">
        {/* Status bar + App header mockup */}
        <div className="bg-[#052333] px-3 py-2 text-white">
          <div className="h-1.5 w-10 rounded-full bg-sky-400/70" />
          <div className="mt-1 h-2 w-20 rounded-full bg-white/80" />
        </div>

        {/* Mock app content */}
        <div className="flex-1 space-y-2 p-2.5">
          <div className="h-7 rounded-lg bg-amber-400/80" />
          <div className="grid grid-cols-3 gap-1.5">
            <div className="h-9 rounded-md bg-white shadow-xs" />
            <div className="h-9 rounded-md bg-white shadow-xs" />
            <div className="h-9 rounded-md bg-white shadow-xs" />
          </div>
          <div className="h-6 rounded-md bg-white/80" />
        </div>

        {/* Rendered Ad according to selected displayFormat */}
        {!format ? null : format === "BOTTOM_LARGE_SQUARE" ? (
          <div className="relative mb-0 h-14 w-full overflow-hidden border-t border-sky-200 bg-white shadow-sm">
            <span className="absolute right-1 top-1 z-20 flex size-3.5 items-center justify-center rounded-full bg-slate-900/85 text-white">
              <X className="size-2.5" />
            </span>
            {renderMedia("size-full")}
          </div>
        ) : (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/80 p-3">
            <div className="relative flex items-center justify-center">
              <span className="absolute -right-2 -top-2 z-20 flex size-5 items-center justify-center rounded-full bg-slate-900 text-white shadow ring-1 ring-white/40">
                <X className="size-3" />
              </span>

              {format === "CIRCLE" && (
                <div className="size-28 overflow-hidden rounded-full border-2 border-sky-400 bg-white shadow-lg">
                  {renderMedia("size-full")}
                </div>
              )}

              {format === "SQUARE" && (
                <div className="size-28 overflow-hidden rounded-xl bg-white shadow-lg">
                  {renderMedia("size-full")}
                </div>
              )}

              {format === "RECTANGLE" && (
                <div className="h-20 w-36 overflow-hidden rounded-xl bg-white shadow-lg">
                  {renderMedia("size-full")}
                </div>
              )}

              {format === "FULL_PAGE" && (
                <div className="h-48 w-36 overflow-hidden rounded-xl bg-white shadow-lg">
                  {renderMedia("size-full")}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Bottom nav bar mockup */}
        <div className="flex h-6 items-center justify-around border-t border-slate-200 bg-white px-2">
          <div className="size-2 rounded-full bg-slate-300" />
          <div className="size-3.5 -translate-y-1 rounded-full bg-sky-500" />
          <div className="size-2 rounded-full bg-slate-300" />
        </div>
      </div>

      <p className="mt-2 text-center text-[11px] text-muted-foreground">
        {!format
          ? "Choose a display shape to preview"
          : format === "BOTTOM_LARGE_SQUARE"
            ? "Compact full-width bottom poster with close button"
            : "Centered full-page popup with close button (no text)"}
      </p>
    </div>
  );
}

function AdvertisementsPage() {
  const [ads, setAds] = useState<Advertisement[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<FormState | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Advertisement | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setAds(await adminService.listAdvertisements());
    } catch (err: any) {
      toast.error(err.message || "Failed to load advertisements");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const openNew = () => {
    const next = ads.reduce((m, a) => Math.max(m, a.displayOrder), 0) + 1;
    setFile(null);
    setErrors({});
    setEditing(blank(next));
  };

  const openEdit = (ad: Advertisement) => {
    setFile(null);
    setErrors({});
    setEditing({
      id: ad.id,
      title: ad.title,
      description: ad.description ?? "",
      linkUrl: ad.linkUrl ?? "",
      audience: ad.audience === "ADMIN" ? "ALL" : ad.audience,
      displayFormat: ad.displayFormat || "RECTANGLE",
      scheduleType: ad.scheduleType || "ALWAYS",
      scheduleDays: Array.isArray(ad.scheduleDays) ? ad.scheduleDays : [],
      maxViewsPerDay: ad.maxViewsPerDay != null ? String(ad.maxViewsPerDay) : "",
      maxViewsPerWeek: ad.maxViewsPerWeek != null ? String(ad.maxViewsPerWeek) : "",
      maxViewsPerMonth: ad.maxViewsPerMonth != null ? String(ad.maxViewsPerMonth) : "",
      displayOrder: String(ad.displayOrder),
      active: ad.active,
      startsAt: toLocalInput(ad.startsAt),
      endsAt: toLocalInput(ad.endsAt),
      existingMediaUrl: ad.mediaUrl ?? null,
      existingMediaType: ad.mediaType,
      removeMedia: false,
    });
  };

  const closeDialog = () => {
    setEditing(null);
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  const onPickFile = (f: File | null) => {
    if (!f) return;
    if (f.size > MAX_MEDIA_MB * 1024 * 1024) {
      toast.error(`File is too large. Maximum size is ${MAX_MEDIA_MB} MB.`);
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    setFile(f);
  };

  const toggleScheduleDay = (day: number) => {
    if (!editing) return;
    const exists = editing.scheduleDays.includes(day);
    const nextDays = exists
      ? editing.scheduleDays.filter((d) => d !== day)
      : [...editing.scheduleDays, day].sort((a, b) => a - b);
    setEditing({ ...editing, scheduleDays: nextDays });
  };

  const validate = () => {
    if (!editing) return false;
    const e: FormErrors = {};
    if (!editing.title.trim()) e.title = "Title is required.";
    if (editing.title.length > 120) e.title = "Title must be 120 characters or fewer.";
    if (!editing.displayFormat) e.displayFormat = "Display shape & placement is required.";
    if (!editing.audience) e.audience = "Please select who should see this ad.";
    if (!editing.scheduleType) e.scheduleType = "Frequency is required.";
    if (editing.description.length > 300) e.description = "Description must be 300 characters or fewer.";

    const trimmedLink = editing.linkUrl.trim();
    if (trimmedLink) {
      if (trimmedLink.length > 500) {
        e.linkUrl = "Link URL must be 500 characters or fewer.";
      } else {
        try {
          const parsed = new URL(trimmedLink);
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            e.linkUrl = "URL must start with http:// or https://.";
          }
        } catch {
          e.linkUrl = "Enter a valid URL (e.g. https://example.com).";
        }
      }
    }

    const order = Number(editing.displayOrder);
    if (editing.displayOrder.trim() === "" || !Number.isInteger(order) || order < 0)
      e.displayOrder = "Enter a whole number (0 or more).";

    if (editing.startsAt && editing.endsAt && new Date(editing.endsAt) < new Date(editing.startsAt))
      e.endsAt = "End must be after the start.";

    const parseCap = (raw: string): number | null | "invalid" => {
      if (!raw.trim()) return null;
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > 10000) return "invalid";
      return n;
    };

    const dayCap = editing.scheduleType === "DAILY" ? parseCap(editing.maxViewsPerDay) : null;
    const weekCap = editing.scheduleType === "WEEKLY" ? parseCap(editing.maxViewsPerWeek) : null;
    const monthCap = editing.scheduleType === "MONTHLY" ? parseCap(editing.maxViewsPerMonth) : null;

    if (dayCap === "invalid") e.maxViewsPerDay = "Whole number 1–10000";
    if (weekCap === "invalid") e.maxViewsPerWeek = "Whole number 1–10000";
    if (monthCap === "invalid") e.maxViewsPerMonth = "Whole number 1–10000";

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async () => {
    if (!editing || !validate()) return;
    const form = new FormData();
    form.append("title", editing.title.trim());
    form.append("description", editing.description.trim());
    form.append("linkUrl", editing.linkUrl.trim());
    form.append("audience", editing.audience);
    form.append("displayFormat", editing.displayFormat);
    form.append("scheduleType", editing.scheduleType);
    form.append(
      "scheduleDays",
      JSON.stringify(
        editing.scheduleType === "WEEKLY" || editing.scheduleType === "MONTHLY"
          ? editing.scheduleDays
          : [],
      ),
    );
    form.append("maxViewsPerDay", editing.scheduleType === "DAILY" ? editing.maxViewsPerDay.trim() : "");
    form.append("maxViewsPerWeek", editing.scheduleType === "WEEKLY" ? editing.maxViewsPerWeek.trim() : "");
    form.append("maxViewsPerMonth", editing.scheduleType === "MONTHLY" ? editing.maxViewsPerMonth.trim() : "");
    form.append("displayOrder", editing.displayOrder.trim());
    form.append("active", String(editing.active));
    form.append("startsAt", editing.startsAt ? new Date(editing.startsAt).toISOString() : "");
    form.append("endsAt", editing.endsAt ? new Date(editing.endsAt).toISOString() : "");
    if (file) form.append("media", file);
    else if (editing.removeMedia) form.append("removeMedia", "true");

    setSaving(true);
    try {
      await adminService.saveAdvertisement(form, editing.id || undefined);
      toast.success(editing.id ? "Advertisement updated" : "Advertisement created");
      closeDialog();
      await load();
    } catch (err: any) {
      toast.error(err.message || "Failed to save advertisement");
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (ad: Advertisement) => {
    try {
      const updated = await adminService.toggleAdvertisement(ad.id);
      setAds((prev) => prev.map((a) => (a.id === ad.id ? updated : a)));
      toast.success(updated.active ? "Advertisement activated" : "Advertisement paused");
    } catch (err: any) {
      toast.error(err.message || "Failed to update advertisement");
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setIsDeleting(true);
    try {
      await adminService.deleteAdvertisement(deleting.id);
      setAds((prev) => prev.filter((a) => a.id !== deleting.id));
      toast.success("Advertisement deleted");
      setDeleting(null);
    } catch (err: any) {
      toast.error(err.message || "Failed to delete advertisement");
    } finally {
      setIsDeleting(false);
    }
  };

  const shownMediaUrl = previewUrl ?? (editing?.removeMedia ? null : editing?.existingMediaUrl ?? null);
  const shownMediaType: "IMAGE" | "VIDEO" = file
    ? file.type.startsWith("video/")
      ? "VIDEO"
      : "IMAGE"
    : editing?.existingMediaType ?? "IMAGE";

  return (
    <>
      <PageHeader
        title="Advertisements"
        subtitle="Configure ad shapes, placements, weekly/monthly schedules, and per-day/week/month view limits for customer and worker apps."
        actions={
          <Button onClick={openNew}>
            <Plus className="size-4" /> New advertisement
          </Button>
        }
      />

      <Panel title="All advertisements" description="Ads play in display order, lowest number first.">
        {loading ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
        ) : ads.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-12 text-center">
            <Megaphone className="size-8 text-muted-foreground" />
            <p className="text-sm font-medium">No advertisements yet</p>
            <p className="text-xs text-muted-foreground">Create one to show it in the mobile apps.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-3 py-2 font-semibold">Order</th>
                  <th className="px-3 py-2 font-semibold">Media</th>
                  <th className="px-3 py-2 font-semibold">Advertisement</th>
                  <th className="px-3 py-2 font-semibold">Format</th>
                  <th className="px-3 py-2 font-semibold">Audience</th>
                  <th className="px-3 py-2 font-semibold">Schedule</th>
                  <th className="px-3 py-2 font-semibold">View Limits</th>
                  <th className="px-3 py-2 font-semibold">Active</th>
                  <th className="px-3 py-2 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ads.map((ad) => (
                  <tr key={ad.id} className="align-middle">
                    <td className="px-3 py-3 font-semibold">{ad.displayOrder}</td>
                    <td className="px-3 py-3">
                      <MediaThumb ad={ad} />
                    </td>
                    <td className="max-w-[260px] px-3 py-3">
                      <p className="truncate font-medium">{ad.title}</p>
                      {ad.description && (
                        <p className="truncate text-xs text-muted-foreground">{ad.description}</p>
                      )}
                      {ad.linkUrl && (
                        <a
                          href={ad.linkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 inline-flex max-w-full items-center gap-1 text-[11px] text-primary hover:underline"
                        >
                          <ExternalLink className="size-3 shrink-0" />
                          <span className="truncate">{ad.linkUrl}</span>
                        </a>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant="outline" className="whitespace-nowrap text-xs font-medium">
                        {FORMAT_LABEL[ad.displayFormat || "RECTANGLE"]}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-xs">{AUDIENCE_LABEL[ad.audience]}</td>
                    <td className="px-3 py-3 text-xs text-muted-foreground">
                      <div className="font-medium text-foreground">{formatScheduleSummary(ad)}</div>
                      {(ad.startsAt || ad.endsAt) && (
                        <div className="mt-0.5 text-[11px]">
                          {ad.startsAt ? new Date(ad.startsAt).toLocaleDateString() : "Now"} →{" "}
                          {ad.endsAt ? new Date(ad.endsAt).toLocaleDateString() : "No end"}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs text-muted-foreground">
                      {formatFrequencySummary(ad)}
                    </td>
                    <td className="px-3 py-3">
                      <Switch checked={ad.active} onCheckedChange={() => toggle(ad)} aria-label="Toggle active" />
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" onClick={() => openEdit(ad)} aria-label="Edit">
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          onClick={() => setDeleting(ad)}
                          aria-label="Delete"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Create / edit */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && !saving && closeDialog()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Edit advertisement" : "New advertisement"}</DialogTitle>
            <DialogDescription>
              Configure display shape, weekly/monthly schedule, and per-day / week / month view limits.
            </DialogDescription>
          </DialogHeader>

          {editing && (
            <div className="grid gap-5 md:grid-cols-[1fr_210px]">
              {/* Left column: configuration controls */}
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="ad-title">
                    Title <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="ad-title"
                    value={editing.title}
                    maxLength={120}
                    placeholder="e.g. Weekend Fuel Cashback"
                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  />
                  {errors.title && <p className="text-xs text-destructive">{errors.title}</p>}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ad-desc">Description (optional)</Label>
                  <Textarea
                    id="ad-desc"
                    rows={2}
                    maxLength={300}
                    placeholder="Short promotional copy shown with the ad"
                    value={editing.description}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  />
                  {errors.description && <p className="text-xs text-destructive">{errors.description}</p>}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ad-link-url">Redirect URL (optional)</Label>
                  <Input
                    id="ad-link-url"
                    type="url"
                    maxLength={500}
                    placeholder="https://example.com/offer"
                    value={editing.linkUrl}
                    onChange={(e) => setEditing({ ...editing, linkUrl: e.target.value })}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    If set, tapping the poster in the app opens this link.
                  </p>
                  {errors.linkUrl && <p className="text-xs text-destructive">{errors.linkUrl}</p>}
                </div>

                {/* Display Format / Shape Picker */}
                <div className="space-y-2">
                  <Label>
                    Display Shape & Placement <span className="text-destructive">*</span>
                  </Label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {FORMAT_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const selected = editing.displayFormat === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setEditing({ ...editing, displayFormat: opt.value })}
                          className={cn(
                            "flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors",
                            selected
                              ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary"
                              : "border-border bg-background hover:bg-muted/50",
                          )}
                        >
                          <div className="flex items-center gap-1.5">
                            <Icon className={cn("size-4", selected ? "text-primary" : "text-muted-foreground")} />
                            <span className="text-xs font-semibold">{opt.label}</span>
                          </div>
                          <span className="text-[11px] leading-tight text-muted-foreground">{opt.hint}</span>
                        </button>
                      );
                    })}
                  </div>
                  {errors.displayFormat && <p className="text-xs text-destructive">{errors.displayFormat}</p>}
                </div>

                {/* Audience & Display Order */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>
                      Show to <span className="text-destructive">*</span>
                    </Label>
                    <Select
                      value={editing.audience}
                      onValueChange={(v) => setEditing({ ...editing, audience: v as FormState["audience"] })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select audience" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">Customers & Workers</SelectItem>
                        <SelectItem value="CUSTOMER">Customers only</SelectItem>
                        <SelectItem value="WORKER">Workers only</SelectItem>
                      </SelectContent>
                    </Select>
                    {errors.audience && <p className="text-xs text-destructive">{errors.audience}</p>}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ad-order">Display order</Label>
                    <Input
                      id="ad-order"
                      type="number"
                      min={0}
                      value={editing.displayOrder}
                      onChange={(e) => setEditing({ ...editing, displayOrder: e.target.value })}
                    />
                    {errors.displayOrder && <p className="text-xs text-destructive">{errors.displayOrder}</p>}
                  </div>
                </div>

                {/* Schedule & Recurrence */}
                <div className="space-y-3.5 rounded-lg border border-border p-3.5">
                  {/* 1. Heading */}
                  <div className="flex items-center gap-1.5">
                    <Calendar className="size-4 text-muted-foreground" />
                    <span className="text-sm font-semibold">Schedule & Recurrence</span>
                  </div>

                  {/* 2. Start Date & End Date */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="ad-start" className="text-xs">
                        Start date (optional)
                      </Label>
                      <Input
                        id="ad-start"
                        type="datetime-local"
                        value={editing.startsAt}
                        onChange={(e) => setEditing({ ...editing, startsAt: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="ad-end" className="text-xs">
                        End date (optional)
                      </Label>
                      <Input
                        id="ad-end"
                        type="datetime-local"
                        value={editing.endsAt}
                        onChange={(e) => setEditing({ ...editing, endsAt: e.target.value })}
                      />
                      {errors.endsAt && <p className="text-xs text-destructive">{errors.endsAt}</p>}
                    </div>
                  </div>

                  {/* 3. Frequency Selector */}
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">
                      Frequency <span className="text-destructive">*</span>
                    </Label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(["ALWAYS", "DAILY", "WEEKLY", "MONTHLY"] as AdScheduleType[]).map((st) => {
                        const active = editing.scheduleType === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() =>
                              setEditing({
                                ...editing,
                                scheduleType: st,
                                scheduleDays: st === editing.scheduleType ? editing.scheduleDays : [],
                                maxViewsPerDay: st === "DAILY" ? editing.maxViewsPerDay : "",
                                maxViewsPerWeek: st === "WEEKLY" ? editing.maxViewsPerWeek : "",
                                maxViewsPerMonth: st === "MONTHLY" ? editing.maxViewsPerMonth : "",
                              })
                            }
                            className={cn(
                              "rounded-md border px-2 py-1.5 text-xs font-medium transition-colors",
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-background hover:bg-muted",
                            )}
                          >
                            {SCHEDULE_LABEL[st]}
                          </button>
                        );
                      })}
                    </div>
                    {errors.scheduleType && <p className="text-xs text-destructive">{errors.scheduleType}</p>}
                  </div>

                  {/* 4. Conditional Day / Calendar Selection */}
                  {editing.scheduleType === "WEEKLY" && (
                    <div className="space-y-1.5 rounded-md border border-border/70 bg-muted/20 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-xs text-muted-foreground">Days of week</Label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setEditing({
                                ...editing,
                                scheduleDays: WEEKDAYS.map((d) => d.value),
                              })
                            }
                            className="rounded px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10"
                          >
                            All days
                          </button>
                          <button
                            type="button"
                            disabled={editing.scheduleDays.length === 0}
                            onClick={() => setEditing({ ...editing, scheduleDays: [] })}
                            className="rounded px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-muted disabled:opacity-40"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {WEEKDAYS.map((day) => {
                          const selected = editing.scheduleDays.includes(day.value);
                          return (
                            <button
                              key={day.value}
                              type="button"
                              onClick={() => toggleScheduleDay(day.value)}
                              className={cn(
                                "rounded-md border py-1.5 text-center text-xs font-medium transition-colors",
                                selected
                                  ? "border-primary bg-primary/15 text-primary"
                                  : "border-border bg-background text-muted-foreground hover:bg-muted",
                              )}
                            >
                              {day.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {editing.scheduleType === "MONTHLY" && (
                    <div className="space-y-1.5 rounded-md border border-border/70 bg-muted/20 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-xs text-muted-foreground">Dates of month</Label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setEditing({
                                ...editing,
                                scheduleDays: [...MONTH_DAYS],
                              })
                            }
                            className="rounded px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10"
                          >
                            All days
                          </button>
                          <button
                            type="button"
                            disabled={editing.scheduleDays.length === 0}
                            onClick={() => setEditing({ ...editing, scheduleDays: [] })}
                            className="rounded px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-muted disabled:opacity-40"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {MONTH_DAYS.map((day) => {
                          const selected = editing.scheduleDays.includes(day);
                          return (
                            <button
                              key={day}
                              type="button"
                              onClick={() => toggleScheduleDay(day)}
                              className={cn(
                                "rounded-md border py-1 text-center text-xs font-medium transition-colors",
                                selected
                                  ? "border-primary bg-primary/15 text-primary"
                                  : "border-border bg-background text-muted-foreground hover:bg-muted",
                              )}
                            >
                              {day}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* 5. Display Limits Per User (Conditional) */}
                {editing.scheduleType !== "" && editing.scheduleType !== "ALWAYS" && (
                  <div className="space-y-2.5 rounded-lg border border-border p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Repeat className="size-4 text-muted-foreground" />
                        <span className="text-sm font-semibold">Display Limits Per User</span>
                      </div>
                      <span className="text-[11px] text-muted-foreground">Leave blank for unlimited</span>
                    </div>

                    {editing.scheduleType === "DAILY" && (
                      <div className="space-y-1">
                        <Label htmlFor="ad-cap-day" className="text-xs">
                          Times / Day
                        </Label>
                        <Input
                          id="ad-cap-day"
                          type="number"
                          min={1}
                          max={10000}
                          placeholder="Unlimited"
                          value={editing.maxViewsPerDay}
                          onChange={(e) => setEditing({ ...editing, maxViewsPerDay: e.target.value })}
                        />
                        {errors.maxViewsPerDay && (
                          <p className="text-[11px] text-destructive">{errors.maxViewsPerDay}</p>
                        )}
                      </div>
                    )}

                    {editing.scheduleType === "WEEKLY" && (
                      <div className="space-y-1">
                        <Label htmlFor="ad-cap-week" className="text-xs">
                          Times / Week
                        </Label>
                        <Input
                          id="ad-cap-week"
                          type="number"
                          min={1}
                          max={10000}
                          placeholder="Unlimited"
                          value={editing.maxViewsPerWeek}
                          onChange={(e) => setEditing({ ...editing, maxViewsPerWeek: e.target.value })}
                        />
                        {errors.maxViewsPerWeek && (
                          <p className="text-[11px] text-destructive">{errors.maxViewsPerWeek}</p>
                        )}
                      </div>
                    )}

                    {editing.scheduleType === "MONTHLY" && (
                      <div className="space-y-1">
                        <Label htmlFor="ad-cap-month" className="text-xs">
                          Times / Month
                        </Label>
                        <Input
                          id="ad-cap-month"
                          type="number"
                          min={1}
                          max={10000}
                          placeholder="Unlimited"
                          value={editing.maxViewsPerMonth}
                          onChange={(e) => setEditing({ ...editing, maxViewsPerMonth: e.target.value })}
                        />
                        {errors.maxViewsPerMonth && (
                          <p className="text-[11px] text-destructive">{errors.maxViewsPerMonth}</p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Media upload */}
                <div className="space-y-2">
                  <Label>Image or video (optional)</Label>
                  <input
                    ref={fileInput}
                    type="file"
                    accept={ACCEPT}
                    className="hidden"
                    onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
                  />
                  {shownMediaUrl ? (
                    <div className="relative overflow-hidden rounded-lg border border-border bg-muted">
                      {shownMediaType === "VIDEO" ? (
                        <video src={shownMediaUrl} controls muted className="max-h-40 w-full bg-black" />
                      ) : (
                        <img src={shownMediaUrl} alt="Preview" className="max-h-40 w-full object-contain" />
                      )}
                      <button
                        type="button"
                        className="absolute right-2 top-2 rounded-full bg-background/90 p-1 shadow"
                        aria-label="Remove media"
                        onClick={() => {
                          setFile(null);
                          if (fileInput.current) fileInput.current.value = "";
                          setEditing({ ...editing, removeMedia: true });
                        }}
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                      <Upload className="size-4" /> {shownMediaUrl ? "Replace file" : "Choose file"}
                    </Button>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      {shownMediaType === "VIDEO" ? <Video className="size-3.5" /> : <ImageIcon className="size-3.5" />}
                      JPG, PNG, WEBP, GIF, MP4, WEBM · max {MAX_MEDIA_MB} MB
                    </span>
                  </div>
                </div>

                {/* Active toggle */}
                <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                  <div>
                    <p className="text-sm font-medium">Active</p>
                    <p className="text-xs text-muted-foreground">Inactive ads are never shown in the apps.</p>
                  </div>
                  <Switch checked={editing.active} onCheckedChange={(v) => setEditing({ ...editing, active: v })} />
                </div>
              </div>

              {/* Right column: sticky live preview */}
              <div className="md:sticky md:top-0 md:self-start">
                <AdFormatPreview
                  format={editing.displayFormat}
                  mediaUrl={shownMediaUrl}
                  mediaType={shownMediaType}
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={closeDialog} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving ? "Saving…" : editing?.id ? "Save changes" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && !isDeleting && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete advertisement?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleting?.title}” and its uploaded media will be removed permanently.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
              disabled={isDeleting}
            >
              {isDeleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
