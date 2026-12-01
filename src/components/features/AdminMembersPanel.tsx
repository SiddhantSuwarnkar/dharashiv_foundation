"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Edit, Filter, Plus, Search, Users, X, Check } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { apiRequest } from "@/lib/api";
import { useAppContext } from "@/context/AppContext";
import type { ApiPage } from "@/types/api";

export type MemberType = "member" | "professional" | "business" | "student" | "admin";

export interface AdminMemberItem {
  id: string;
  role: "SYSTEM_ADMIN" | "GENERAL_MEMBER";
  status: "ACTIVE" | "SUSPENDED" | "PENDING" | "REJECTED";
  created_at: string;
  full_name: string;
  email: string;
  registration_category: string;
  business_category?: string;
  village?: string;
  taluka?: string;
  district?: string;
  current_city?: string;
  whatsapp_mobile?: string;
  company_name?: string;
  designation?: string;
  member_type: MemberType;
}

function resolveMemberType(role: string, category: string): MemberType {
  if (role === "SYSTEM_ADMIN" || role === "admin") return "admin";
  const cat = (category || "").toLowerCase();
  if (cat === "business") return "business";
  if (cat === "student") return "student";
  if (cat === "professional" || cat === "government") return "professional";
  return "member";
}

export function AdminMembersPanel() {
  const { currentUser } = useAppContext();
  const [members, setMembers] = useState<AdminMemberItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters State
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [selectedLocation, setSelectedLocation] = useState("All");
  const [selectedTaluka, setSelectedTaluka] = useState("All");
  const [selectedMemberType, setSelectedMemberType] = useState<string>("All");
  const [sortBy, setSortBy] = useState<"recommended" | "az" | "za">("recommended");

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<AdminMemberItem | null>(null);

  const loadMembers = useCallback(async () => {
    try {
      setLoading(true);
      const query = new URLSearchParams({ page: "1", limit: "100" });
      const result = await apiRequest<ApiPage<any>>(`/api/admin/members?${query}`);
      const mapped: AdminMemberItem[] = (result.data || []).map((m: any) => ({
        id: m.id,
        role: m.role,
        status: m.status === "PENDING" ? "ACTIVE" : m.status, // Auto-activate any legacy pending accounts
        created_at: m.created_at,
        full_name: m.full_name || "Unknown Member",
        email: m.email || "",
        registration_category: m.registration_category || "other",
        business_category: m.business_category || "",
        village: m.village || "",
        taluka: m.taluka || "",
        district: m.district || "Dharashiv",
        current_city: m.current_city || "",
        whatsapp_mobile: m.whatsapp_mobile || "",
        company_name: m.company_name || m.business_name || "",
        designation: m.designation || "",
        member_type: resolveMemberType(m.role, m.registration_category),
      }));
      setMembers(mapped);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load members.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const ALL_CATEGORIES = [
    "Retail & Trading",
    "Manufacturing",
    "Agriculture & Allied",
    "Food & Beverage",
    "Construction & Infrastructure",
    "Technology & IT",
    "Healthcare",
    "Education",
    "Finance & Accounting",
    "Professional Services",
    "Transport & Logistics",
    "Hospitality & Tourism",
    "Real Estate",
    "Media & Creative",
    "Textile & Garments",
    "Beauty & Wellness",
    "Automobile",
    "Energy",
    "Social / NGO",
    "Student",
    "Professional",
    "Business",
    "Other",
  ];

  const ALL_CITIES = [
    "Dharashiv",
    "Tuljapur",
    "Omerga",
    "Paranda",
    "Kalamb",
    "Bhum",
    "Washi",
    "Lohara",
    "Pune",
    "Mumbai",
    "Chhatrapati Sambhajinagar",
    "Solapur",
    "Nashik",
    "Nagpur",
    "Thane",
    "Kolhapur",
    "Latur",
    "Nanded",
    "Satara",
    "Sangli",
  ];

  // Derived Filter Options
  const categoriesList = useMemo(() => {
    const set = new Set<string>(ALL_CATEGORIES);
    members.forEach((m) => {
      if (m.business_category) set.add(m.business_category);
      if (m.registration_category) {
        const cat = m.registration_category;
        set.add(cat.charAt(0).toUpperCase() + cat.slice(1));
      }
    });
    return Array.from(set);
  }, [members]);

  const locationsList = useMemo(() => {
    const set = new Set<string>(ALL_CITIES);
    members.forEach((m) => {
      if (m.current_city) set.add(m.current_city);
      if (m.district) set.add(m.district);
    });
    return Array.from(set);
  }, [members]);

  const talukas = ["Dharashiv", "Tuljapur", "Omerga", "Lohara", "Kalamb", "Bhum", "Paranda", "Washi"];

  // Filtered & Sorted Members
  const filteredMembers = useMemo(() => {
    let result = [...members];

    if (search.trim()) {
      const q = search.toLowerCase().trim();
      result = result.filter(
        (m) =>
          m.full_name?.toLowerCase().includes(q) ||
          m.email?.toLowerCase().includes(q) ||
          m.whatsapp_mobile?.includes(q) ||
          m.company_name?.toLowerCase().includes(q) ||
          m.current_city?.toLowerCase().includes(q) ||
          m.taluka?.toLowerCase().includes(q)
      );
    }

    if (selectedCategory !== "All") {
      const catLower = selectedCategory.toLowerCase();
      result = result.filter(
        (m) =>
          m.registration_category?.toLowerCase() === catLower ||
          m.business_category?.toLowerCase() === catLower
      );
    }

    if (selectedLocation !== "All") {
      const locLower = selectedLocation.toLowerCase();
      result = result.filter(
        (m) =>
          m.current_city?.toLowerCase() === locLower ||
          m.district?.toLowerCase() === locLower ||
          m.taluka?.toLowerCase() === locLower
      );
    }

    if (selectedTaluka !== "All") {
      result = result.filter(
        (m) => m.taluka?.toLowerCase() === selectedTaluka.toLowerCase()
      );
    }

    if (selectedMemberType !== "All") {
      result = result.filter((m) => m.member_type === selectedMemberType);
    }

    switch (sortBy) {
      case "az":
        result.sort((a, b) => a.full_name.localeCompare(b.full_name));
        break;
      case "za":
        result.sort((a, b) => b.full_name.localeCompare(a.full_name));
        break;
      case "recommended":
      default:
        // Newest created first
        result.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        break;
    }

    return result;
  }, [members, search, selectedCategory, selectedLocation, selectedTaluka, selectedMemberType, sortBy]);

  const hasActiveFilters = Boolean(
    search ||
    selectedCategory !== "All" ||
    selectedLocation !== "All" ||
    selectedTaluka !== "All" ||
    selectedMemberType !== "All" ||
    sortBy !== "recommended"
  );

  const clearFilters = () => {
    setSearch("");
    setSelectedCategory("All");
    setSelectedLocation("All");
    setSelectedTaluka("All");
    setSelectedMemberType("All");
    setSortBy("recommended");
  };

  // Role Toggle (Make Admin / Remove Admin)
  const handleRoleToggle = async (member: AdminMemberItem) => {
    const isAdmin = member.role === "SYSTEM_ADMIN";
    const actionLabel = isAdmin ? "remove System Admin access from" : "make";
    const suffix = isAdmin ? "" : " a System Admin";
    if (!window.confirm(`Are you sure you want to ${actionLabel} ${member.full_name}${suffix}?`)) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/admin/members/${member.id}/${isAdmin ? "demote" : "promote"}`, {
        method: "POST",
      });
      setNotice(
        isAdmin
          ? `Removed System Admin role from ${member.full_name}.`
          : `${member.full_name} is now a System Admin.`
      );
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update member role.");
    }
  };

  // Status Change (Activate / Deactivate)
  const handleStatusChange = async (member: AdminMemberItem, newStatus: string) => {
    const nextStatus = newStatus === "Active" ? "ACTIVE" : "SUSPENDED";
    try {
      await apiRequest(`/api/admin/members/${member.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? { ...m, status: nextStatus } : m))
      );
      setNotice(`Updated status for ${member.full_name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update status.");
    }
  };

  // CSV Export
  const handleExport = () => {
    const headers = ["Name", "Email", "Phone", "Role", "Member Type", "Location", "Taluka", "Status", "Joined At"];
    const rows = filteredMembers.map((m) => [
      `"${m.full_name}"`,
      `"${m.email}"`,
      `"${m.whatsapp_mobile}"`,
      `"${m.role}"`,
      `"${m.member_type}"`,
      `"${m.current_city || m.district}"`,
      `"${m.taluka}"`,
      `"${m.status}"`,
      `"${new Date(m.created_at).toLocaleDateString()}"`,
    ]);
    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `dharashiv_members_${new Date().toISOString().split("T")[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="animate-in fade-in duration-500 max-w-[1400px] mx-auto bg-background min-h-screen">
      {/* Header */}
      <div className="mb-6">
        <h2 className="text-2xl font-bold tracking-tight text-foreground">Registered Members</h2>
        <p className="text-muted-foreground text-sm mt-1">
          Manage and track your platform&apos;s entrepreneurs and members.
        </p>
      </div>

      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          {notice}
        </div>
      )}

      {/* Main Card */}
      <div className="bg-card rounded-xl shadow-sm border">
        {/* Top Controls Bar */}
        <div className="p-4 border-b flex flex-col sm:flex-row gap-4 justify-between items-center">
          {/* Search Input */}
          <div className="relative w-full sm:flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search clients, companies, or emails..."
              className="pl-9 bg-background h-10 w-full rounded-full"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3 w-full sm:w-auto overflow-x-auto pb-2 sm:pb-0 no-scrollbar">
            <Button
              variant="outline"
              onClick={() => setFiltersOpen(!filtersOpen)}
              className={`rounded-full shrink-0 h-9 px-4 text-sm bg-background ${
                hasActiveFilters ? "border-primary text-primary" : ""
              }`}
            >
              <Filter className="mr-2 h-4 w-4" /> Filters
              {hasActiveFilters && <span className="ml-2 flex h-2 w-2 rounded-full bg-primary" />}
            </Button>

            <Button
              variant="outline"
              onClick={handleExport}
              className="rounded-full shrink-0 h-9 px-4 text-sm bg-background"
            >
              <Download className="mr-2 h-4 w-4" /> Export
            </Button>

            <Button
              onClick={() => {
                setEditingMember(null);
                setModalOpen(true);
              }}
              className="rounded-full shrink-0 h-9 px-4 text-sm bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Plus className="mr-2 h-4 w-4" /> Add Member
            </Button>
          </div>
        </div>

        {/* Collapsible Filters Card */}
        {filtersOpen && (
          <div className="p-4 bg-muted/20 border-b">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
              {/* Category */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground">Category</label>
                <select
                  className="flex h-10 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                >
                  <option value="All">All Categories</option>
                  {categoriesList.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              {/* Location */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground">Location</label>
                <select
                  className="flex h-10 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                  value={selectedLocation}
                  onChange={(e) => {
                    setSelectedLocation(e.target.value);
                    setSelectedTaluka("All");
                  }}
                >
                  <option value="All">All Locations</option>
                  {locationsList.map((loc) => (
                    <option key={loc} value={loc}>{loc}</option>
                  ))}
                </select>
              </div>

              {/* Taluka */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground">Taluka</label>
                <select
                  className="flex h-10 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                  value={selectedTaluka}
                  onChange={(e) => setSelectedTaluka(e.target.value)}
                >
                  <option value="All">All Talukas</option>
                  {talukas.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              {/* Member Type: member, professional, business, student, admin */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground">Member Type</label>
                <select
                  className="flex h-10 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary font-medium"
                  value={selectedMemberType}
                  onChange={(e) => setSelectedMemberType(e.target.value)}
                >
                  <option value="All">All Types</option>
                  <option value="member">member</option>
                  <option value="professional">professional</option>
                  <option value="business">business</option>
                  <option value="student">student</option>
                  <option value="admin">admin</option>
                </select>
              </div>

              {/* Sort By */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground">Sort By</label>
                <select
                  className="flex h-10 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                >
                  <option value="recommended">Recommended</option>
                  <option value="az">A to Z</option>
                  <option value="za">Z to A</option>
                </select>
              </div>
            </div>

            {hasActiveFilters && (
              <div className="mt-3 flex justify-end">
                <Button variant="ghost" size="sm" onClick={clearFilters} className="text-xs text-muted-foreground">
                  <X className="mr-1 h-3 w-3" /> Clear Filters
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Members Table */}
        <div className="overflow-x-auto no-scrollbar">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-muted-foreground bg-background border-b border-muted">
              <tr>
                <th className="px-6 py-4 font-semibold">Client</th>
                <th className="px-6 py-4 font-semibold">Contact</th>
                <th className="px-6 py-4 font-semibold">Join Date</th>
                <th className="px-6 py-4 font-semibold text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                    Loading registered members...
                  </td>
                </tr>
              ) : filteredMembers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                    No members found matching the criteria.
                  </td>
                </tr>
              ) : (
                filteredMembers.map((member) => {
                  const initials = member.full_name
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((n) => n[0].toUpperCase())
                    .join("");

                  const locationStr = [member.current_city, member.taluka, member.district]
                    .filter(Boolean)
                    .join(", ") || "Dharashiv";

                  return (
                    <tr
                      key={member.id}
                      className="border-b border-muted last:border-0 hover:bg-muted/10 transition-colors bg-card"
                    >
                      {/* Client */}
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded-full bg-orange-100 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                            {initials || "M"}
                          </div>
                          <div>
                            <div className="font-semibold text-foreground text-sm flex items-center gap-2">
                              <span>{member.full_name}</span>
                              <Badge
                                variant={
                                  member.member_type === "admin"
                                    ? "default"
                                    : member.member_type === "business"
                                    ? "secondary"
                                    : "outline"
                                }
                                className={`text-[10px] px-2 py-0 uppercase tracking-wider ${
                                  member.member_type === "admin"
                                    ? "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-200"
                                    : member.member_type === "business"
                                    ? "bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950 dark:text-orange-200"
                                    : member.member_type === "student"
                                    ? "bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950 dark:text-blue-200"
                                    : member.member_type === "professional"
                                    ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-200"
                                    : "bg-muted text-muted-foreground"
                                }`}
                              >
                                {member.member_type}
                              </Badge>
                            </div>
                            <div className="text-muted-foreground text-xs mt-0.5">
                              {locationStr}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Contact */}
                      <td className="px-6 py-4">
                        <div className="font-semibold text-foreground text-sm">
                          {member.whatsapp_mobile || "Not specified"}
                        </div>
                        <div className="text-muted-foreground text-xs">
                          {member.email}
                        </div>
                      </td>

                      {/* Join Date */}
                      <td className="px-6 py-4">
                        <div className="font-medium text-foreground text-sm">
                          {new Date(member.created_at).toLocaleDateString()}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => {
                              setEditingMember(member);
                              setModalOpen(true);
                            }}
                          >
                            <Edit className="h-4 w-4 text-muted-foreground hover:text-primary" />
                          </Button>

                          {member.status === "ACTIVE" && member.id !== currentUser?.id && (
                            <Button
                              variant="outline"
                              size="sm"
                              className={`h-8 text-xs font-medium ${
                                member.role === "SYSTEM_ADMIN"
                                  ? "border-red-300 text-red-600 hover:bg-red-50"
                                  : "border-primary/40 text-primary hover:bg-orange-50"
                              }`}
                              onClick={() => void handleRoleToggle(member)}
                            >
                              {member.role === "SYSTEM_ADMIN" ? "Remove Admin" : "Make Admin"}
                            </Button>
                          )}

                          <select
                            className="h-8 rounded border border-input bg-background px-2 text-xs outline-none cursor-pointer"
                            value={member.status === "ACTIVE" ? "Active" : "Inactive"}
                            onChange={(e) => void handleStatusChange(member, e.target.value)}
                          >
                            <option value="Active">Activate</option>
                            <option value="Inactive">Deactivate</option>
                          </select>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Member Form Modal */}
      {modalOpen && (
        <MemberFormModal
          isOpen={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setEditingMember(null);
          }}
          initialData={editingMember}
          onSuccess={() => {
            setModalOpen(false);
            setEditingMember(null);
            void loadMembers();
          }}
        />
      )}
    </div>
  );
}

function MemberFormModal({
  isOpen,
  onClose,
  initialData,
  onSuccess,
}: {
  isOpen: boolean;
  onClose: () => void;
  initialData: AdminMemberItem | null;
  onSuccess: () => void;
}) {
  const [formData, setFormData] = useState({
    name: initialData?.full_name || "",
    email: initialData?.email || "",
    phone: initialData?.whatsapp_mobile || "",
    companyName: initialData?.company_name || "",
    designation: initialData?.designation || "",
    category: initialData?.registration_category || "business",
    taluka: initialData?.taluka || "Dharashiv",
    currentCity: initialData?.current_city || "",
    memberType: (initialData?.member_type || "member") as MemberType,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (initialData) {
        if (formData.memberType === "admin" && initialData.role !== "SYSTEM_ADMIN") {
          await apiRequest(`/api/admin/members/${initialData.id}/promote`, { method: "POST" });
        } else if (formData.memberType !== "admin" && initialData.role === "SYSTEM_ADMIN") {
          await apiRequest(`/api/admin/members/${initialData.id}/demote`, { method: "POST" });
        }
      }
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save member.");
    } finally {
      setSaving(false);
    }
  };

  const talukas = ["Dharashiv", "Tuljapur", "Omerga", "Lohara", "Kalamb", "Bhum", "Paranda", "Washi"];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-card w-full max-w-2xl rounded-2xl shadow-2xl border flex flex-col max-h-[90vh] overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-6 border-b bg-muted/20">
          <h2 className="text-xl font-bold tracking-tight">
            {initialData ? "Edit Member" : "Add New Member"}
          </h2>
          <button
            onClick={onClose}
            className="p-2 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div className="p-3 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Full Name</label>
              <Input
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g. Nilesh Landage"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Email Address</label>
              <Input
                required
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="name@example.com"
                disabled={Boolean(initialData)}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Phone Number</label>
              <Input
                required
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="10-digit mobile number"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Member Type</label>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary font-medium"
                value={formData.memberType}
                onChange={(e) => setFormData({ ...formData, memberType: e.target.value as MemberType })}
              >
                <option value="member">member</option>
                <option value="professional">professional</option>
                <option value="business">business</option>
                <option value="student">student</option>
                <option value="admin">admin</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Company / Organization</label>
              <Input
                value={formData.companyName}
                onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                placeholder="e.g. Enterprise Ltd"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Designation</label>
              <Input
                value={formData.designation}
                onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
                placeholder="e.g. Founder / Manager"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Taluka</label>
              <select
                value={formData.taluka}
                onChange={(e) => setFormData({ ...formData, taluka: e.target.value })}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
              >
                {talukas.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Current City</label>
              <Input
                value={formData.currentCity}
                onChange={(e) => setFormData({ ...formData, currentCity: e.target.value })}
                placeholder="Where currently living"
              />
            </div>
          </div>

          <div className="p-4 border-t flex justify-end gap-3 pt-6 mt-6">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : initialData ? "Save Changes" : "Add Member"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
