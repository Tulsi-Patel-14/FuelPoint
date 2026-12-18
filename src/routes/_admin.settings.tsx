import { createFileRoute } from "@tanstack/react-router";
import { AlertCircle, Clock, Loader2, MapPin, Plus, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { PageHeader, Panel } from "@/components/admin/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAdmin } from "@/lib/admin-store";
import {
  adminService,
  calculateShiftDurationLabel,
  formatTime12h,
  type ShiftConfig,
  type StationSettings,
} from "@/services/adminService";

export const Route = createFileRoute("/_admin/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Vardan FuelOps Admin" },
      {
        name: "description",
        content: "Manage your station geofence and shift configuration.",
      },
      { property: "og:title", content: "Settings — Vardan FuelOps Admin" },
      {
        property: "og:description",
        content: "Manage your station geofence and shift configuration.",
      },
    ],
  }),
  component: SettingsPage,
});

interface StationFormErrors {
  stationName?: string | undefined;
  latitude?: string | undefined;
  longitude?: string | undefined;
  radiusMeters?: string | undefined;
}

interface ShiftFormErrors {
  name?: string | undefined;
  startTime?: string | undefined;
  endTime?: string | undefined;
}

const createBlankShift = (): ShiftConfig => ({
  id: "",
  name: "",
  startTime: "",
  endTime: "",
});

