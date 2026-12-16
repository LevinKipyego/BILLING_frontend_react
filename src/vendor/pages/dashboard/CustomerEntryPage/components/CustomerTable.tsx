import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Users,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Phone,
  MapPin,
} from "lucide-react";

import CustomerRow from "./CustomerRow";
import CustomerActions from "./CustomerActions";
import ServiceBadge from "./ServiceBadge";
import StatusBadge from "./StatusBadge";
import CustomerFilter from "./CustomerFilter";
import type { StatusFilter } from "./CustomerFilter";
import type { Customer } from "../types/types";
import type { MikrotikDevice } from "../../../../types/device";
import { formatDate } from "../renewsubscriptions/utils/date";

export interface CustomerLocationFields {
  location?: string | null;
  address?: string | null;
  building?: string | null;
  floor?: string | null;
  phone_number?: string | null;
  phone?: string | null;
}

export type CustomerWithDetails = Customer & CustomerLocationFields;

interface Props {
  customers: CustomerWithDetails[];
  mikrotikDevices: MikrotikDevice[];
  loading?: boolean;
  onViewCustomer(customer: CustomerWithDetails): void;
  onCreatePPPoE(customer: CustomerWithDetails): void;
  onRenewCustomer?(customer: CustomerWithDetails, responseData?: unknown): void;
  onSuspendCustomer?(customer: CustomerWithDetails, responseData?: unknown): void;
  onDeleteCustomer?(customer: CustomerWithDetails, responseData?: unknown): void;
}

function getCustomerPhone(customer: CustomerWithDetails): string {
  return (customer.phone_number || customer.phone || "").trim();
}

function formatLocationSummary(customer: CustomerWithDetails): {
  primary: string;
  secondary: string;
} {
  const parts: string[] = [];
  if (customer.building?.trim()) parts.push(customer.building.trim());
  if (customer.floor?.trim()) parts.push(`Floor ${customer.floor.trim()}`);
  if (customer.address?.trim()) parts.push(customer.address.trim());

  const location = (customer.location || "").trim();
  const primary = location || parts[0] || "-";
  const secondary = location
    ? parts.join(" • ")
    : parts.slice(1).join(" • ");

  return { primary, secondary };
}

function isConfirmedRenewalResponse(responseData?: unknown): boolean {
  if (!responseData || typeof responseData !== "object") {
    return false;
  }
  const obj = responseData as Record<string, unknown>;
  if (obj.success === false || obj.error) {
    return false;
  }
  return (
    obj.success === true ||
    Boolean(obj.id) ||
    Boolean(obj.subscription) ||
    Boolean(obj.payload) ||
    Boolean(obj.expires_at) ||
    Boolean(obj.end_at) ||
    Boolean(obj.message)
  );
}

function extractResponseMessage(data: unknown, fallback: string): string {
  if (data && typeof data === "object") {
    const obj = data as { message?: string; detail?: string; error?: string };
    return obj.message || obj.detail || obj.error || fallback;
  }
  return fallback;
}

function mergeRenewalIntoCustomer(
  customer: CustomerWithDetails,
  responseData?: unknown,
): CustomerWithDetails {
  let planName = customer.plan_name;
  let expiresAt = customer.expires_at;

  if (responseData && typeof responseData === "object") {
    const obj = responseData as Record<string, unknown>;
    const payload =
      obj.payload && typeof obj.payload === "object"
        ? (obj.payload as Record<string, unknown>)
        : obj;

    if (typeof payload.plan_name === "string" && payload.plan_name) {
      planName = payload.plan_name;
    } else if (typeof obj.plan_name === "string" && obj.plan_name) {
      planName = obj.plan_name;
    }

    if (typeof payload.expires_at === "string" && payload.expires_at) {
      expiresAt = payload.expires_at;
    } else if (typeof payload.end_at === "string" && payload.end_at) {
      expiresAt = payload.end_at;
    } else if (typeof obj.expires_at === "string" && obj.expires_at) {
      expiresAt = obj.expires_at;
    }
  }

  return {
    ...customer,
    active: true,
    plan_name: planName,
    expires_at: expiresAt,
  };
}

