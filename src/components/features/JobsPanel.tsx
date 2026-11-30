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
const emptyJobForm = {
  title: "", organizationName: "", location: "", description: "",
  responsibilities: "", requiredQualifications: "", requiredSkills: "",
  employmentType: "", experienceRequirement: "", compensation: "",
  applicationDeadline: "", totalVacancies: "",
};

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
  const [jobForm, setJobForm] = useState(emptyJobForm);
  const [resumeSource, setResumeSource] = useState<"PROFILE" | "UPLOAD" | "LINK">("PROFILE");
  const [reviewerNotes, setReviewerNotes] = useState<Record<string, string>>({});
  const [hiredCounts, setHiredCounts] = useState<Record<string, string>>({});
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
      responsibilities: job?.responsibilities ?? "",
      requiredQualifications: job?.required_qualifications ?? "",
      requiredSkills: job?.required_skills ?? "",
      employmentType: job?.employment_type ?? "",
      experienceRequirement: job?.experience_requirement ?? "",
      compensation: job?.compensation ?? "",
      applicationDeadline: job?.application_deadline ? new Date(job.application_deadline).toISOString().slice(0, 16) : "",
      totalVacancies: job?.total_vacancies == null ? "" : String(job.total_vacancies),
    });
  }

  async function saveJob(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        ...jobForm,
        employmentType: jobForm.employmentType || null,
        applicationDeadline: jobForm.applicationDeadline
          ? new Date(jobForm.applicationDeadline).toISOString()
          : null,
        totalVacancies: jobForm.totalVacancies === "" ? null : Number(jobForm.totalVacancies),
      };
      await apiRequest<ApiData<ApiJob>>(editingJob ? `/api/jobs/${editingJob.id}` : "/api/jobs", {
        method: editingJob ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      setEditingJob(null);
      setJobForm(emptyJobForm);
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

  async function saveHiredCount(job: ApiJob) {
    const value = Number(hiredCounts[job.id] ?? job.hired_count);
    if (!Number.isSafeInteger(value) || value < 0) {
      setError("Hired count must be a non-negative whole number.");
      return;
    }
    try {
      await apiRequest(`/api/jobs/${job.id}/hiring`, {
        method: "PATCH",
        body: JSON.stringify({ hiredCount: value }),
      });
      setNotice("Hiring progress updated.");
      await loadJobs();
    } catch (hiringError) {
      setError(hiringError instanceof Error ? hiringError.message : "Unable to update hiring progress.");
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
    body.set("resumeSource", resumeSource);
    const resumeLink = String(form.get("resumeLink") ?? "").trim();
    if (resumeSource === "UPLOAD" && resume) body.set("resume", resume);
    else if (resumeSource === "LINK") body.set("resumeLink", resumeLink);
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

  async function updateApplication(applicationId: string, status: ApiJobApplication["status"], notes?: string) {
    try {
      await apiRequest(`/api/jobs/applications/${applicationId}`, {
        method: "PATCH",
        body: JSON.stringify({ status, ...(notes === undefined ? {} : { reviewerNotes: notes }) }),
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
        <Card className="border-orange-100 shadow-sm">
          <CardHeader><CardTitle>{editingJob ? "Edit job" : "Create job"}</CardTitle><p className="text-sm text-muted-foreground">Share a clear description and manage applications from the job list.</p></CardHeader>
          <CardContent>
            <form onSubmit={saveJob} className="grid gap-4 sm:grid-cols-2">
              <label htmlFor="job-title" className="space-y-1.5 text-sm font-medium">Job title<Input id="job-title" required maxLength={255} placeholder="Job title" value={jobForm.title} onChange={(event) => setJobForm({ ...jobForm, title: event.target.value })} /></label>
              <label htmlFor="job-organization" className="space-y-1.5 text-sm font-medium">Organization<Input id="job-organization" maxLength={255} placeholder="Organization" value={jobForm.organizationName} onChange={(event) => setJobForm({ ...jobForm, organizationName: event.target.value })} /></label>
              <label htmlFor="job-location" className="space-y-1.5 text-sm font-medium">Location<Input id="job-location" maxLength={255} placeholder="Location" value={jobForm.location} onChange={(event) => setJobForm({ ...jobForm, location: event.target.value })} /></label>
              <label htmlFor="job-employment-type" className="space-y-1.5 text-sm font-medium">Employment type<select id="job-employment-type" className="h-10 w-full rounded-md border bg-background px-3 text-sm font-normal" value={jobForm.employmentType} onChange={(event) => setJobForm({ ...jobForm, employmentType: event.target.value })}><option value="">Not specified</option>{["FULL_TIME", "PART_TIME", "CONTRACT", "TEMPORARY", "INTERNSHIP", "FREELANCE"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</select></label>
              <label htmlFor="job-experience" className="space-y-1.5 text-sm font-medium">Experience requirement<Input id="job-experience" maxLength={150} value={jobForm.experienceRequirement} onChange={(event) => setJobForm({ ...jobForm, experienceRequirement: event.target.value })} placeholder="e.g. 2 years" /></label>
              <label htmlFor="job-compensation" className="space-y-1.5 text-sm font-medium">Compensation<Input id="job-compensation" maxLength={255} value={jobForm.compensation} onChange={(event) => setJobForm({ ...jobForm, compensation: event.target.value })} placeholder="Optional" /></label>
              <label htmlFor="job-deadline" className="space-y-1.5 text-sm font-medium">Application deadline<input id="job-deadline" type="datetime-local" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal" value={jobForm.applicationDeadline} onChange={(event) => setJobForm({ ...jobForm, applicationDeadline: event.target.value })} /></label>
              <label htmlFor="job-vacancies" className="space-y-1.5 text-sm font-medium">Total vacancies<Input id="job-vacancies" type="number" min="0" step="1" value={jobForm.totalVacancies} onChange={(event) => setJobForm({ ...jobForm, totalVacancies: event.target.value })} placeholder="Unlimited" /></label>
              <label htmlFor="job-description" className="space-y-1.5 text-sm font-medium sm:col-span-2">Description<textarea id="job-description" required maxLength={10000} placeholder="Describe the role, including requirements if needed" className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-normal" value={jobForm.description} onChange={(event) => setJobForm({ ...jobForm, description: event.target.value })} /></label>
              <label htmlFor="job-responsibilities" className="space-y-1.5 text-sm font-medium sm:col-span-2">Responsibilities<textarea id="job-responsibilities" maxLength={10000} className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-normal" value={jobForm.responsibilities} onChange={(event) => setJobForm({ ...jobForm, responsibilities: event.target.value })} /></label>
              <label htmlFor="job-qualifications" className="space-y-1.5 text-sm font-medium sm:col-span-2">Required qualifications<textarea id="job-qualifications" maxLength={10000} className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-normal" value={jobForm.requiredQualifications} onChange={(event) => setJobForm({ ...jobForm, requiredQualifications: event.target.value })} /></label>
              <label htmlFor="job-skills" className="space-y-1.5 text-sm font-medium sm:col-span-2">Required skills<Input id="job-skills" maxLength={5000} value={jobForm.requiredSkills} onChange={(event) => setJobForm({ ...jobForm, requiredSkills: event.target.value })} /></label>
              <div className="flex gap-2 border-t pt-4 sm:col-span-2"><Button disabled={saving}>{saving ? "Saving..." : editingJob ? "Save changes" : "Create job"}</Button>{editingJob && <Button type="button" variant="outline" onClick={() => startEdit()}>Cancel edit</Button>}</div>
            </form>
          </CardContent>
        </Card>
      )}

      {selectedJobId === null && !isAdmin && showApplications && (
        <Card><CardHeader><CardTitle>My applications</CardTitle></CardHeader><CardContent className="space-y-3"><ApplicationFilters search={applicationSearch} setSearch={(value) => changeApplicationFilters(undefined, { search: value })} status={applicationStatus} setStatus={(value) => changeApplicationFilters(undefined, { status: value })} sort={`${applicationSort}:${applicationOrder}`} setSort={(value) => { const [nextSort, nextOrder] = value.split(":"); changeApplicationFilters(undefined, { sort: nextSort, order: nextOrder }); }} /><div aria-live="polite">{applicationsLoading ? <p role="status">Loading applications...</p> : applications.length === 0 ? <p className="text-sm text-muted-foreground">You have not applied to any jobs yet.</p> : applications.map((application) => <div key={application.id} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-0"><div><p className="font-medium">{application.job_title}</p><p className="text-sm text-muted-foreground">Status: {application.status.replaceAll("_", " ").toLowerCase()}</p></div>{["APPLIED", "UNDER_REVIEW"].includes(application.status) && <Button size="sm" variant="outline" onClick={() => void withdrawApplication(application.id)}>Withdraw</Button>}</div>)}</div>{applicationsTotalPages > 1 && <div className="flex items-center justify-center gap-3"><Button size="sm" variant="outline" disabled={applicationsLoading || applicationsPage <= 1} onClick={() => void loadApplications(undefined, applicationsPage - 1)}>Previous</Button><span className="text-sm">Page {applicationsPage} of {applicationsTotalPages}</span><Button size="sm" variant="outline" disabled={applicationsLoading || applicationsPage >= applicationsTotalPages} onClick={() => void loadApplications(undefined, applicationsPage + 1)}>Next</Button></div>}</CardContent></Card>
      )}

      {isAdmin && selectedJobId && <Card><CardHeader><CardTitle>Applications</CardTitle></CardHeader><CardContent className="space-y-3"><Button size="sm" variant="outline" onClick={() => { setSelectedJobId(null); setApplications([]); }}>Back to jobs</Button><ApplicationFilters search={applicationSearch} setSearch={(value) => changeApplicationFilters(selectedJobId, { search: value })} status={applicationStatus} setStatus={(value) => changeApplicationFilters(selectedJobId, { status: value })} sort={`${applicationSort}:${applicationOrder}`} setSort={(value) => { const [nextSort, nextOrder] = value.split(":"); changeApplicationFilters(selectedJobId, { sort: nextSort, order: nextOrder }); }} />{applicationsLoading ? <p role="status">Loading applications...</p> : applications.length === 0 && <p className="text-sm text-muted-foreground">No applications received yet.</p>}{applications.map((application) => <div key={application.id} className="grid gap-2 border-b py-3 last:border-0 sm:grid-cols-[1fr_auto]"><div><p className="font-medium">{application.full_name} · {application.email}</p><p className="text-sm text-muted-foreground">{application.cover_letter}</p><Button size="sm" variant="link" onClick={() => void openResume(application.resume_link)}>Download resume</Button><label className="mt-2 block space-y-1 text-sm">Internal review notes<textarea maxLength={10000} className="min-h-16 w-full rounded-md border border-input bg-background px-3 py-2" value={reviewerNotes[application.id] ?? application.reviewer_notes ?? ""} onChange={(event) => setReviewerNotes((notes) => ({ ...notes, [application.id]: event.target.value }))} /></label><Button size="sm" variant="outline" onClick={() => void updateApplication(application.id, application.status, reviewerNotes[application.id] ?? application.reviewer_notes ?? "")}>Save status and notes</Button></div><select aria-label={`Status for ${application.full_name}`} className="h-9 rounded-md border bg-background px-2 text-sm" value={application.status} onChange={(event) => void updateApplication(application.id, event.target.value as ApiJobApplication["status"], reviewerNotes[application.id] ?? application.reviewer_notes ?? "")}>{["APPLIED", "UNDER_REVIEW", "SHORTLISTED", "REJECTED", "HIRED"].map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}</select></div>)}{applicationsTotalPages > 1 && <div className="flex items-center justify-center gap-3"><Button size="sm" variant="outline" disabled={applicationsLoading || applicationsPage <= 1} onClick={() => void loadApplications(selectedJobId, applicationsPage - 1)}>Previous</Button><span className="text-sm">Page {applicationsPage} of {applicationsTotalPages}</span><Button size="sm" variant="outline" disabled={applicationsLoading || applicationsPage >= applicationsTotalPages} onClick={() => void loadApplications(selectedJobId, applicationsPage + 1)}>Next</Button></div>}</CardContent></Card>}

      <div className="flex flex-wrap items-center gap-2">
        <Search className="h-4 w-4 text-muted-foreground" />
        <Input aria-label="Search jobs" className="max-w-sm" placeholder="Search title, organization, or location" value={search} onChange={(event) => { setLoading(true); setPage(1); setSearch(event.target.value); }} />
        {isAdmin && <select aria-label="Filter jobs by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={jobStatus} onChange={(event) => { setLoading(true); setPage(1); setJobStatus(event.target.value); }}><option value="">All statuses</option>{["PENDING", "OPEN", "CLOSED", "REJECTED", "EXPIRED"].map((status) => <option key={status} value={status}>{status}</option>)}</select>}
        <select aria-label="Sort jobs" className="h-10 rounded-md border bg-background px-3 text-sm" value={`${jobSort}:${jobOrder}`} onChange={(event) => { const [sort, order] = event.target.value.split(":"); setLoading(true); setPage(1); setJobSort(sort); setJobOrder(order); }}><option value="created_at:DESC">Newest jobs</option><option value="created_at:ASC">Oldest jobs</option><option value="title:ASC">Title A–Z</option><option value="title:DESC">Title Z–A</option><option value="status:ASC">Status</option></select>
      </div>
      {loading ? <p role="status">Loading jobs...</p> : jobs.length === 0 ? <div className="rounded-xl border border-dashed p-10 text-center"><Briefcase className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="font-medium">No jobs found</p><p className="mt-1 text-sm text-muted-foreground">Try a different search or check back later.</p></div> : (
        <div className="space-y-4">{jobs.map((job) => <Card key={job.id}><CardContent className="p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{job.title}</h2><Badge variant={job.status === "OPEN" ? "default" : "secondary"}>{job.status}</Badge></div><p className="mt-1 text-sm text-muted-foreground">{job.organization_name || "Organization not specified"} · {job.location || "Location not specified"}</p>{(job.employment_type || job.experience_requirement || job.compensation || job.application_deadline || job.total_vacancies !== null) && <p className="mt-2 text-sm text-muted-foreground">{[job.employment_type?.replaceAll("_", " "), job.experience_requirement, job.compensation, job.application_deadline ? `Apply by ${new Date(job.application_deadline).toLocaleDateString()}` : null, job.total_vacancies === null ? null : `${job.total_vacancies} vacancies`].filter(Boolean).join(" · ")}</p>}<p className="mt-3 whitespace-pre-wrap text-sm">{job.description}</p>{job.responsibilities && <p className="mt-3 whitespace-pre-wrap text-sm"><strong>Responsibilities:</strong> {job.responsibilities}</p>}{job.required_qualifications && <p className="mt-2 whitespace-pre-wrap text-sm"><strong>Qualifications:</strong> {job.required_qualifications}</p>}{job.required_skills && <p className="mt-2 text-sm"><strong>Skills:</strong> {job.required_skills}</p>}</div>
            {isAdmin ? <div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2 text-sm">Hired<input aria-label={`Hired candidates for ${job.title}`} className="h-9 w-20 rounded-md border bg-background px-2" type="number" min="0" max={job.total_vacancies ?? undefined} step="1" value={hiredCounts[job.id] ?? String(job.hired_count)} onChange={(event) => setHiredCounts((current) => ({ ...current, [job.id]: event.target.value }))} /></label><Button size="sm" variant="outline" onClick={() => void saveHiredCount(job)}>Save hiring</Button><Button size="sm" variant="outline" onClick={() => startEdit(job)}>Edit</Button><Button size="sm" variant="outline" onClick={() => void changeJobStatus(job)}>{job.status === "OPEN" ? "Close" : "Reopen"}</Button><Button size="sm" onClick={() => void loadApplications(job.id)}>Applications</Button><Button size="sm" variant="destructive" onClick={() => void deleteJob(job)}>Delete</Button></div> : job.my_application_status ? <Badge variant="outline">Applied: {job.my_application_status.replaceAll("_", " ")}</Badge> : <Button onClick={() => setApplicationJob(job)}>Apply</Button>}
          </div></CardContent></Card>)}</div>
      )}
      {!loading && totalPages > 1 && <div className="flex justify-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1); }}>Previous</Button><span className="self-center text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>Next</Button></div>}

      {applicationJob && <Card><CardHeader><CardTitle>Apply for {applicationJob.title}</CardTitle></CardHeader><CardContent><form onSubmit={submitApplication} className="space-y-3">
        <Input name="fullName" required maxLength={150} defaultValue={currentUser?.name ?? ""} placeholder="Full name" aria-label="Full name" />
        <Input name="email" required type="email" maxLength={255} defaultValue={currentUser?.email ?? ""} placeholder="Email" aria-label="Email" />
        <textarea name="coverLetter" required maxLength={10000} className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Cover letter" aria-label="Cover letter" />
        <label className="block space-y-1 text-sm">Resume source<select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={resumeSource} onChange={(event) => setResumeSource(event.target.value as typeof resumeSource)}><option value="PROFILE">Use my saved profile resume</option><option value="UPLOAD">Upload a resume</option><option value="LINK">Use an HTTPS resume link</option></select></label>
        {resumeSource === "UPLOAD" && <label className="block text-sm">Resume file (PDF, DOC, or DOCX; max 5 MB)<input required className="mt-1 block w-full text-sm" type="file" accept=".pdf,.doc,.docx" onChange={(event) => setResume(event.target.files?.[0] ?? null)} /></label>}
        {resumeSource === "LINK" && <Input name="resumeLink" required type="url" pattern="https://.*" placeholder="HTTPS resume link" aria-label="HTTPS resume link" />}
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
