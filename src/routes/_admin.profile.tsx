import { createFileRoute } from "@tanstack/react-router";
import { Camera, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PageHeader, Panel } from "@/components/admin/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAdmin } from "@/lib/admin-store";
import { adminService, formatDate } from "@/services/adminService";

export const Route = createFileRoute("/_admin/profile")({
  head: () => ({
    meta: [
      { title: "My Profile — Vardan FuelOps Admin" },
      {
        name: "description",
        content: "Manage your admin account details, contact information and password.",
      },
      { property: "og:title", content: "My Profile — Vardan FuelOps Admin" },
      {
        property: "og:description",
        content: "Admin account details, contact information and password settings.",
      },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { profile, updateProfile } = useAdmin();

  const [activeTab, setActiveTab] = useState<"basic" | "password">("basic");

  // Basic Details form state
  const [form, setForm] = useState({
    name: profile.name || "",
    email: profile.email || "",
    phone: profile.phone || "",
    location: profile.location || "",
  });
  const [isSaving, setIsSaving] = useState(false);

  // Sync form when profile data loads from backend
  useEffect(() => {
    if (profile) {
      setForm({
        name: profile.name || "",
        email: profile.email || "",
        phone: profile.phone || "",
        location: profile.location || "",
      });
    }
  }, [profile]);

  // Change Password form state
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNext, setShowNext] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isUpdatingPw, setIsUpdatingPw] = useState(false);

  const handleSaveProfile = async () => {
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      toast.error("Full Name is required.");
      return;
    }

    setIsSaving(true);
    try {
      const updated = await adminService.updateProfile({ name: trimmedName });
      updateProfile(
        updated || {
          ...profile,
          name: trimmedName,
          initials: trimmedName
            .split(" ")
            .map((n) => n[0])
            .join("")
            .toUpperCase()
            .slice(0, 2),
        }
      );
      toast.success("Profile updated successfully");
    } catch (err: any) {
      toast.error(err.message || "Failed to update profile");
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdatePassword = async () => {
    if (!pw.current.trim()) {
      toast.error("Current password is required.");
      return;
    }
    if (!pw.next.trim()) {
      toast.error("New password is required.");
      return;
    }
    if (pw.next.length < 8) {
      toast.error("New password must be at least 8 characters long.");
      return;
    }
    if (!pw.confirm.trim()) {
      toast.error("Please confirm your new password.");
      return;
    }
    if (pw.next !== pw.confirm) {
      toast.error("New password and Confirm new password do not match.");
      return;
    }

    setIsUpdatingPw(true);
    try {
      await adminService.changePassword({
        currentPassword: pw.current,
        newPassword: pw.next,
        confirmPassword: pw.confirm,
      });
      setPw({ current: "", next: "", confirm: "" });
      setShowCurrent(false);
      setShowNext(false);
      setShowConfirm(false);
      toast.success("Password updated successfully");
    } catch (err: any) {
      toast.error(err.message || "Failed to update password");
    } finally {
      setIsUpdatingPw(false);
    }
  };

  return (
    <>
      <PageHeader title="My Profile" subtitle="Your administrator account and security settings." />

      <div className="grid gap-3 lg:grid-cols-3">
        {/* Left-side profile summary card — UNCHANGED */}
        <div className="surface-card p-4 text-center">
          <div className="relative mx-auto w-fit">
            <div className="gradient-brand flex size-20 items-center justify-center rounded-full text-2xl font-bold text-primary-foreground">
              {profile.initials}
            </div>
            <button
              onClick={() => toast.info("Avatar upload will connect to storage later.")}
              className="absolute right-0 bottom-0 flex size-8 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm hover:text-foreground cursor-pointer"
              aria-label="Change avatar"
            >
              <Camera className="size-4" />
            </button>
          </div>
          <h2 className="mt-3 text-lg font-semibold text-foreground">{profile.name}</h2>
          <p className="text-sm text-muted-foreground">{profile.email}</p>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            <ShieldCheck className="size-3.5" /> {profile.role}
          </span>

          <Separator className="my-3" />
          <dl className="space-y-3 text-left text-sm">
            {[
              ["Phone", profile.phone],
              ["Location", profile.location],
              ["Admin since", formatDate(profile.joinedAt)],
            ].map(([l, v]) => (
              <div key={l} className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">{l}</dt>
                <dd className="text-right font-medium text-foreground">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Right-side Account & Security card — with 2 tabs */}
        <div className="lg:col-span-2">
          <Panel title="Account & Security" description="Manage your admin details and password" className="h-full">
            <Tabs
              value={activeTab}
              onValueChange={(val) => setActiveTab(val as "basic" | "password")}
              className="w-full"
            >
              <TabsList className="mb-4 inline-flex h-9">
                <TabsTrigger value="basic">Basic Details</TabsTrigger>
                <TabsTrigger value="password">Change Password</TabsTrigger>
              </TabsList>

              {/* Tab 1: Basic Details */}
              <TabsContent value="basic" className="mt-0 focus-visible:outline-none">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="p-name">Full Name</Label>
                    <Input
                      id="p-name"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="Full Name"
                      disabled={isSaving}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="p-email">Email Address</Label>
                    <Input
                      id="p-email"
                      type="email"
                      value={profile.email || ""}
                      disabled
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="p-loc">Location</Label>
                    <Input
                      id="p-loc"
                      value={profile.location || ""}
                      disabled
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="p-phone">Phone Number</Label>
                    <Input
                      id="p-phone"
                      value={profile.phone || ""}
                      disabled
                    />
                  </div>
                </div>

                <div className="mt-4 flex justify-end">
                  <Button
                    size="sm"
                    onClick={handleSaveProfile}
                    disabled={isSaving}
                  >
                    {isSaving ? "Saving..." : "Save Changes"}
                  </Button>
                </div>
              </TabsContent>

              {/* Tab 2: Change Password */}
              <TabsContent value="password" className="mt-0 focus-visible:outline-none">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="pw-current">Current Password</Label>
                    <div className="relative">
                      <Input
                        id="pw-current"
                        type={showCurrent ? "text" : "password"}
                        placeholder="Current password"
                        value={pw.current}
                        onChange={(e) => setPw({ ...pw, current: e.target.value })}
                        className="pr-9"
                        disabled={isUpdatingPw}
                        autoComplete="current-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrent((v) => !v)}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                        tabIndex={-1}
                        aria-label={showCurrent ? "Hide current password" : "Show current password"}
                      >
                        {showCurrent ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pw-next">New Password</Label>
                    <div className="relative">
                      <Input
                        id="pw-next"
                        type={showNext ? "text" : "password"}
                        placeholder="New password"
                        value={pw.next}
                        onChange={(e) => setPw({ ...pw, next: e.target.value })}
                        className="pr-9"
                        disabled={isUpdatingPw}
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNext((v) => !v)}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                        tabIndex={-1}
                        aria-label={showNext ? "Hide new password" : "Show new password"}
                      >
                        {showNext ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pw-confirm">Confirm New Password</Label>
                    <div className="relative">
                      <Input
                        id="pw-confirm"
                        type={showConfirm ? "text" : "password"}
                        placeholder="Confirm new password"
                        value={pw.confirm}
                        onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
                        className="pr-9"
                        disabled={isUpdatingPw}
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm((v) => !v)}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                        tabIndex={-1}
                        aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                      >
                        {showConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex justify-end">
                  <Button
                    size="sm"
                    onClick={handleUpdatePassword}
                    disabled={isUpdatingPw}
                  >
                    {isUpdatingPw ? "Updating..." : "Update Password"}
                  </Button>
                </div>
              </TabsContent>
            </Tabs>
          </Panel>
        </div>
      </div>
    </>
  );
}
