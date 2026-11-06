"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Briefcase, Search } from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { apiFetch, apiRequest } from "@/lib/api";
import type { ApiData, ApiJob, ApiJobApplication, ApiPage } from "@/types/api";

const pageLimit = 10;

export function JobsPanel({ admin = false, initialSearch = "" }: { admin?: boolean; initialSearch?: string }) {
  const { currentUser } = useAppContext();
  const [jobs, setJobs] = useState<ApiJob[]>([]);
  const [applications, setApplications] = useState<ApiJobApplication[]>([]);
  const [applicationsPage, setApplicationsPage] = useState(1);
  const [applicationsTotalPages, setApplicationsTotalPages] = useState(1);
  const [applicationsLoading, setApplicationsLoading] = useState(false);
  const [showApplications, setShowApplications] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState(initialSearch);
  const [jobStatus, setJobStatus] = useState("");
  const [jobSort, setJobSort] = useState("created_at");
  const [jobOrder, setJobOrder] = useState("DESC");
  const [applicationSearch, setApplicationSearch] = useState("");
  const [applicationStatus, setApplicationStatus] = useState("");
  const [applicationSort, setApplicationSort] = useState("created_at");
  const [applicationOrder, setApplicationOrder] = useState("DESC");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [editingJob, setEditingJob] = useState<ApiJob | null>(null);
  const [applicationJob, setApplicationJob] = useState<ApiJob | null>(null);
  const [resume, setResume] = useState<File | null>(null);
  const [jobForm, setJobForm] = useState({ title: "", organizationName: "", location: "", description: "" });
  const applicationsRequest = useRef(0);
  const isAdmin = admin && currentUser?.applicationRole === "SYSTEM_ADMIN";

  const loadJobs = useCallback(async () => {
    try {
      const query = new URLSearchParams({
        page: String(page), limit: String(pageLimit), search,
        sort: jobSort, order: jobOrder,
      });
      if (isAdmin && jobStatus) query.set("status", jobStatus);
      const result = await apiRequest<ApiPage<ApiJob>>(`/api/jobs?${query}`);
      setJobs(result.data);
      setTotalPages(result.pagination.totalPages);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load jobs.");
    } finally {
      setLoading(false);
    }
  }, [isAdmin, jobOrder, jobSort, jobStatus, page, search]);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: String(page), limit: String(pageLimit), search, sort: jobSort, order: jobOrder });
    if (isAdmin && jobStatus) query.set("status", jobStatus);
    apiRequest<ApiPage<ApiJob>>(`/api/jobs?${query}`)
      .then((result) => {
        if (active) {
          setJobs(result.data);
          setTotalPages(result.pagination.totalPages);
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load jobs.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isAdmin, jobOrder, jobSort, jobStatus, page, search]);

  async function loadApplications(
    jobId?: string,
    requestedPage = 1,
    filters: { search: string; status: string; sort: string; order: string } = {
      search: applicationSearch, status: applicationStatus, sort: applicationSort, order: applicationOrder,
    }
  ) {
    const requestId = ++applicationsRequest.current;
    setApplicationsLoading(true);
    try {
      const query = new URLSearchParams({
        page: String(requestedPage), limit: String(pageLimit), search: filters.search,
        sort: filters.sort, order: filters.order,
      });
      if (filters.status) query.set("status", filters.status);
      const route = jobId ? `/api/jobs/${jobId}/applications` : "/api/jobs/applications/mine";
      const result = await apiRequest<ApiPage<ApiJobApplication>>(`${route}?${query}`);
      if (requestId !== applicationsRequest.current) return;
      setApplications(result.data);
      setApplicationsPage(result.pagination.page);
      setApplicationsTotalPages(result.pagination.totalPages);
      setShowApplications(true);
      setSelectedJobId(jobId ?? null);
      setError(null);
    } catch (loadError) {
      if (requestId === applicationsRequest.current) {
        setError(loadError instanceof Error ? loadError.message : "Unable to load applications.");
      }
    } finally {
      if (requestId === applicationsRequest.current) setApplicationsLoading(false);
    }
  }

  function changeApplicationFilters(
    jobId: string | undefined,
    updates: Partial<{ search: string; status: string; sort: string; order: string }>
  ) {
    const filters = {
      search: updates.search ?? applicationSearch,
      status: updates.status ?? applicationStatus,
      sort: updates.sort ?? applicationSort,
      order: updates.order ?? applicationOrder,
    };
    if (updates.search !== undefined) setApplicationSearch(updates.search);
    if (updates.status !== undefined) setApplicationStatus(updates.status);
    if (updates.sort !== undefined) setApplicationSort(updates.sort);
    if (updates.order !== undefined) setApplicationOrder(updates.order);
    void loadApplications(jobId, 1, filters);
  }

  function startEdit(job?: ApiJob) {
    setEditingJob(job ?? null);
    setJobForm({
      title: job?.title ?? "",
      organizationName: job?.organization_name ?? "",
      location: job?.location ?? "",
      description: job?.description ?? "",
    });
  }

  async function saveJob(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest<ApiData<ApiJob>>(editingJob ? `/api/jobs/${editingJob.id}` : "/api/jobs", {
        method: editingJob ? "PATCH" : "POST",
        body: JSON.stringify(jobForm),
      });
      setEditingJob(null);
      setJobForm({ title: "", organizationName: "", location: "", description: "" });
      setLoading(true);
      setNotice(editingJob ? "Job updated." : "Job created.");
      await loadJobs();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save the job.");
    } finally {
      setSaving(false);
    }
  }

  async function changeJobStatus(job: ApiJob) {
    try {
      await apiRequest(`/api/jobs/${job.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: job.status === "OPEN" ? "CLOSED" : "OPEN" }),
      });
      await loadJobs();
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : "Unable to update job status.");
    }
  }

  async function deleteJob(job: ApiJob) {
    if (!window.confirm(`Delete "${job.title}"? Jobs with applications must be closed instead.`)) return;
    try {
      await apiRequest(`/api/jobs/${job.id}`, { method: "DELETE" });
      setNotice("Job deleted.");
      setLoading(true);
      await loadJobs();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete the job.");
    }
  }

  async function submitApplication(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!applicationJob || !currentUser) return;
    const form = new FormData(event.currentTarget);
    const body = new FormData();
    body.set("fullName", String(form.get("fullName") ?? ""));
    body.set("email", String(form.get("email") ?? ""));
    body.set("coverLetter", String(form.get("coverLetter") ?? ""));
    const resumeLink = String(form.get("resumeLink") ?? "").trim();
    if (resume) body.set("resume", resume);
    else if (resumeLink) body.set("resumeLink", resumeLink);
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest<ApiData<ApiJobApplication>>(`/api/jobs/${applicationJob.id}/applications`, { method: "POST", body });
      setApplicationJob(null);
      setResume(null);
      setLoading(true);
      setNotice("Your application was submitted.");
      await loadJobs();
    } catch (applyError) {
      setError(applyError instanceof Error ? applyError.message : "Unable to submit your application.");
    } finally {
      setSaving(false);
    }
  }

  async function updateApplication(applicationId: string, status: ApiJobApplication["status"]) {
    try {
      await apiRequest(`/api/jobs/applications/${applicationId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadApplications(selectedJobId ?? undefined, applicationsPage);
      setNotice("Application status updated.");
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Unable to update the application.");
    }
  }

  async function withdrawApplication(applicationId: string) {
    try {
      await apiRequest(`/api/jobs/applications/${applicationId}/withdraw`, { method: "PATCH" });
      await loadApplications(undefined, applicationsPage);
      setNotice("Application withdrawn.");
    } catch (withdrawError) {
      setError(withdrawError instanceof Error ? withdrawError.message : "Unable to withdraw the application.");
    }
  }

  async function openResume(resumeLink: string) {
    try {
      if (/^https:\/\//i.test(resumeLink)) {
        window.open(resumeLink, "_blank", "noopener,noreferrer");
        return;
      }
      const response = await apiFetch(resumeLink);
      if (!response.ok) throw new Error("Unable to retrieve the resume.");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "resume";
      link.click();
      URL.revokeObjectURL(url);
    } catch (resumeError) {
      setError(resumeError instanceof Error ? resumeError.message : "Unable to retrieve the resume.");
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-2xl font-bold tracking-tight">{isAdmin ? "Manage Jobs" : "Jobs & Vacancies"}</h1><p className="mt-1 text-sm text-muted-foreground">{isAdmin ? "Create and manage job postings and applications." : "Browse open jobs and manage your applications."}</p></div>
        {!isAdmin && <Button onClick={() => void loadApplications()}>My applications</Button>}
      </header>
      {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}

      {isAdmin && (
        <Card>
          <CardHeader><CardTitle>{editingJob ? "Edit job" : "Create job"}</CardTitle></CardHeader>
          <CardContent>
            <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">The current jobs table has no separate job type, salary, or requirements columns. Enter supported details in the description; these unsupported fields are not submitted or saved.</p>
            <form onSubmit={saveJob} className="grid gap-3 sm:grid-cols-2">
              <Input required maxLength={255} aria-label="Job title" placeholder="Job title" value={jobForm.title} onChange={(event) => setJobForm({ ...jobForm, title: event.target.value })} />
              <Input maxLength={255} aria-label="Organization name" placeholder="Organization" value={jobForm.organizationName} onChange={(event) => setJobForm({ ...jobForm, organizationName: event.target.value })} />
              <Input maxLength={255} aria-label="Location" placeholder="Location" value={jobForm.location} onChange={(event) => setJobForm({ ...jobForm, location: event.target.value })} />
              <textarea required maxLength={10000} aria-label="Description" placeholder="Description (include requirements here if needed)" className="min-h-24 rounded-md border border-input bg-background px-3 py-2 text-sm sm:col-span-2" value={jobForm.description} onChange={(event) => setJobForm({ ...jobForm, description: event.target.value })} />
              <div className="flex gap-2 sm:col-span-2"><Button disabled={saving}>{saving ? "Saving..." : editingJob ? "Save changes" : "Create job"}</Button>{editingJob && <Button type="button" variant="outline" onClick={() => startEdit()}>Cancel edit</Button>}</div>
            </form>
          </CardContent>
        </Card>
      )}

      {selectedJobId === null && !isAdmin && showApplications && (
        <Card><CardHeader><CardTitle>My applications</CardTitle></CardHeader><CardContent className="space-y-3"><ApplicationFilters search={applicationSearch} setSearch={(value) => changeApplicationFilters(undefined, { search: value })} status={applicationStatus} setStatus={(value) => changeApplicationFilters(undefined, { status: value })} sort={`${applicationSort}:${applicationOrder}`} setSort={(value) => { const [nextSort, nextOrder] = value.split(":"); changeApplicationFilters(undefined, { sort: nextSort, order: nextOrder }); }} /><div aria-live="polite">{applicationsLoading ? <p role="status">Loading applications...</p> : applications.length === 0 ? <p className="text-sm text-muted-foreground">You have not applied to any jobs yet.</p> : applications.map((application) => <div key={application.id} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-0"><div><p className="font-medium">{application.job_title}</p><p className="text-sm text-muted-foreground">Status: {application.status.replaceAll("_", " ").toLowerCase()}</p></div>{["APPLIED", "UNDER_REVIEW"].includes(application.status) && <Button size="sm" variant="outline" onClick={() => void withdrawApplication(application.id)}>Withdraw</Button>}</div>)}</div>{applicationsTotalPages > 1 && <div className="flex items-center justify-center gap-3"><Button size="sm" variant="outline" disabled={applicationsLoading || applicationsPage <= 1} onClick={() => void loadApplications(undefined, applicationsPage - 1)}>Previous</Button><span className="text-sm">Page {applicationsPage} of {applicationsTotalPages}</span><Button size="sm" variant="outline" disabled={applicationsLoading || applicationsPage >= applicationsTotalPages} onClick={() => void loadApplications(undefined, applicationsPage + 1)}>Next</Button></div>}</CardContent></Card>
      )}

      {isAdmin && selectedJobId && <Card><CardHeader><CardTitle>Applications</CardTitle></CardHeader><CardContent className="space-y-3"><Button size="sm" variant="outline" onClick={() => { setSelectedJobId(null); setApplications([]); }}>Back to jobs</Button><ApplicationFilters search={applicationSearch} setSearch={(value) => changeApplicationFilters(selectedJobId, { search: value })} status={applicationStatus} setStatus={(value) => changeApplicationFilters(selectedJobId, { status: value })} sort={`${applicationSort}:${applicationOrder}`} setSort={(value) => { const [nextSort, nextOrder] = value.split(":"); changeApplicationFilters(selectedJobId, { sort: nextSort, order: nextOrder }); }} />{applicationsLoading ? <p role="status">Loading applications...</p> : applications.length === 0 && <p className="text-sm text-muted-foreground">No applications received yet.</p>}{applications.map((application) => <div key={application.id} className="grid gap-2 border-b py-3 last:border-0 sm:grid-cols-[1fr_auto]"><div><p className="font-medium">{application.full_name} · {application.email}</p><p className="text-sm text-muted-foreground">{application.cover_letter}</p><Button size="sm" variant="link" onClick={() => void openResume(application.resume_link)}>Download resume</Button></div><select aria-label={`Status for ${application.full_name}`} className="h-9 rounded-md border bg-background px-2 text-sm" value={application.status} onChange={(event) => void updateApplication(application.id, event.target.value as ApiJobApplication["status"])}>{["APPLIED", "UNDER_REVIEW", "SHORTLISTED", "REJECTED", "HIRED"].map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}</select></div>)}{applicationsTotalPages > 1 && <div className="flex items-center justify-center gap-3"><Button size="sm" variant="outline" disabled={applicationsLoading || applicationsPage <= 1} onClick={() => void loadApplications(selectedJobId, applicationsPage - 1)}>Previous</Button><span className="text-sm">Page {applicationsPage} of {applicationsTotalPages}</span><Button size="sm" variant="outline" disabled={applicationsLoading || applicationsPage >= applicationsTotalPages} onClick={() => void loadApplications(selectedJobId, applicationsPage + 1)}>Next</Button></div>}</CardContent></Card>}

      <div className="flex flex-wrap items-center gap-2">
        <Search className="h-4 w-4 text-muted-foreground" />
        <Input aria-label="Search jobs" className="max-w-sm" placeholder="Search title, organization, or location" value={search} onChange={(event) => { setLoading(true); setPage(1); setSearch(event.target.value); }} />
        {isAdmin && <select aria-label="Filter jobs by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={jobStatus} onChange={(event) => { setLoading(true); setPage(1); setJobStatus(event.target.value); }}><option value="">All statuses</option>{["PENDING", "OPEN", "CLOSED", "REJECTED", "EXPIRED"].map((status) => <option key={status} value={status}>{status}</option>)}</select>}
        <select aria-label="Sort jobs" className="h-10 rounded-md border bg-background px-3 text-sm" value={`${jobSort}:${jobOrder}`} onChange={(event) => { const [sort, order] = event.target.value.split(":"); setLoading(true); setPage(1); setJobSort(sort); setJobOrder(order); }}><option value="created_at:DESC">Newest jobs</option><option value="created_at:ASC">Oldest jobs</option><option value="title:ASC">Title A–Z</option><option value="title:DESC">Title Z–A</option><option value="status:ASC">Status</option></select>
      </div>
      {loading ? <p role="status">Loading jobs...</p> : jobs.length === 0 ? <div className="rounded-xl border border-dashed p-10 text-center"><Briefcase className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="font-medium">No jobs found</p><p className="mt-1 text-sm text-muted-foreground">Try a different search or check back later.</p></div> : (
        <div className="space-y-4">{jobs.map((job) => <Card key={job.id}><CardContent className="p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{job.title}</h2><Badge variant={job.status === "OPEN" ? "default" : "secondary"}>{job.status}</Badge></div><p className="mt-1 text-sm text-muted-foreground">{job.organization_name || "Organization not specified"} · {job.location || "Location not specified"}</p><p className="mt-3 whitespace-pre-wrap text-sm">{job.description}</p></div>
            {isAdmin ? <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => startEdit(job)}>Edit</Button><Button size="sm" variant="outline" onClick={() => void changeJobStatus(job)}>{job.status === "OPEN" ? "Close" : "Reopen"}</Button><Button size="sm" onClick={() => void loadApplications(job.id)}>Applications</Button><Button size="sm" variant="destructive" onClick={() => void deleteJob(job)}>Delete</Button></div> : job.my_application_status ? <Badge variant="outline">Applied: {job.my_application_status.replaceAll("_", " ")}</Badge> : <Button onClick={() => setApplicationJob(job)}>Apply</Button>}
          </div></CardContent></Card>)}</div>
      )}
      {!loading && totalPages > 1 && <div className="flex justify-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1); }}>Previous</Button><span className="self-center text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>Next</Button></div>}

      {applicationJob && <Card><CardHeader><CardTitle>Apply for {applicationJob.title}</CardTitle></CardHeader><CardContent><form onSubmit={submitApplication} className="space-y-3">
        <Input name="fullName" required maxLength={150} defaultValue={currentUser?.name ?? ""} placeholder="Full name" aria-label="Full name" />
        <Input name="email" required type="email" maxLength={255} defaultValue={currentUser?.email ?? ""} placeholder="Email" aria-label="Email" />
        <textarea name="coverLetter" required maxLength={10000} className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Cover letter" aria-label="Cover letter" />
        <label className="block text-sm">Resume file (PDF, DOC, or DOCX; max 5 MB)<input className="mt-1 block w-full text-sm" type="file" accept=".pdf,.doc,.docx" onChange={(event) => setResume(event.target.files?.[0] ?? null)} /></label>
        <Input name="resumeLink" type="url" placeholder="Or HTTPS resume link" aria-label="HTTPS resume link" />
        <div className="flex gap-2"><Button disabled={saving}>{saving ? "Submitting..." : "Submit application"}</Button><Button type="button" variant="outline" onClick={() => { setApplicationJob(null); setResume(null); }}>Cancel</Button></div>
      </form></CardContent></Card>}
    </div>
  );
}

function ApplicationFilters({
  search,
  setSearch,
  status,
  setStatus,
  sort,
  setSort,
}: {
  search: string;
  setSearch: (value: string) => void;
  status: string;
  setStatus: (value: string) => void;
  sort: string;
  setSort: (value: string) => void;
}) {
  return <div className="flex flex-wrap gap-2">
    <Input aria-label="Search applications" placeholder="Search applicants or jobs" value={search} onChange={(event) => setSearch(event.target.value)} />
    <select aria-label="Filter applications by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{["APPLIED", "UNDER_REVIEW", "SHORTLISTED", "REJECTED", "HIRED", "WITHDRAWN"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</select>
    <select aria-label="Sort applications" className="h-10 rounded-md border bg-background px-3 text-sm" value={sort} onChange={(event) => setSort(event.target.value)}><option value="created_at:DESC">Newest first</option><option value="created_at:ASC">Oldest first</option><option value="full_name:ASC">Applicant A–Z</option><option value="job_title:ASC">Job title A–Z</option><option value="status:ASC">Status</option></select>
  </div>;
}