function CopyButton({
  value,
  label,
  className = "",
}: {
  value: string;
  label: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  if (!value) return null;

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = value;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? `Copied ${label}` : `Copy ${label}: ${value}`}
      aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
        copied
          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
          : "text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-slate-200"
      } ${className}`}
    >
      {copied ? <Check size={12} className="shrink-0" /> : <Copy size={12} className="shrink-0" />}
      <span>{copied ? "Copied" : label}</span>
    </button>
  );
}

export default function CustomerTable({
  customers,
  mikrotikDevices,
  loading = false,
  onViewCustomer,
  onCreatePPPoE,
  onRenewCustomer,
  onSuspendCustomer,
  onDeleteCustomer,
}: Props) {
  const [tableCustomers, setTableCustomers] = useState<CustomerWithDetails[]>(customers);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  useEffect(() => {
    setTableCustomers(customers);
  }, [customers]);

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [serviceFilter, setServiceFilter] =
    useState<Parameters<typeof CustomerFilter>[0]["serviceFilter"]>("ALL");
  const [selectedMikrotik, setSelectedMikrotik] = useState("");

  // Pagination States
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const handleCustomerRenewed = (
    targetCustomer: CustomerWithDetails,
    responseData?: unknown,
  ) => {
    if (!isConfirmedRenewalResponse(responseData)) {
      onRenewCustomer?.(targetCustomer, responseData);
      return;
    }

    const updatedCustomer = mergeRenewalIntoCustomer(targetCustomer, responseData);

    setTableCustomers((prev) =>
      prev.map((item) => (item.id === updatedCustomer.id ? updatedCustomer : item)),
    );

    setBanner({
      type: "success",
      message: extractResponseMessage(
        responseData,
        `Subscription renewed for "${updatedCustomer.full_name}".`,
      ),
    });

    onRenewCustomer?.(updatedCustomer, responseData);
  };

  const handleCustomerSuspended = (
    updatedCustomer: CustomerWithDetails,
    responseData?: unknown,
  ) => {
    setTableCustomers((prev) =>
      prev.map((item) =>
        item.id === updatedCustomer.id
          ? { ...item, ...updatedCustomer, active: false }
          : item,
      ),
    );
    setBanner({
      type: "success",
      message: extractResponseMessage(
        responseData,
        `Customer "${updatedCustomer.full_name}" has been suspended.`,
      ),
    });
    onSuspendCustomer?.(updatedCustomer, responseData);
  };

  const handleCustomerDeleted = (
    deletedCustomer: CustomerWithDetails,
    responseData?: unknown,
  ) => {
    setTableCustomers((prev) => prev.filter((item) => item.id !== deletedCustomer.id));
    setBanner({
      type: "success",
      message: extractResponseMessage(
        responseData,
        `Customer "${deletedCustomer.full_name}" deleted successfully.`,
      ),
    });
    onDeleteCustomer?.(deletedCustomer, responseData);
  };

  const handleActionError = (action: "suspend" | "delete", message: string) => {
    setBanner({
      type: "error",
      message: message || `Failed to ${action} customer.`,
    });
  };

  // 1. Filter Logic
  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return tableCustomers.filter((customer) => {
      const phone = getCustomerPhone(customer).toLowerCase();
      const matchesSearch =
        !q ||
        customer.full_name?.toLowerCase().includes(q) ||
        customer.username?.toLowerCase().includes(q) ||
        phone.includes(q) ||
        customer.router_ip?.toLowerCase().includes(q) ||
        customer.location?.toLowerCase().includes(q) ||
        customer.address?.toLowerCase().includes(q) ||
        customer.building?.toLowerCase().includes(q) ||
        customer.floor?.toLowerCase().includes(q);

      let matchesStatus = true;
      if (statusFilter === "ACTIVE") {
        matchesStatus = customer.active === true;
      } else if (statusFilter === "ONLINE") {
        matchesStatus = customer.session_status === "ONLINE";
      } else if (statusFilter === "OFFLINE") {
        matchesStatus = customer.session_status === "OFFLINE" && customer.active === true;
      } else if (statusFilter === "SUSPENDED") {
        matchesStatus = customer.active === false;
      }

      const matchesService =
        serviceFilter === "ALL" || customer.service_type === serviceFilter;

      let matchesRouter = true;
      if (selectedMikrotik) {
        matchesRouter = customer.router_name === selectedMikrotik;
      }

      return matchesSearch && matchesStatus && matchesService && matchesRouter;
    });
  }, [tableCustomers, searchQuery, statusFilter, serviceFilter, selectedMikrotik]);

  // 2. Pagination Calculation & Safe Page Clamping
  const totalItems = filteredCustomers.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedCustomers = useMemo(() => {
    const startIdx = (currentPage - 1) * pageSize;
    return filteredCustomers.slice(startIdx, startIdx + pageSize);
  }, [filteredCustomers, currentPage, pageSize]);

  const handleStatusChange = (status: StatusFilter) => {
    setStatusFilter(status);
    setCurrentPage(1);
  };

  const handleServiceChange = (
    service: Parameters<typeof CustomerFilter>[0]["serviceFilter"],
  ) => {
    setServiceFilter(service);
    setCurrentPage(1);
  };

  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    setCurrentPage(1);
  };

  const handleMikrotikChange = (mikrotikId: string) => {
    setSelectedMikrotik(mikrotikId);
    setCurrentPage(1);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-16 w-full animate-pulse rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-100 dark:bg-gray-800/40" />

        <div className="hidden md:block overflow-visible rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900">
          <div className="p-4 space-y-4">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-4 animate-pulse">
                <div className="flex items-center gap-3 w-1/4">
                  <div className="h-9 w-9 rounded-full bg-slate-200 dark:bg-gray-800 shrink-0" />
                  <div className="space-y-1.5 w-full">
                    <div className="h-3.5 w-3/4 rounded bg-slate-200 dark:bg-gray-800" />
                    <div className="h-2.5 w-1/2 rounded bg-slate-100 dark:bg-gray-800/60" />
                  </div>
                </div>
                <div className="h-6 w-16 rounded-full bg-slate-200 dark:bg-gray-800" />
                <div className="h-4 w-24 rounded bg-slate-200 dark:bg-gray-800" />
                <div className="h-4 w-28 rounded bg-slate-200 dark:bg-gray-800" />
                <div className="h-4 w-20 rounded bg-slate-200 dark:bg-gray-800" />
                <div className="h-6 w-16 rounded-full bg-slate-200 dark:bg-gray-800" />
                <div className="h-8 w-8 rounded bg-slate-200 dark:bg-gray-800 shrink-0" />
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-3 md:hidden">
          {[...Array(3)].map((_, i) => (
            <div
              key={i}
              className="animate-pulse rounded-lg border border-slate-200 dark:border-gray-700 bg-white p-4 space-y-3 dark:bg-gray-900"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-slate-200 dark:bg-gray-800" />
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-28 rounded bg-slate-200 dark:bg-gray-800" />
                    <div className="h-2.5 w-20 rounded bg-slate-100 dark:bg-gray-800/60" />
                  </div>
                </div>
                <div className="h-6 w-6 rounded bg-slate-200 dark:bg-gray-800" />
              </div>
              <div className="h-12 rounded-lg bg-slate-100 dark:bg-gray-800/40" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {banner && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs shadow-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300"
              : "border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {banner.type === "success" ? (
              <CheckCircle2 size={15} className="shrink-0" />
            ) : (
              <AlertCircle size={15} className="shrink-0" />
            )}
            <span className="font-medium truncate">{banner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-semibold opacity-75 hover:opacity-100 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      <CustomerFilter
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        statusFilter={statusFilter}
        onStatusChange={handleStatusChange}
        serviceFilter={serviceFilter}
        onServiceChange={handleServiceChange}
        selectedMikrotik={selectedMikrotik}
        onMikrotikChange={handleMikrotikChange}
        mikrotikDevices={mikrotikDevices}
      />

      {!filteredCustomers.length ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 dark:bg-gray-800 text-slate-400 dark:text-slate-500">
            <Users size={20} />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
            No customers found
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Try adjusting your search criteria, status filter, or selected router.
          </p>
        </div>
      ) : (
        <>
          {/* MOBILE CARD VIEW */}
          <div className="grid gap-3 md:hidden">
            {paginatedCustomers.map((customer) => {
              const initial = customer.full_name?.charAt(0).toUpperCase() || "?";
              const phone = getCustomerPhone(customer);
              const loc = formatLocationSummary(customer);

              return (
                <div
                  key={customer.id}
                  className="relative rounded-lg border border-slate-200 dark:border-gray-700 bg-white p-4 shadow-sm transition-all dark:bg-gray-900"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-gray-800 font-semibold text-slate-700 dark:text-slate-200 text-sm">
                        {initial}
                      </div>

                      <div className="min-w-0">
                        <h4 className="font-semibold text-slate-900 dark:text-white text-sm truncate">
                          {customer.full_name}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          @{customer.username}
                        </p>
                        {phone && (
                          <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-mono text-slate-600 dark:text-slate-300">
                            <Phone size={11} className="shrink-0 text-slate-400" />
                            <span>{phone}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0">
                      <CustomerActions
                        customer={customer}
                        onCreatePPPoE={onCreatePPPoE}
                        onView={onViewCustomer}
                        onRenew={(c, responseData) => handleCustomerRenewed(c, responseData)}
                        onSuspend={handleCustomerSuspended}
                        onDelete={handleCustomerDeleted}
                        onActionError={handleActionError}
                      />
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {customer.username && (
                      <CopyButton value={customer.username} label="Account" />
                    )}
                    {phone && <CopyButton value={phone} label="Phone" />}
                    {customer.router_ip && (
                      <CopyButton value={customer.router_ip} label="IP" />
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <StatusBadge customer={customer} />
                    <ServiceBadge service={customer.service_type} />
                  </div>

                  <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-gray-800 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2 text-slate-600 dark:text-slate-300">
                      <span className="text-[9px] font-medium uppercase tracking-[0.07em] text-slate-400 dark:text-slate-500 pt-0.5">
                        Location
                      </span>
                      <div className="text-right">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {loc.primary}
                        </div>
                        {loc.secondary && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {loc.secondary}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span className="text-[9px] font-medium uppercase tracking-[0.07em] text-slate-400 dark:text-slate-500">
                        Plan
                      </span>
                      <div className="text-right">
                        <span className="font-medium text-slate-900 dark:text-white">
                          {customer.plan_name ?? "-"}
                        </span>
                        {customer.expires_at && (
                          <span className="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            - {formatDate(customer.expires_at)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span className="text-[9px] font-medium uppercase tracking-[0.07em] text-slate-400 dark:text-slate-500">
                        Router
                      </span>
                      <div className="text-right truncate max-w-[65%]">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {customer.router_name ?? "-"}
                        </span>
                        {customer.router_ip && (
                          <span className="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            ({customer.router_ip})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* DESKTOP TABLE VIEW */}
          <div className="hidden md:block overflow-visible rounded-lg border border-slate-200 dark:border-gray-700 bg-white shadow-sm dark:bg-gray-900">
            <div className="overflow-visible rounded-lg bg-white dark:bg-gray-900">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-gray-700 bg-slate-50/70 dark:bg-gray-800/40 text-slate-500 dark:text-slate-400">
                    <th className="px-5 py-3.5 text-[9px] font-medium uppercase tracking-[0.07em]">
                      Customer
                    </th>
                    <th className="px-5 py-3.5 text-[9px] font-medium uppercase tracking-[0.07em]">
                      Location
                    </th>
                    <th className="px-5 py-3.5 text-[9px] font-medium uppercase tracking-[0.07em]">
                      Service
                    </th>
                    <th className="px-5 py-3.5 text-[9px] font-medium uppercase tracking-[0.07em]">
                      Plan
                    </th>
                    <th className="px-5 py-3.5 text-[9px] font-medium uppercase tracking-[0.07em]">
                      Router
                    </th>
                    <th className="px-5 py-3.5 text-[9px] font-medium uppercase tracking-[0.07em]">
                      Status
                    </th>
                    <th className="px-5 py-3.5 text-right text-[9px] font-medium uppercase tracking-[0.07em]">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-gray-800">
                  {paginatedCustomers.map((customer) => {
                    const phone = getCustomerPhone(customer);
                    const loc = formatLocationSummary(customer);

                    return (
                      <tr
                        key={customer.id}
                        className="group transition-colors hover:bg-slate-50/80 dark:hover:bg-gray-800/40 align-top"
                      >
                        <td className="px-5 py-3.5">
                          <div className="space-y-1">
                            <div className="font-semibold text-sm text-slate-900 dark:text-white">
                              {customer.full_name}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                              @{customer.username}
                            </div>
                            {phone && (
                              <div className="inline-flex items-center gap-1 text-xs font-mono text-slate-600 dark:text-slate-300">
                                <Phone size={11} className="shrink-0 text-slate-400" />
                                <span>{phone}</span>
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              {customer.username && (
                                <CopyButton value={customer.username} label="Account" />
                              )}
                              {phone && <CopyButton value={phone} label="Phone" />}
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-3.5 text-xs">
                          <div className="space-y-0.5 max-w-[220px]">
                            <div className="inline-flex items-center gap-1 font-medium text-slate-900 dark:text-white">
                              <MapPin size={12} className="shrink-0 text-slate-400" />
                              <span className="truncate">{loc.primary}</span>
                            </div>
                            {loc.secondary && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                {loc.secondary}
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="px-5 py-3.5">
                          <ServiceBadge service={customer.service_type} />
                        </td>

                        <td className="px-5 py-3.5 text-xs">
                          <div className="font-medium text-slate-900 dark:text-white">
                            {customer.plan_name ?? "-"}
                          </div>
                          {customer.expires_at && (
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {formatDate(customer.expires_at)}
                            </div>
                          )}
                        </td>

                        <td className="px-5 py-3.5 text-xs">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {customer.router_name ?? "-"}
                          </div>
                          {customer.router_ip && (
                            <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              <span>{customer.router_ip}</span>
                              <CopyButton value={customer.router_ip} label="IP" />
                            </div>
                          )}
                        </td>

                        <td className="px-5 py-3.5">
                          <StatusBadge customer={customer} />
                        </td>

                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <CustomerActions
                              customer={customer}
                              onCreatePPPoE={onCreatePPPoE}
                              onView={onViewCustomer}
                              onRenew={(c, responseData) =>
                                handleCustomerRenewed(c, responseData)
                              }
                              onSuspend={handleCustomerSuspended}
                              onDelete={handleCustomerDeleted}
                              onActionError={handleActionError}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* PAGINATION CONTROLS FOOTER */}
          <div className="flex flex-col items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-gray-700 bg-white p-3.5 text-xs text-slate-500 dark:text-slate-400 dark:bg-gray-900 sm:flex-row">
            <div className="flex items-center gap-2">
              <span>Rows per page:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="rounded-md border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-2 py-1 text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
              >
                {[5, 10, 20, 50].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
              <span className="ml-2 font-mono">
                Showing {Math.min((currentPage - 1) * pageSize + 1, totalItems)} to{" "}
                {Math.min(currentPage * pageSize, totalItems)} of {totalItems} entries
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                disabled={currentPage === 1}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-gray-700 text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-50 dark:hover:bg-gray-800 disabled:opacity-40 disabled:hover:bg-transparent"
              >
                <ChevronLeft size={16} />
              </button>

              <span className="px-2 font-medium text-slate-700 dark:text-slate-300">
                Page {currentPage} of {totalPages}
              </span>

              <button
                type="button"
                onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
                disabled={currentPage === totalPages}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-gray-700 text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-50 dark:hover:bg-gray-800 disabled:opacity-40 disabled:hover:bg-transparent"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}