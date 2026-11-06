"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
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
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadCategories = useCallback(async () => {
    try {
      const query = new URLSearchParams({ page: String(page), limit: "20", search, sort: "name", order: "ASC" });
      const result = await apiRequest<ApiPage<BusinessCategory>>(`/api/admin/business-categories?${query}`);
      setCategories(result.data);
      setTotalPages(result.pagination.totalPages);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load categories.");
    } finally { setLoading(false); }
  }, [page, search]);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: String(page), limit: "20", search, sort: "name", order: "ASC" });
    apiRequest<ApiPage<BusinessCategory>>(`/api/admin/business-categories?${query}`)
      .then((result) => {
        if (active) {
          setCategories(result.data);
          setTotalPages(result.pagination.totalPages);
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load categories.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, search]);

  async function saveCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiRequest(editingId ? `/api/admin/business-categories/${editingId}` : "/api/admin/business-categories", {
        method: editingId ? "PATCH" : "POST",
        body: JSON.stringify({ name }),
      });
      setName("");
      setEditingId(null);
      setLoading(true);
      setNotice(editingId ? "Category updated." : "Category added.");
      await loadCategories();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save category.");
    } finally { setSaving(false); }
  }

  async function deleteCategory(category: BusinessCategory) {
    if (!window.confirm(`Delete ${category.name}?`)) return;
    try {
      await apiRequest(`/api/admin/business-categories/${category.id}`, { method: "DELETE" });
      setNotice("Category deleted.");
      await loadCategories();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete category.");
    }
  }

  return <div className="mx-auto max-w-5xl space-y-6">
    <header><h1 className="text-2xl font-bold tracking-tight">Business Categories</h1><p className="mt-1 text-sm text-muted-foreground">Manage categories used by optional business profiles.</p></header>
    <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">The current schema has no category enabled/disabled column. All listed categories are available; enable toggles cannot be persisted.</p>
    {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
    {notice && <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}
    <Card><CardContent className="p-4"><form onSubmit={saveCategory} className="flex flex-wrap gap-2"><Input required maxLength={150} aria-label="Category name" placeholder="Business category name" className="max-w-md flex-1" value={name} onChange={(event) => setName(event.target.value)} /><Button disabled={saving}><Plus className="mr-2 h-4 w-4" />{editingId ? "Save category" : "Add category"}</Button>{editingId && <Button type="button" variant="outline" onClick={() => { setEditingId(null); setName(""); }}>Cancel</Button>}</form></CardContent></Card>
    <div className="relative max-w-sm"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" aria-label="Search categories" placeholder="Search categories" value={search} onChange={(event) => { setLoading(true); setPage(1); setSearch(event.target.value); }} /></div>
    {loading ? <p role="status">Loading categories...</p> : categories.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">No categories found.</p> : <Card><div className="divide-y">{categories.map((category) => <div key={category.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-medium">{category.name}</p><p className="text-sm text-muted-foreground">{category.business_profiles_count} business profile(s)</p></div><div className="flex items-center gap-2"><Button size="sm" variant="outline" onClick={() => { setEditingId(category.id); setName(category.name); }}>Edit</Button><Button size="icon" variant="ghost" aria-label={`Delete ${category.name}`} disabled={category.business_profiles_count > 0} onClick={() => void deleteCategory(category)}><Trash2 className="h-4 w-4" /></Button></div></div>)}</div></Card>}
    {!loading && totalPages > 1 && <div className="flex justify-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1); }}>Previous</Button><span className="self-center text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>Next</Button></div>}
  </div>;
}
