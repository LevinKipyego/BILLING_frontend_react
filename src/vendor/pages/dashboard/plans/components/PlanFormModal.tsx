import { useEffect, useId, useState } from "react";
import {
  XMarkIcon,
  StarIcon,
  CurrencyDollarIcon,
  ClockIcon,
  SignalIcon,
  ServerStackIcon,
  ChevronDownIcon,
  DevicePhoneMobileIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";

import type { TimeUnit } from "../types/plan";
import type { MikrotikDevice } from "../../../../types/device";

interface PlanFormValues {
  name: string;
  price: string;
  rate_limit: string;
  mikrotik: string;
  service_type: string;
  is_featured: boolean;
  device_no: number;
}

interface PlanFormModalProps {
  showForm: boolean;
  editingId: number | null;
  form: PlanFormValues;
  durationInput: string;
  timeUnit: TimeUnit;
  mikrotiks: MikrotikDevice[];
  loading: boolean;
  onClose: () => void;
  onSubmit: (
    e: React.FormEvent<HTMLFormElement>,
  ) => void | Promise<void>;
  setForm: React.Dispatch<React.SetStateAction<PlanFormValues>>;
  setDurationInput: (val: string) => void;
  setTimeUnit: (unit: TimeUnit) => void;
}

interface ErrorPopupState {
  title: string;
  messages: string[];
}

const RATE_LIMIT_OPTIONS = [
  { value: "512k/512k", label: "512 Kbps", description: "Basic browsing" },
  { value: "1M/1M", label: "1 Mbps", description: "Light usage" },
  { value: "2M/2M", label: "2 Mbps", description: "Everyday browsing" },
  { value: "3M/3M", label: "3 Mbps", description: "Standard usage" },
  { value: "5M/5M", label: "5 Mbps", description: "HD streaming" },
  { value: "6M/6M", label: "6 Mbps", description: "HD streaming" },
  { value: "7M/7M", label: "7 Mbps", description: "HD streaming" },
  { value: "8M/8M", label: "8 Mbps", description: "HD streaming" },
  { value: "9M/9M", label: "9 Mbps", description: "Heavy use streaming" },
  { value: "10M/10M", label: "10 Mbps", description: "Heavy usage" },
  { value: "12M/12M", label: "12 Mbps", description: "HD streaming" },
  { value: "15M/15M", label: "15 Mbps", description: "High Speed" },
  { value: "20M/20M", label: "20 Mbps", description: "High-speed access" },
  { value: "50M/50M", label: "50 Mbps", description: "Premium access" },
  { value: "100M/100M", label: "100 Mbps", description: "Ultra-fast access" },
  { value: "unlimited", label: "Unlimited", description: "No rate limit" },
] as const;

const FIELD_LABELS: Record<string, string> = {
  name: "Package name",
  price: "Price (KES)",
  service_type: "Service type",
  rate_limit: "Rate limit",
  device_no: "Allowed devices",
  mikrotik: "Target router",
  duration: "Duration",
  duration_minutes: "Duration",
  non_field_errors: "Package",
  detail: "Server response",
};

const inputClass =
  "w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-blue-300 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-blue-700";

const labelClass =
  "mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300";

const surfaceClass =
  "overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-700/80 dark:bg-slate-900/40";

function formatFieldPrefix(key: string): string {
  return FIELD_LABELS[key] ?? key.replace(/_/g, " ");
}

function collectPayloadMessages(payload: unknown, prefix = ""): string[] {
  if (payload == null) return [];

  if (typeof payload === "string") {
    const trimmed = payload.trim();
    if (!trimmed || trimmed.startsWith("<!DOCTYPE") || trimmed.startsWith("<html")) {
      return [];
    }
    return [prefix ? `${formatFieldPrefix(prefix)}: ${trimmed}` : trimmed];
  }

  if (Array.isArray(payload)) {
    return payload.flatMap((item) => collectPayloadMessages(item, prefix));
  }

  if (typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    const messages: string[] = [];

    for (const [key, value] of Object.entries(record)) {
      if (key === "status" || key === "code" || key === "success") continue;
      const nextPrefix =
        key === "non_field_errors" || key === "detail"
          ? prefix
          : prefix
            ? `${prefix}.${key}`
            : key;
      messages.push(...collectPayloadMessages(value, nextPrefix));
    }

    return messages;
  }

  return [String(payload)];
}

function extractBackendError(error: unknown): ErrorPopupState {
  const errObj =
    typeof error === "object" && error !== null
      ? (error as {
          message?: unknown;
          status?: unknown;
          response?: { status?: unknown; data?: unknown };
          data?: unknown;
        })
      : null;

  const statusCode = errObj?.response?.status ?? errObj?.status;
  const rawData = errObj?.response?.data ?? errObj?.data;

  const extracted = [
    ...collectPayloadMessages(rawData),
    ...(typeof errObj?.message === "string" && errObj.message.trim()
      ? [errObj.message.trim()]
      : []),
  ];

  const uniqueMessages = Array.from(new Set(extracted));

  const title =
    typeof statusCode === "number"
      ? `Request Failed (HTTP ${statusCode})`
      : "Could Not Save Package";

  return {
    title,
    messages:
      uniqueMessages.length > 0
        ? uniqueMessages
        : [
            "An unexpected error occurred while communicating with the server. Please check your connection and try again.",
          ],
  };
}

function RequiredMark() {
  return (
    <span
      className="ml-1 font-bold text-blue-600 dark:text-blue-400"
      aria-hidden="true"
    >
      *
    </span>
  );
}

function OptionalMark() {
  return (
    <span className="ml-1.5 text-[10px] font-medium text-slate-400 dark:text-slate-500">
      Optional
    </span>
  );
}

interface SectionProps {
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  title: string;
  description: string;
  open: boolean;
  onToggle: (nextOpen: boolean) => void;
  children: React.ReactNode;
}

function AccordionSection({
  icon: Icon,
  title,
  description,
  open,
  onToggle,
  children,
}: SectionProps) {
  return (
    <details
      className={`${surfaceClass} group`}
      open={open}
      onToggle={(event) => {
        const nextOpen = (event.currentTarget as HTMLDetailsElement).open;
        if (nextOpen !== open) {
          onToggle(nextOpen);
        }
      }}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-4 transition hover:bg-slate-50 dark:hover:bg-slate-800/60 sm:px-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-400">
          <Icon className="h-5 w-5" />
        </span>

        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-slate-900 dark:text-white">
            {title}
          </span>
          <span className="mt-0.5 block text-xs leading-5 text-slate-500 dark:text-slate-400">
            {description}
          </span>
        </span>

        <ChevronDownIcon
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </summary>

      <div className="border-t border-slate-100 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-900/30 sm:p-5">
        {children}
      </div>
    </details>
  );
}

export default function PlanFormModal({
  showForm,
  editingId,
  form,
  durationInput,
  timeUnit,
  mikrotiks,
  loading,
  onClose,
  onSubmit,
  setForm,
  setDurationInput,
  setTimeUnit,
}: PlanFormModalProps) {
  const generatedId = useId();
  const formId = `plan-form-${generatedId}`;
  const errorTitleId = `plan-error-${generatedId}`;

  const isHotspot = form.service_type === "HOTSPOT";

  const [detailsOpen, setDetailsOpen] = useState(true);
  const [durationOpen, setDurationOpen] = useState(false);
  const [networkOpen, setNetworkOpen] = useState(isHotspot);
  const [errorPopup, setErrorPopup] = useState<ErrorPopupState | null>(null);

  useEffect(() => {
    if (!showForm) {
      setErrorPopup(null);
      return;
    }
    setDetailsOpen(true);
    setDurationOpen(false);
    setNetworkOpen(form.service_type === "HOTSPOT");
  }, [showForm, editingId, form.service_type]);

  useEffect(() => {
    if (!showForm) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (errorPopup) {
        event.preventDefault();
        setErrorPopup(null);
      } else if (!loading) {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showForm, errorPopup, loading, onClose]);

  if (!showForm) return null;

  const updateForm = <K extends keyof PlanFormValues>(
    key: K,
    value: PlanFormValues[K],
  ) => {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  const selectedRate = RATE_LIMIT_OPTIONS.find(
    (option) => option.value === form.rate_limit,
  );

  const validateFields = (): {
    issues: string[];
    openDetails: boolean;
    openDuration: boolean;
    openNetwork: boolean;
  } => {
    const issues: string[] = [];
    let openDetails = false;
    let openDuration = false;
    let openNetwork = false;

    if (!form.name.trim()) {
      issues.push("Package name is required.");
      openDetails = true;
    }

    const parsedPrice = Number(form.price);
    if (form.price.trim() === "" || Number.isNaN(parsedPrice) || parsedPrice < 0) {
      issues.push("Price (KES) must be a valid number of 0 or higher.");
      openDetails = true;
    }

    if (!form.service_type.trim()) {
      issues.push("Service type is required.");
      openDetails = true;
    }

    const parsedDuration = Number(durationInput);
    if (
      durationInput.trim() === "" ||
      Number.isNaN(parsedDuration) ||
      !Number.isInteger(parsedDuration) ||
      parsedDuration < 1
    ) {
      issues.push("Duration value must be a whole number of at least 1.");
      openDuration = true;
    }

    if (!form.rate_limit.trim()) {
      issues.push("Rate limit speed profile is required.");
      openNetwork = true;
    }

    if (isHotspot) {
      const devices = Number(form.device_no);
      if (Number.isNaN(devices) || devices < 1 || devices > 50) {
        issues.push("Allowed devices must be between 1 and 50 for Hotspot plans.");
        openNetwork = true;
      }
    }

    return { issues, openDetails, openDuration, openNetwork };
  };

  const handleFormSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;

    const validation = validateFields();
    if (validation.issues.length > 0) {
      if (validation.openDetails) setDetailsOpen(true);
      if (validation.openDuration) setDurationOpen(true);
      if (validation.openNetwork) setNetworkOpen(true);

      setErrorPopup({
        title: "Missing or Invalid Fields",
        messages: validation.issues,
      });
      return;
    }

    setErrorPopup(null);

    try {
      await onSubmit(event);
    } catch (err) {
      setErrorPopup(extractBackendError(err));
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-sm sm:p-5"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !loading) {
            onClose();
          }
        }}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${formId}-title`}
          className="flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-950/20 dark:border-slate-700 dark:bg-slate-800 sm:rounded-3xl"
        >
          {/* Header */}
          <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-4 py-4 dark:border-slate-700 sm:px-6 sm:py-5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400">
                <SignalIcon className="h-5 w-5" />
              </div>

              <div className="min-w-0">
                <h2
                  id={`${formId}-title`}
                  className="text-base font-bold text-slate-900 dark:text-white sm:text-lg"
                >
                  {editingId ? "Edit package" : "Create package"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Configure your package and network access settings.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              aria-label="Close package form"
              className="shrink-0 rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </header>

          {/* Scrollable form */}
          <form
            id={formId}
            noValidate
            onSubmit={handleFormSubmit}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 sm:space-y-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                <RequiredMark /> Required field
              </span>
              <span>Optional fields can be left blank or disabled.</span>
            </div>

            {/* Package details */}
            <AccordionSection
              icon={CurrencyDollarIcon}
              title="Package details"
              description="Name, pricing, service type and visibility"
              open={detailsOpen}
              onToggle={setDetailsOpen}
            >
              <div className="space-y-4">
                <div>
                  <label htmlFor={`${formId}-name`} className={labelClass}>
                    Package name <RequiredMark />
                  </label>
                  <input
                    id={`${formId}-name`}
                    maxLength={100}
                    autoFocus
                    value={form.name}
                    onChange={(event) => updateForm("name", event.target.value)}
                    placeholder="e.g. Home Unlimited"
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor={`${formId}-price`} className={labelClass}>
                      Price (KES) <RequiredMark />
                    </label>
                    <input
                      id={`${formId}-price`}
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.price}
                      onChange={(event) => updateForm("price", event.target.value)}
                      placeholder="50.00"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label htmlFor={`${formId}-service`} className={labelClass}>
                      Service type <RequiredMark />
                    </label>
                    <select
                      id={`${formId}-service`}
                      value={form.service_type}
                      onChange={(event) => {
                        const nextService = event.target.value;
                        setForm((prev) => ({
                          ...prev,
                          service_type: nextService,
                          device_no:
                            nextService === "HOTSPOT"
                              ? prev.device_no || 1
                              : 1,
                        }));
                      }}
                      className={inputClass}
                    >
                      <option value="HOTSPOT">Hotspot</option>
                      <option value="PPPOE">PPPoE</option>
                      <option value="IPOE">IPoE</option>
                    </select>
                  </div>
                </div>

                {/* Featured Package Toggle Card */}
                <div
                  onClick={() => updateForm("is_featured", !form.is_featured)}
                  className={`flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-3.5 transition-all select-none ${
                    form.is_featured
                      ? "border-blue-300 bg-blue-50/90 shadow-sm shadow-blue-500/5 dark:border-blue-500/40 dark:bg-blue-500/10"
                      : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700/80 dark:bg-slate-900/50 dark:hover:border-slate-600"
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                        form.is_featured
                          ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                          : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      <StarIcon className="h-4 w-4" />
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                          Featured package
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase transition-colors ${
                            form.is_featured
                              ? "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300"
                              : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                          }`}
                        >
                          {form.is_featured ? "Enabled" : "Optional"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
                        Highlight this package with a badge in customer-facing plans.
                      </p>
                    </div>
                  </div>

                  {/* Pill Switch */}
                  <button
                    id={`${formId}-featured`}
                    type="button"
                    role="switch"
                    aria-checked={form.is_featured}
                    aria-label="Featured package"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateForm("is_featured", !form.is_featured);
                    }}
                    className={`group/toggle relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-4 focus:ring-blue-500/20 ${
                      form.is_featured
                        ? "bg-blue-600 dark:bg-blue-500"
                        : "bg-slate-200 dark:bg-slate-700"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-flex h-6 w-6 transform items-center justify-center rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                        form.is_featured ? "translate-x-5" : "translate-x-0"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full transition-colors ${
                          form.is_featured
                            ? "bg-blue-600"
                            : "bg-slate-300 dark:bg-slate-500"
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </div>
            </AccordionSection>

            {/* Access duration */}
            <AccordionSection
              icon={ClockIcon}
              title="Access duration"
              description="Set how long a customer can use the package"
              open={durationOpen}
              onToggle={setDurationOpen}
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor={`${formId}-duration`} className={labelClass}>
                    Duration value <RequiredMark />
                  </label>
                  <input
                    id={`${formId}-duration`}
                    type="number"
                    min="1"
                    step="1"
                    value={durationInput}
                    onChange={(event) => setDurationInput(event.target.value)}
                    placeholder="1"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor={`${formId}-unit`} className={labelClass}>
                    Time unit <RequiredMark />
                  </label>
                  <select
                    id={`${formId}-unit`}
                    value={timeUnit}
                    onChange={(event) =>
                      setTimeUnit(event.target.value as TimeUnit)
                    }
                    className={inputClass}
                  >
                    <option value="minutes">Minutes</option>
                    <option value="hours">Hours</option>
                    <option value="days">Days</option>
                  </select>
                </div>
              </div>
            </AccordionSection>

            {/* Network configuration */}
            <AccordionSection
              icon={ServerStackIcon}
              title="Network configuration"
              description="Choose speed limits, device concurrency and router assignment"
              open={networkOpen}
              onToggle={setNetworkOpen}
            >
              <div className="space-y-4">
                <div
                  className={`grid grid-cols-1 gap-4 ${
                    isHotspot ? "sm:grid-cols-2" : ""
                  }`}
                >
                  <div>
                    <label htmlFor={`${formId}-rate`} className={labelClass}>
                      Rate limit <RequiredMark />
                    </label>
                    <select
                      id={`${formId}-rate`}
                      value={form.rate_limit}
                      onChange={(event) =>
                        updateForm("rate_limit", event.target.value)
                      }
                      className={inputClass}
                    >
                      <option value="" disabled>
                        Select a speed profile
                      </option>

                      {RATE_LIMIT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label} — {option.description}
                        </option>
                      ))}
                    </select>

                    <p className="mt-1.5 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
                      {selectedRate
                        ? selectedRate.value === "unlimited"
                          ? "No speed cap will be applied by this package."
                          : `Selected profile: ${selectedRate.value}.`
                        : "Choose the upload and download speed profile."}
                    </p>
                  </div>

                  {/* Number of Devices (Shared Users) for Hotspot */}
                  {isHotspot && (
                    <div>
                      <label htmlFor={`${formId}-devices`} className={labelClass}>
                        <span className="inline-flex items-center gap-1.5">
                          <DevicePhoneMobileIcon className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                          Allowed devices (Shared users) <RequiredMark />
                        </span>
                      </label>
                      <input
                        id={`${formId}-devices`}
                        type="number"
                        min={1}
                        max={50}
                        step={1}
                        value={form.device_no ?? 1}
                        onChange={(event) => {
                          const parsed = parseInt(event.target.value, 10);
                          updateForm(
                            "device_no",
                            Number.isNaN(parsed) || parsed < 1 ? 1 : parsed,
                          );
                        }}
                        placeholder="1"
                        className={inputClass}
                      />
                      <p className="mt-1.5 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
                        Max concurrent devices per voucher/account (e.g., 2+ for multi-device bundles).
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor={`${formId}-router`} className={labelClass}>
                    Target router
                    <OptionalMark />
                  </label>
                  <select
                    id={`${formId}-router`}
                    value={form.mikrotik}
                    onChange={(event) => updateForm("mikrotik", event.target.value)}
                    className={inputClass}
                  >
                    <option value="">Global / All routers</option>

                    {mikrotiks.map((router) => (
                      <option key={router.id} value={String(router.id)}>
                        {router.identity_name || router.api_ip}
                      </option>
                    ))}
                  </select>

                  <p className="mt-1.5 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
                    Select a specific router or use your backend's global
                    package behavior.
                  </p>
                </div>
              </div>
            </AccordionSection>
          </form>

          {/* Sticky footer */}
          <footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-200 bg-white px-4 py-3 dark:border-slate-700 dark:bg-slate-800 sm:flex-row sm:justify-end sm:px-6 sm:py-4">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              Cancel
            </button>

            <button
              type="submit"
              form={formId}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              )}
              {loading
                ? "Saving package..."
                : editingId
                  ? "Update package"
                  : "Create package"}
            </button>
          </footer>
        </section>
      </div>

      {/* Validation & Backend Error Popup Modal */}
      {errorPopup && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setErrorPopup(null);
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={errorTitleId}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-red-200 bg-white shadow-2xl dark:border-red-500/30 dark:bg-slate-900"
          >
            <div className="flex items-start gap-3.5 border-b border-red-100 bg-red-50/80 px-5 py-4 dark:border-red-500/20 dark:bg-red-500/10">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600 dark:bg-red-500/20 dark:text-red-400">
                <ExclamationTriangleIcon className="h-5 w-5" />
              </div>

              <div className="min-w-0 flex-1">
                <h3
                  id={errorTitleId}
                  className="text-sm font-bold text-red-900 dark:text-red-200 sm:text-base"
                >
                  {errorPopup.title}
                </h3>
                <p className="mt-0.5 text-xs text-red-700/85 dark:text-red-300/80">
                  Review the issues below before saving:
                </p>
              </div>

              <button
                type="button"
                onClick={() => setErrorPopup(null)}
                aria-label="Close error message"
                className="rounded-lg p-1.5 text-red-600/80 transition hover:bg-red-100 hover:text-red-900 dark:text-red-300 dark:hover:bg-red-500/20"
              >
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto px-5 py-4">
              <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-200">
                {errorPopup.messages.map((msg, index) => (
                  <li key={`${index}-${msg}`} className="flex items-start gap-2.5">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" />
                    <span className="leading-5">{msg}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex justify-end border-t border-slate-100 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/60">
              <button
                type="button"
                onClick={() => setErrorPopup(null)}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 focus:outline-none focus:ring-4 focus:ring-red-500/20"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}