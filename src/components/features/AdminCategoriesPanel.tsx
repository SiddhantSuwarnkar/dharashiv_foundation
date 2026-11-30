"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, Edit, Plus, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { apiRequest } from "@/lib/api";
import type { ApiPage } from "@/types/api";

interface BusinessCategory {
  id: string;
  name: string;
  business_profiles_count: number;
}

export function AdminCategoriesPanel() {
  const [categories, setCategories] = useState<BusinessCategory[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<BusinessCategory | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [saving, setSaving] = useState(false);

  const loadCategories = useCallback(async () => {
    try {
      setLoading(true);
      const query = new URLSearchParams({ page: "1", limit: "100", sort: "name", order: "ASC" });
      const result = await apiRequest<ApiPage<BusinessCategory>>(`/api/admin/business-categories?${query}`);
      setCategories(result.data || []);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load categories.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  // Filtered categories
  const filteredCategories = useMemo(() => {
    if (!search.trim()) return categories;
    const q = search.toLowerCase().trim();
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, search]);

  const handleOpenCreate = () => {
    setEditingCategory(null);
    setCategoryName("");
    setModalOpen(true);
  };

  const handleOpenEdit = (category: BusinessCategory) => {
    setEditingCategory(category);
    setCategoryName(category.name);
    setModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryName.trim()) return;
    setSaving(true);
    setError(null);
    try {
      if (editingCategory) {
        await apiRequest(`/api/admin/business-categories/${editingCategory.id}`, {
          method: "PATCH",
          body: JSON.stringify({ name: categoryName.trim() }),
        });
        setNotice(`Category "${categoryName.trim()}" updated successfully.`);
      } else {
        await apiRequest("/api/admin/business-categories", {
          method: "POST",
          body: JSON.stringify({ name: categoryName.trim() }),
        });
        setNotice(`Category "${categoryName.trim()}" added successfully.`);
      }
      setModalOpen(false);
      setCategoryName("");
      setEditingCategory(null);
      await loadCategories();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save category.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCategory = async (category: BusinessCategory) => {
    if (!window.confirm(`Are you sure you want to delete "${category.name}"?`)) return;
    try {
      await apiRequest(`/api/admin/business-categories/${category.id}`, {
        method: "DELETE",
      });
      setNotice(`Category "${category.name}" deleted.`);
      await loadCategories();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete category.");
    }
  };

  return (
    <div className="animate-in fade-in duration-500 max-w-[1400px] mx-auto bg-background min-h-screen">
      {/* Header */}
      <div className="mb-6">
        <h2 className="text-2xl font-bold tracking-tight text-foreground">Categories</h2>
        <p className="text-muted-foreground text-sm mt-1">
          Manage business categories and track usage across members.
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

      {/* Main Container Card */}
      <div className="bg-card rounded-xl shadow-sm border overflow-hidden">
        {/* Top Controls Bar */}
        <div className="p-4 border-b flex flex-col sm:flex-row gap-4 justify-between items-center">
          <div className="relative w-full sm:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search categories..."
              className="pl-9 bg-background h-10 w-full rounded-full"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <Button
            onClick={handleOpenCreate}
            className="rounded-full shrink-0 h-9 px-4 text-sm bg-primary text-primary-foreground hover:bg-primary/90 w-full sm:w-auto"
          >
            <Plus className="mr-2 h-4 w-4" /> Add Category
          </Button>
        </div>

        {/* Categories Table without member names dropdown */}
        <div className="overflow-x-auto no-scrollbar">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-muted-foreground bg-background border-b border-muted">
              <tr>
                <th className="px-6 py-4 font-semibold w-10"></th>
                <th className="px-6 py-4 font-semibold">Category Name</th>
                <th className="px-6 py-4 font-semibold text-center">Members Count</th>
                <th className="px-6 py-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                    Loading categories...
                  </td>
                </tr>
              ) : filteredCategories.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                    No categories found.
                  </td>
                </tr>
              ) : (
                filteredCategories.map((category) => (
                  <tr
                    key={category.id}
                    className="border-b border-muted last:border-0 hover:bg-muted/10 transition-colors bg-card"
                  >
                    {/* Chevron indicator */}
                    <td className="px-6 py-4 w-10">
                      <ChevronRight className="w-4 h-4 text-muted-foreground/60" />
                    </td>

                    {/* Category Name */}
                    <td className="px-6 py-4">
                      <div className="font-semibold text-foreground text-sm">
                        {category.name}
                      </div>
                    </td>

                    {/* Members Count Badge */}
                    <td className="px-6 py-4 text-center">
                      <span className="inline-flex items-center justify-center bg-muted text-muted-foreground font-semibold px-2.5 py-0.5 rounded-full text-xs">
                        {category.business_profiles_count}
                      </span>
                    </td>

                    {/* Action Buttons: Edit & Delete */}
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-primary"
                          onClick={() => handleOpenEdit(category)}
                          aria-label={`Edit ${category.name}`}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/30"
                          onClick={() => void handleDeleteCategory(category)}
                          aria-label={`Delete ${category.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Category Dialog Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-md bg-card rounded-2xl border shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between p-5 border-b bg-muted/20">
              <h3 className="text-lg font-bold tracking-tight text-foreground">
                {editingCategory ? "Edit Category" : "Add New Category"}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted transition-colors"
                aria-label="Close dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Category Name</label>
                <Input
                  required
                  maxLength={150}
                  placeholder="e.g. Technology & IT"
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  autoFocus
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </Button>
                <Button disabled={saving || !categoryName.trim()}>
                  {saving ? "Saving..." : editingCategory ? "Save Changes" : "Add Category"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