function SettingsPage() {
  const { refreshShifts, getWorkers } = useAdmin();
  const [activeTab, setActiveTab] = useState<"station" | "shifts">("station");

  // Station & Geofence state
  const [settings, setSettings] = useState<StationSettings>({
    stationName: "",
    latitude: 0,
    longitude: 0,
    radiusMeters: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<StationFormErrors>({});

  // Shifts state
  const [shiftItems, setShiftItems] = useState<ShiftConfig[]>([]);
  const [isLoadingShifts, setIsLoadingShifts] = useState(true);
  const [shiftsLoadError, setShiftsLoadError] = useState<string | null>(null);
  const [shiftErrors, setShiftErrors] = useState<ShiftFormErrors[]>([]);
  const [isSavingAllShifts, setIsSavingAllShifts] = useState(false);

  useEffect(() => {
    let mounted = true;
    const fetchSettings = async () => {
      try {
        const data = await adminService.getStationSettings();
        if (mounted && data) {
          setSettings(data);
        }
      } catch (err: any) {
        if (mounted) toast.error("Failed to load settings", { description: err.message });
      } finally {
        if (mounted) setIsLoading(false);
      }
    };
    fetchSettings();
    return () => {
      mounted = false;
    };
  }, []);

  const fetchShifts = useCallback(async () => {
    setIsLoadingShifts(true);
    setShiftsLoadError(null);
    try {
      const list = await adminService.getShifts();
      const sliced = list.slice(0, 3);
      setShiftItems(sliced);
      setShiftErrors(sliced.map(() => ({})));
    } catch (err: any) {
      setShiftsLoadError(err?.message || "Failed to load shift configuration from backend.");
    } finally {
      setIsLoadingShifts(false);
    }
  }, []);

  useEffect(() => {
    fetchShifts();
  }, [fetchShifts]);

  const validateForm = () => {
    const newErrors: StationFormErrors = {};

    if (!settings.stationName.trim()) {
      newErrors.stationName = "Station Name cannot be empty.";
    }

    const lat = Number(settings.latitude);
    if (isNaN(lat) || lat < -90 || lat > 90) {
      newErrors.latitude = "Must be a valid number between -90 and 90.";
    }

    const lng = Number(settings.longitude);
    if (isNaN(lng) || lng < -180 || lng > 180) {
      newErrors.longitude = "Must be a valid number between -180 and 180.";
    }

    const radius = Number(settings.radiusMeters);
    if (isNaN(radius) || radius <= 0) {
      newErrors.radiusMeters = "Geofence radius must be a positive number in meters.";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validateForm()) {
      toast.error("Please correct the errors in the form.");
      return;
    }

    setIsSaving(true);
    try {
      const updated = await adminService.updateStationSettings({
        stationName: settings.stationName.trim(),
        latitude: Number(settings.latitude),
        longitude: Number(settings.longitude),
        radiusMeters: Number(settings.radiusMeters),
      });
      setSettings(updated);
      setErrors({});
      toast.success("Settings saved successfully");
    } catch (err: any) {
      toast.error("Failed to save settings", { description: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const updateShiftField = (
    idx: number,
    field: "name" | "startTime" | "endTime",
    value: string,
  ) => {
    setShiftItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item)),
    );
    setShiftErrors((prev) =>
      prev.map((errObj, i) => (i === idx ? { ...errObj, [field]: undefined } : errObj)),
    );
  };

  const validateSingleShift = (shift: ShiftConfig, idx: number, all: ShiftConfig[]): ShiftFormErrors => {
    const err: ShiftFormErrors = {};
    const trimmedName = shift.name.trim();
    if (!trimmedName) {
      err.name = "Shift name is required.";
    } else {
      const duplicate = all.some(
        (other, otherIdx) =>
          otherIdx !== idx && other.name.trim().toLowerCase() === trimmedName.toLowerCase(),
      );
      if (duplicate) {
        err.name = "Shift names must be unique.";
      }
    }

    if (!shift.startTime) {
      err.startTime = "Start time is required.";
    }
    if (!shift.endTime) {
      err.endTime = "End time is required.";
    } else if (shift.startTime && shift.endTime === shift.startTime) {
      err.endTime = "End time must differ from start time.";
    }
    return err;
  };

  const handleSaveAllShifts = async () => {
    if (shiftItems.length === 0) return;
    const allErrs = shiftItems.map((s, idx) => validateSingleShift(s, idx, shiftItems));
    const hasAnyError = allErrs.some((e) => Object.keys(e).length > 0);
    setShiftErrors(allErrs);

    if (hasAnyError) {
      toast.error("Please fix the errors in shift configuration.");
      return;
    }

    setIsSavingAllShifts(true);
    try {
      const saved = await adminService.updateShifts(shiftItems);
      const next = (saved.length > 0 ? saved : shiftItems).slice(0, 3);
      setShiftItems(next);
      setShiftErrors(next.map(() => ({})));
      await Promise.all([
        fetchShifts(),
        refreshShifts().catch(() => []),
        getWorkers({ all: true }).catch(() => []),
      ]);
      toast.success("All shifts saved successfully");
    } catch (err: any) {
      toast.error("Failed to save shifts", { description: err?.message });
    } finally {
      setIsSavingAllShifts(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Settings"
        subtitle="Manage your station geofence and shift configuration."
      />

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "station" | "shifts")}
        className="space-y-4"
      >
        <TabsList>
          <TabsTrigger value="station" className="gap-1.5">
            <MapPin className="size-4" />
            Station &amp; Geofence
          </TabsTrigger>
          <TabsTrigger value="shifts" className="gap-1.5">
            <Clock className="size-4" />
            Manage Shifts
          </TabsTrigger>
        </TabsList>

        <TabsContent value="station">
          <Panel title="Station & Geofence Settings">
            {isLoading ? (
              <div className="flex h-32 items-center justify-center">
                <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              </div>
            ) : (
              <div className="space-y-6 max-w-xl">
                <div className="space-y-2">
                  <Label htmlFor="stationName">
                    Station Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="stationName"
                    value={settings.stationName}
                    onChange={(e) => {
                      setSettings({ ...settings, stationName: e.target.value });
                      if (errors.stationName) {
                        setErrors((prev) => ({ ...prev, stationName: undefined }));
                      }
                    }}
                    placeholder="e.g. Nayara Energy - Ahmedabad"
                    className={errors.stationName ? "border-destructive" : ""}
                  />
                  {errors.stationName && (
                    <p className="mt-1 text-xs text-destructive">{errors.stationName}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="latitude">
                    Latitude <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="latitude"
                    type="number"
                    step="any"
                    value={settings.latitude === 0 ? "" : settings.latitude}
                    onChange={(e) => {
                      setSettings({ ...settings, latitude: e.target.value as unknown as number });
                      if (errors.latitude) {
                        setErrors((prev) => ({ ...prev, latitude: undefined }));
                      }
                    }}
                    placeholder="e.g. 23.0225"
                    className={errors.latitude ? "border-destructive" : ""}
                  />
                  {errors.latitude && (
                    <p className="mt-1 text-xs text-destructive">{errors.latitude}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="longitude">
                    Longitude <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="longitude"
                    type="number"
                    step="any"
                    value={settings.longitude === 0 ? "" : settings.longitude}
                    onChange={(e) => {
                      setSettings({ ...settings, longitude: e.target.value as unknown as number });
                      if (errors.longitude) {
                        setErrors((prev) => ({ ...prev, longitude: undefined }));
                      }
                    }}
                    placeholder="e.g. 72.5714"
                    className={errors.longitude ? "border-destructive" : ""}
                  />
                  {errors.longitude && (
                    <p className="mt-1 text-xs text-destructive">{errors.longitude}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="radiusMeters">
                    Geofence Radius (meters) <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="radiusMeters"
                    type="number"
                    step="any"
                    min="1"
                    value={settings.radiusMeters === 0 ? "" : settings.radiusMeters}
                    onChange={(e) => {
                      setSettings({
                        ...settings,
                        radiusMeters: e.target.value as unknown as number,
                      });
                      if (errors.radiusMeters) {
                        setErrors((prev) => ({ ...prev, radiusMeters: undefined }));
                      }
                    }}
                    placeholder="e.g. 150"
                    className={errors.radiusMeters ? "border-destructive" : ""}
                  />
                  {errors.radiusMeters && (
                    <p className="mt-1 text-xs text-destructive">{errors.radiusMeters}</p>
                  )}
                </div>

                <div className="pt-4">
                  <Button onClick={handleSave} disabled={isSaving || isLoading}>
                    {isSaving ? "Saving..." : "Save Changes"}
                  </Button>
                </div>
              </div>
            )}
          </Panel>
        </TabsContent>

        <TabsContent value="shifts">
          <Panel
            title="Manage Shifts"
            description="Edit the names and start/end timings for your 3 station shifts."
            actions={
              !isLoadingShifts &&
              !shiftsLoadError &&
              shiftItems.length > 0 &&
              shiftItems.length < 3 ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShiftItems((prev) => [...prev, createBlankShift()]);
                    setShiftErrors((prev) => [...prev, {}]);
                  }}
                >
                  <Plus className="size-4" /> Add shift
                </Button>
              ) : undefined
            }
          >
            {isLoadingShifts ? (
              <div className="flex h-32 items-center justify-center">
                <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              </div>
            ) : shiftsLoadError ? (
              <div className="flex flex-col items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
                <div className="flex items-center gap-2 font-medium text-destructive">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{shiftsLoadError}</span>
                </div>
                <Button variant="outline" size="sm" onClick={fetchShifts}>
                  <RefreshCw className="size-4" /> Retry
                </Button>
              </div>
            ) : shiftItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-10 text-center">
                <Clock className="size-8 text-muted-foreground" />
                <p className="mt-3 text-sm font-medium text-foreground">
                  No shifts configured on the server yet
                </p>
                <p className="mt-1 max-w-md text-xs text-muted-foreground">
                  Set up the 3 station shifts with custom names and start/end timings.
                </p>
                <Button
                  className="mt-4"
                  onClick={() => {
                    setShiftItems([createBlankShift(), createBlankShift(), createBlankShift()]);
                    setShiftErrors([{}, {}, {}]);
                  }}
                >
                  <Plus className="size-4" /> Set up 3 shifts
                </Button>
              </div>
            ) : (
              <div className="space-y-4 max-w-3xl">
                {shiftItems.map((shift, idx) => {
                  const err = shiftErrors[idx] ?? {};
                  const start12 = formatTime12h(shift.startTime);
                  const end12 = formatTime12h(shift.endTime);
                  const duration = calculateShiftDurationLabel(shift.startTime, shift.endTime);
                  const isOvernight = Boolean(
                    shift.startTime && shift.endTime && shift.endTime < shift.startTime,
                  );

                  return (
                    <div
                      key={shift.id || `shift-slot-${idx}`}
                      className="rounded-xl border border-border bg-muted/20 p-4 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center rounded-md bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                            Shift {idx + 1}
                          </span>
                          {start12 && end12 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-background px-2.5 py-0.5 text-xs font-medium text-muted-foreground border border-border">
                              <Clock className="size-3" />
                              {start12} – {end12}
                              {duration ? ` · ${duration}` : ""}
                            </span>
                          )}
                          {isOvernight && (
                            <span className="rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                              Overnight
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div className="space-y-1.5">
                          <Label htmlFor={`shift-name-${idx}`}>
                            Shift Name <span className="text-destructive">*</span>
                          </Label>
                          <Input
                            id={`shift-name-${idx}`}
                            placeholder={`e.g. Shift ${idx + 1}`}
                            value={shift.name}
                            onChange={(e) => updateShiftField(idx, "name", e.target.value)}
                            className={err.name ? "border-destructive" : ""}
                          />
                          {err.name && <p className="text-xs text-destructive">{err.name}</p>}
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor={`shift-start-${idx}`}>
                            Start Time <span className="text-destructive">*</span>
                          </Label>
                          <Input
                            id={`shift-start-${idx}`}
                            type="time"
                            value={shift.startTime}
                            onChange={(e) => updateShiftField(idx, "startTime", e.target.value)}
                            className={err.startTime ? "border-destructive" : ""}
                          />
                          {err.startTime && (
                            <p className="text-xs text-destructive">{err.startTime}</p>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor={`shift-end-${idx}`}>
                            End Time <span className="text-destructive">*</span>
                          </Label>
                          <Input
                            id={`shift-end-${idx}`}
                            type="time"
                            value={shift.endTime}
                            onChange={(e) => updateShiftField(idx, "endTime", e.target.value)}
                            className={err.endTime ? "border-destructive" : ""}
                          />
                          {err.endTime && <p className="text-xs text-destructive">{err.endTime}</p>}
                        </div>
                      </div>
                    </div>
                  );
                })}

                <div className="flex items-center gap-3 pt-2">
                  <Button
                    onClick={handleSaveAllShifts}
                    disabled={isSavingAllShifts}
                  >
                    {isSavingAllShifts && <Loader2 className="size-4 animate-spin" />}
                    {isSavingAllShifts ? "Saving Shifts..." : "Save Changes"}
                  </Button>
                </div>
              </div>
            )}
          </Panel>
        </TabsContent>
      </Tabs>
    </>
  );
}
