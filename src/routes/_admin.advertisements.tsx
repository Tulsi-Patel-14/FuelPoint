import { createFileRoute } from "@tanstack/react-router";
import { ImageIcon, Megaphone, Pencil, Plus, Trash2, Upload, Video, X } from "lucide-react";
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
import { adminService, type Advertisement } from "@/services/adminService";

export const Route = createFileRoute("/_admin/advertisements")({
  head: () => ({
    meta: [
      { title: "Advertisements — FuelPoint Admin" },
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

type FormErrors = { title?: string; description?: string; displayOrder?: string; endsAt?: string };

type FormState = {
  id: string;
  title: string;
  description: string;
  audience: "ALL" | "CUSTOMER" | "WORKER";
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
  audience: "ALL",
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
      audience: ad.audience === "ADMIN" ? "ALL" : ad.audience,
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

  const validate = () => {
    if (!editing) return false;
    const e: FormErrors = {};
    if (!editing.title.trim()) e.title = "Title is required.";
    if (editing.title.length > 120) e.title = "Title must be 120 characters or fewer.";
    if (editing.description.length > 300) e.description = "Description must be 300 characters or fewer.";
    const order = Number(editing.displayOrder);
    if (editing.displayOrder.trim() === "" || !Number.isInteger(order) || order < 0)
      e.displayOrder = "Enter a whole number (0 or more).";
    if (editing.startsAt && editing.endsAt && new Date(editing.endsAt) < new Date(editing.startsAt))
      e.endsAt = "End must be after the start.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async () => {
    if (!editing || !validate()) return;
    const form = new FormData();
    form.append("title", editing.title.trim());
    form.append("description", editing.description.trim());
    form.append("audience", editing.audience);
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
        subtitle="Offers and promotions shown as a scrolling ticker at the bottom of the customer and worker app Home screens."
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
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-3 py-2 font-semibold">Order</th>
                  <th className="px-3 py-2 font-semibold">Media</th>
                  <th className="px-3 py-2 font-semibold">Advertisement</th>
                  <th className="px-3 py-2 font-semibold">Audience</th>
                  <th className="px-3 py-2 font-semibold">Schedule</th>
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
                    <td className="max-w-[320px] px-3 py-3">
                      <p className="truncate font-medium">{ad.title}</p>
                      {ad.description && (
                        <p className="truncate text-xs text-muted-foreground">{ad.description}</p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs">{AUDIENCE_LABEL[ad.audience]}</td>
                    <td className="px-3 py-3 text-xs text-muted-foreground">
                      {ad.startsAt || ad.endsAt ? (
                        <>
                          {ad.startsAt ? new Date(ad.startsAt).toLocaleDateString() : "Now"} →{" "}
                          {ad.endsAt ? new Date(ad.endsAt).toLocaleDateString() : "No end"}
                        </>
                      ) : (
                        "Always"
                      )}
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
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Edit advertisement" : "New advertisement"}</DialogTitle>
            <DialogDescription>Shown in the bottom ticker of the selected mobile apps.</DialogDescription>
          </DialogHeader>

          {editing && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="ad-title">Title</Label>
                <Input
                  id="ad-title"
                  value={editing.title}
                  maxLength={120}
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
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                />
                {errors.description && <p className="text-xs text-destructive">{errors.description}</p>}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Show to</Label>
                  <Select
                    value={editing.audience}
                    onValueChange={(v) => setEditing({ ...editing, audience: v as FormState["audience"] })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Customers & Workers</SelectItem>
                      <SelectItem value="CUSTOMER">Customers only</SelectItem>
                      <SelectItem value="WORKER">Workers only</SelectItem>
                    </SelectContent>
                  </Select>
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

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ad-start">Start (optional)</Label>
                  <Input
                    id="ad-start"
                    type="datetime-local"
                    value={editing.startsAt}
                    onChange={(e) => setEditing({ ...editing, startsAt: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ad-end">End (optional)</Label>
                  <Input
                    id="ad-end"
                    type="datetime-local"
                    value={editing.endsAt}
                    onChange={(e) => setEditing({ ...editing, endsAt: e.target.value })}
                  />
                  {errors.endsAt && <p className="text-xs text-destructive">{errors.endsAt}</p>}
                </div>
              </div>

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
                      <video src={shownMediaUrl} controls muted className="max-h-48 w-full bg-black" />
                    ) : (
                      <img src={shownMediaUrl} alt="Preview" className="max-h-48 w-full object-contain" />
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
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                    <Upload className="size-4" /> {shownMediaUrl ? "Replace file" : "Choose file"}
                  </Button>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    {shownMediaType === "VIDEO" ? <Video className="size-3.5" /> : <ImageIcon className="size-3.5" />}
                    JPG, PNG, WEBP, GIF, MP4, WEBM · max {MAX_MEDIA_MB} MB
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  The mobile ticker shows images as a small thumbnail next to the text. Videos appear as a play
                  icon with the text.
                </p>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                <div>
                  <p className="text-sm font-medium">Active</p>
                  <p className="text-xs text-muted-foreground">Inactive ads are never shown in the apps.</p>
                </div>
                <Switch checked={editing.active} onCheckedChange={(v) => setEditing({ ...editing, active: v })} />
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
