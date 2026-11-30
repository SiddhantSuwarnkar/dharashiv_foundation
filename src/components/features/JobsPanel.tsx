"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Briefcase, Calendar, Eye, Search, Users, X } from "lucide-react";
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
  const { currentUser, applicationProfile } = useAppContext();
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
  const [viewingJob, setViewingJob] = useState<ApiJob | null>(null);
  const [resume, setResume] = useState<File | null>(null);
  const [jobForm, setJobForm] = useState(emptyJobForm);
  const [applicantForm, setApplicantForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    college: "",
    qualification: "",
    passOutYear: "",
    skills: "",
    experienceLevel: "Fresher / Student (Seeking Internship)",
    coverLetter: "",
    resumeSource: "PROFILE" as "PROFILE" | "UPLOAD" | "LINK",
    resumeLink: "",
  });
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

  async function startApplication(job: ApiJob) {
    setApplicationJob(job);
    setResume(null);
    setError(null);
    setNotice(null);
    setApplicantForm({
      fullName: applicationProfile?.full_name || currentUser?.name || "",
      email: applicationProfile?.email || currentUser?.email || "",
      phone: applicationProfile?.whatsapp_mobile || applicationProfile?.calling_mobile || "",
      college: "",
      qualification: "",
      passOutYear: "",
      skills: "",
      experienceLevel: job.employment_type === "INTERNSHIP" ? "Fresher / Student (Seeking Internship)" : "Fresher",
      coverLetter: "",
      resumeSource: "PROFILE",
      resumeLink: "",
    });

    try {
      const res = await apiRequest<{
        data: {
          full_name?: string;
          email?: string;
          whatsapp_mobile?: string;
          calling_mobile?: string;
          student_profile?: {
            college_institution?: string | null;
            course_degree?: string | null;
            branch_department?: string | null;
            class_year?: string | null;
          } | null;
          professional_profile?: {
            designation?: string | null;
            experience?: string | null;
            skills?: string | null;
          } | null;
        } | null;
      }>("/api/profile/me");

      if (res?.data) {
        const p = res.data;
        const student = p.student_profile;
        const prof = p.professional_profile;
        const qual = [student?.course_degree, student?.branch_department].filter(Boolean).join(" - ");

        setApplicantForm((curr) => ({
          ...curr,
          fullName: p.full_name || curr.fullName,
          email: p.email || curr.email,
          phone: p.whatsapp_mobile || p.calling_mobile || curr.phone,
          college: student?.college_institution || curr.college,
          qualification: qual || curr.qualification,
          passOutYear: student?.class_year || curr.passOutYear,
          skills: prof?.skills || curr.skills,
          experienceLevel: prof?.experience || curr.experienceLevel,
        }));
      }
    } catch {
      // Keep defaults
    }
  }

  async function submitApplication(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!applicationJob || !currentUser) return;
    const body = new FormData();
    body.set("fullName", applicantForm.fullName.trim());
    body.set("email", applicantForm.email.trim());
    body.set("phone", applicantForm.phone.trim());
    body.set("college", applicantForm.college.trim());
    body.set("qualification", applicantForm.qualification.trim());
    body.set("passOutYear", applicantForm.passOutYear.trim());
    body.set("skills", applicantForm.skills.trim());
    body.set("experienceLevel", applicantForm.experienceLevel.trim());
    body.set("coverLetter", applicantForm.coverLetter.trim());
    body.set("resumeSource", applicantForm.resumeSource);

    const resumeLink = applicantForm.resumeLink.trim();
    if (applicantForm.resumeSource === "UPLOAD") {
      if (!resume) {
        setError("Please upload a resume file.");
        return;
      }
      body.set("resume", resume);
    } else if (applicantForm.resumeSource === "LINK") {
      if (!resumeLink || !/^https:\/\//i.test(resumeLink)) {
        setError("Please provide a valid HTTPS link to your resume.");
        return;
      }
      body.set("resumeLink", resumeLink);
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest<ApiData<ApiJobApplication>>(`/api/jobs/${applicationJob.id}/applications`, { method: "POST", body });
      setApplicationJob(null);
      setResume(null);
      setLoading(true);
      setNotice(`Your application for "${applicationJob.title}" has been submitted successfully.`);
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
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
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
              <label htmlFor="job-experience" className="space-y-1.5 text-sm font-medium">Experience requirement<Input id="job-experience" maxLength={150} value={jobForm.experienceRequirement} onChange={(event) => setJobForm({ ...jobForm, experienceRequirement: event.target.value })} placeholder="Years of experience (or Fresher)" /></label>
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
        <Card>
          <CardHeader>
            <CardTitle>My Applications</CardTitle>
            <p className="text-sm text-muted-foreground">Track the status of your internship and job applications.</p>
          </CardHeader>
          <CardContent className="space-y-4">
            <ApplicationFilters
              search={applicationSearch}
              setSearch={(value) => changeApplicationFilters(undefined, { search: value })}
              status={applicationStatus}
              setStatus={(value) => changeApplicationFilters(undefined, { status: value })}
              sort={`${applicationSort}:${applicationOrder}`}
              setSort={(value) => {
                const [nextSort, nextOrder] = value.split(":");
                changeApplicationFilters(undefined, { sort: nextSort, order: nextOrder });
              }}
            />
            <div aria-live="polite" className="space-y-3">
              {applicationsLoading ? (
                <p role="status">Loading applications...</p>
              ) : applications.length === 0 ? (
                <p className="text-sm text-muted-foreground">You have not applied to any jobs yet.</p>
              ) : (
                applications.map((application) => (
                  <div key={application.id} className="rounded-lg border p-4 space-y-2 bg-card">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-base text-foreground">{application.job_title}</p>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <Badge
                            variant={
                              application.status === "HIRED"
                                ? "default"
                                : application.status === "SHORTLISTED"
                                ? "secondary"
                                : application.status === "REJECTED"
                                ? "destructive"
                                : "outline"
                            }
                          >
                            {application.status.replaceAll("_", " ")}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            Applied {new Date(application.created_at).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                      {["APPLIED", "UNDER_REVIEW"].includes(application.status) && (
                        <Button size="sm" variant="outline" onClick={() => void withdrawApplication(application.id)}>
                          Withdraw
                        </Button>
                      )}
                    </div>

                    {(application.college || application.qualification || application.pass_out_year || application.skills) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground pt-1.5 border-t">
                        {application.college && <div>🏫 <strong>College:</strong> {application.college}</div>}
                        {application.qualification && <div>🎓 <strong>Degree:</strong> {application.qualification}</div>}
                        {application.pass_out_year && <div>🗓️ <strong>Pass-out Year:</strong> {application.pass_out_year}</div>}
                        {application.experience_level && <div>💼 <strong>Experience:</strong> {application.experience_level}</div>}
                        {application.skills && <div className="sm:col-span-2">⚡ <strong>Skills:</strong> {application.skills}</div>}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
            {applicationsTotalPages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={applicationsLoading || applicationsPage <= 1}
                  onClick={() => void loadApplications(undefined, applicationsPage - 1)}
                >
                  Previous
                </Button>
                <span className="text-sm">Page {applicationsPage} of {applicationsTotalPages}</span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={applicationsLoading || applicationsPage >= applicationsTotalPages}
                  onClick={() => void loadApplications(undefined, applicationsPage + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {isAdmin && selectedJobId && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-4">
              <div>
                <CardTitle>Received Applications</CardTitle>
                <p className="text-sm text-muted-foreground">Review candidate qualifications, resumes, and update recruitment status.</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => { setSelectedJobId(null); setApplications([]); }}>
                Back to jobs
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <ApplicationFilters
              search={applicationSearch}
              setSearch={(value) => changeApplicationFilters(selectedJobId, { search: value })}
              status={applicationStatus}
              setStatus={(value) => changeApplicationFilters(selectedJobId, { status: value })}
              sort={`${applicationSort}:${applicationOrder}`}
              setSort={(value) => {
                const [nextSort, nextOrder] = value.split(":");
                changeApplicationFilters(selectedJobId, { sort: nextSort, order: nextOrder });
              }}
            />
            {applicationsLoading ? (
              <p role="status">Loading applications...</p>
            ) : applications.length === 0 ? (
              <p className="text-sm text-muted-foreground">No applications received yet.</p>
            ) : (
              <div className="space-y-4">
                {applications.map((application) => (
                  <div key={application.id} className="rounded-lg border p-4 bg-card space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-base text-foreground">{application.full_name}</h3>
                          <Badge variant="outline" className="text-xs">
                            {application.experience_level || "Fresher"}
                          </Badge>
                          <Badge
                            variant={
                              application.status === "HIRED"
                                ? "default"
                                : application.status === "SHORTLISTED"
                                ? "secondary"
                                : application.status === "REJECTED"
                                ? "destructive"
                                : "outline"
                            }
                          >
                            {application.status.replaceAll("_", " ")}
                          </Badge>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                          <span>✉️ {application.email}</span>
                          {application.phone && <span>📞 {application.phone}</span>}
                          <span>📅 Applied {new Date(application.created_at).toLocaleDateString()}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          type="button"
                          variant={application.status === "SHORTLISTED" ? "default" : "outline"}
                          className={application.status === "SHORTLISTED" ? "bg-green-600 hover:bg-green-700 text-white font-medium" : "border-green-600 text-green-700 hover:bg-green-50 font-medium"}
                          disabled={saving}
                          onClick={() =>
                            void updateApplication(
                              application.id,
                              "SHORTLISTED",
                              reviewerNotes[application.id] ?? application.reviewer_notes ?? ""
                            )
                          }
                        >
                          {application.status === "SHORTLISTED" ? "✓ Shortlisted" : "Shortlist"}
                        </Button>
                        <Button
                          size="sm"
                          type="button"
                          variant={application.status === "REJECTED" ? "destructive" : "outline"}
                          className={application.status === "REJECTED" ? "bg-red-600 hover:bg-red-700 text-white font-medium" : "border-red-600 text-red-600 hover:bg-red-50 font-medium"}
                          disabled={saving}
                          onClick={() =>
                            void updateApplication(
                              application.id,
                              "REJECTED",
                              reviewerNotes[application.id] ?? application.reviewer_notes ?? ""
                            )
                          }
                        >
                          {application.status === "REJECTED" ? "✕ Rejected" : "Reject"}
                        </Button>
                      </div>
                    </div>

                    {/* Academic & Skill Highlights */}
                    {(application.college || application.qualification || application.pass_out_year || application.skills) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-md bg-muted/40 p-3 text-xs">
                        {application.college && (
                          <div>
                            <span className="font-semibold text-foreground">College: </span>
                            <span className="text-muted-foreground">{application.college}</span>
                          </div>
                        )}
                        {application.qualification && (
                          <div>
                            <span className="font-semibold text-foreground">Degree / Branch: </span>
                            <span className="text-muted-foreground">{application.qualification}</span>
                          </div>
                        )}
                        {application.pass_out_year && (
                          <div>
                            <span className="font-semibold text-foreground">Pass-out Year: </span>
                            <span className="text-muted-foreground">{application.pass_out_year}</span>
                          </div>
                        )}
                        {application.experience_level && (
                          <div>
                            <span className="font-semibold text-foreground">Experience Level: </span>
                            <span className="text-muted-foreground">{application.experience_level}</span>
                          </div>
                        )}
                        {application.skills && (
                          <div className="sm:col-span-2">
                            <span className="font-semibold text-foreground">Skills: </span>
                            <span className="text-muted-foreground">{application.skills}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Cover Letter */}
                    {application.cover_letter && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                          Cover Letter / Candidate Statement:
                        </p>
                        <p className="text-sm whitespace-pre-wrap rounded-md border border-input/60 bg-background/50 p-3 text-muted-foreground">
                          {application.cover_letter}
                        </p>
                      </div>
                    )}

                    {/* Resume View/Download */}
                    {application.resume_link && (
                      <div className="flex items-center gap-2">
                        <Button size="sm" variant="outline" onClick={() => void openResume(application.resume_link)}>
                          📄 View / Download Resume
                        </Button>
                      </div>
                    )}

                    {/* Admin Internal Review Notes */}
                    <div className="space-y-1.5 pt-2 border-t">
                      <label className="block text-xs font-medium text-muted-foreground">
                        Internal reviewer notes
                        <textarea
                          maxLength={10000}
                          rows={2}
                          placeholder="Add evaluation notes, interview feedback, rating, etc..."
                          className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                          value={reviewerNotes[application.id] ?? application.reviewer_notes ?? ""}
                          onChange={(event) =>
                            setReviewerNotes((notes) => ({ ...notes, [application.id]: event.target.value }))
                          }
                        />
                      </label>
                      <div className="flex justify-end">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void updateApplication(
                              application.id,
                              application.status,
                              reviewerNotes[application.id] ?? application.reviewer_notes ?? ""
                            )
                          }
                        >
                          Save status & notes
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {applicationsTotalPages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={applicationsLoading || applicationsPage <= 1}
                  onClick={() => void loadApplications(selectedJobId, applicationsPage - 1)}
                >
                  Previous
                </Button>
                <span className="text-sm">Page {applicationsPage} of {applicationsTotalPages}</span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={applicationsLoading || applicationsPage >= applicationsTotalPages}
                  onClick={() => void loadApplications(selectedJobId, applicationsPage + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Search className="h-4 w-4 text-muted-foreground" />
        <Input aria-label="Search jobs" className="max-w-sm" placeholder="Search title, organization, or location" value={search} onChange={(event) => { setLoading(true); setPage(1); setSearch(event.target.value); }} />
        {isAdmin && <select aria-label="Filter jobs by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={jobStatus} onChange={(event) => { setLoading(true); setPage(1); setJobStatus(event.target.value); }}><option value="">All statuses</option>{["PENDING", "OPEN", "CLOSED", "REJECTED", "EXPIRED"].map((status) => <option key={status} value={status}>{status}</option>)}</select>}
        <select aria-label="Sort jobs" className="h-10 rounded-md border bg-background px-3 text-sm" value={`${jobSort}:${jobOrder}`} onChange={(event) => { const [sort, order] = event.target.value.split(":"); setLoading(true); setPage(1); setJobSort(sort); setJobOrder(order); }}><option value="created_at:DESC">Newest jobs</option><option value="created_at:ASC">Oldest jobs</option><option value="title:ASC">Title A–Z</option><option value="title:DESC">Title Z–A</option><option value="status:ASC">Status</option></select>
      </div>
      {loading ? (
        <p role="status" className="py-8 text-center text-sm text-muted-foreground">Loading jobs...</p>
      ) : jobs.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <Briefcase className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <p className="font-medium">No jobs found</p>
          <p className="mt-1 text-sm text-muted-foreground">Try a different search or check back later.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => (
            <Card key={job.id} className="overflow-hidden border hover:border-orange-200 transition-all shadow-sm">
              <CardContent className="p-6">
                <div className="flex flex-col gap-4">
                  {/* Top Row: Title, Status, and Badges */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        <h2 className="text-xl font-bold tracking-tight text-foreground">{job.title}</h2>
                        <Badge variant={job.status === "OPEN" ? "default" : "secondary"}>
                          {job.status}
                        </Badge>
                        {job.employment_type && (
                          <Badge variant="outline" className="border-orange-200 bg-orange-50/50 text-orange-800 text-xs dark:bg-orange-950/40 dark:text-orange-300">
                            {job.employment_type.replaceAll("_", " ")}
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm font-medium text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>{job.organization_name || "Organization not specified"}</span>
                        <span>·</span>
                        <span>{job.location || "Location not specified"}</span>
                        {job.compensation && (
                          <>
                            <span>·</span>
                            <span className="text-foreground font-semibold">{job.compensation}</span>
                          </>
                        )}
                      </p>
                    </div>

                    {/* Top Right: Status Badge if member applied */}
                    {!isAdmin && job.my_application_status && (
                      <Badge variant="outline" className="border-green-300 bg-green-50 text-green-700 py-1 px-2.5 text-xs dark:bg-green-950/30 dark:text-green-300">
                        Applied: {job.my_application_status.replaceAll("_", " ")}
                      </Badge>
                    )}
                  </div>

                  {/* Quick Meta Tags */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {job.experience_requirement && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2.5 py-1">
                        <Briefcase className="w-3.5 h-3.5" /> {job.experience_requirement}
                      </span>
                    )}
                    {job.application_deadline && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2.5 py-1">
                        <Calendar className="w-3.5 h-3.5" /> Apply by {new Date(job.application_deadline).toLocaleDateString()}
                      </span>
                    )}
                    {job.total_vacancies !== null && job.total_vacancies !== undefined && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2.5 py-1">
                        <Users className="w-3.5 h-3.5" /> {job.total_vacancies} {job.total_vacancies === 1 ? "vacancy" : "vacancies"}
                      </span>
                    )}
                  </div>

                  {/* Clean Truncated Summary Description Preview */}
                  <p className="text-sm text-foreground/80 line-clamp-2 leading-relaxed">
                    {job.description}
                  </p>

                  {/* Bottom Row: Admin tools on left, and View Details button on bottom right */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t">
                    {isAdmin ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          Hired:
                          <input
                            aria-label={`Hired candidates for ${job.title}`}
                            className="h-8 w-16 rounded-md border bg-background px-2 text-sm"
                            type="number"
                            min="0"
                            max={job.total_vacancies ?? undefined}
                            step="1"
                            value={hiredCounts[job.id] ?? String(job.hired_count)}
                            onChange={(event) => setHiredCounts((current) => ({ ...current, [job.id]: event.target.value }))}
                          />
                        </label>
                        <Button size="sm" variant="outline" onClick={() => void saveHiredCount(job)}>Save hiring</Button>
                        <Button size="sm" variant="outline" onClick={() => startEdit(job)}>Edit</Button>
                        <Button size="sm" variant="outline" onClick={() => void changeJobStatus(job)}>
                          {job.status === "OPEN" ? "Close" : "Reopen"}
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => void loadApplications(job.id)}>Applications</Button>
                        <Button size="sm" variant="destructive" onClick={() => void deleteJob(job)}>Delete</Button>
                      </div>
                    ) : (
                      <div className="text-xs text-muted-foreground">
                        Posted {new Date(job.created_at).toLocaleDateString()}
                      </div>
                    )}

                    {/* Bottom Right Container Action Buttons */}
                    <div className="flex items-center gap-2 ml-auto">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setViewingJob(job)}
                        className="gap-1.5"
                      >
                        <Eye className="w-3.5 h-3.5" /> View details
                      </Button>

                      {!isAdmin && !job.my_application_status && (
                        <Button size="sm" onClick={() => void startApplication(job)}>
                          Apply
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Job Details Modal */}
      {viewingJob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200"
          onClick={() => setViewingJob(null)}
        >
          <div
            className="relative w-full max-w-2xl bg-card rounded-2xl border shadow-2xl overflow-hidden my-8 animate-in zoom-in-95 duration-200 flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 p-6 border-b bg-muted/30">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <span className="inline-flex items-center rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800 dark:bg-orange-950/50 dark:text-orange-300">
                    Job Details
                  </span>
                  <Badge variant={viewingJob.status === "OPEN" ? "default" : "secondary"}>
                    {viewingJob.status}
                  </Badge>
                  {viewingJob.employment_type && (
                    <Badge variant="outline" className="text-xs">
                      {viewingJob.employment_type.replaceAll("_", " ")}
                    </Badge>
                  )}
                </div>
                <h2 className="text-2xl font-bold tracking-tight text-foreground">
                  {viewingJob.title}
                </h2>
                <p className="text-sm text-muted-foreground mt-1 flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-foreground/90">{viewingJob.organization_name || "Organization not specified"}</span>
                  <span>·</span>
                  <span>{viewingJob.location || "Location not specified"}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingJob(null)}
                className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                aria-label="Close job details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Content Body */}
            <div className="p-6 space-y-6 overflow-y-auto flex-1">
              {/* Highlights Meta Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-muted/40 border text-xs">
                <div>
                  <span className="text-muted-foreground block mb-0.5">Employment Type</span>
                  <span className="font-semibold text-foreground text-sm">
                    {viewingJob.employment_type ? viewingJob.employment_type.replaceAll("_", " ") : "Not specified"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block mb-0.5">Experience</span>
                  <span className="font-semibold text-foreground text-sm">
                    {viewingJob.experience_requirement || "Not specified"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block mb-0.5">Compensation</span>
                  <span className="font-semibold text-foreground text-sm">
                    {viewingJob.compensation || "Not disclosed"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block mb-0.5">Deadline</span>
                  <span className="font-semibold text-foreground text-sm">
                    {viewingJob.application_deadline ? new Date(viewingJob.application_deadline).toLocaleDateString() : "Rolling / Open"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block mb-0.5">Total Vacancies</span>
                  <span className="font-semibold text-foreground text-sm">
                    {viewingJob.total_vacancies !== null && viewingJob.total_vacancies !== undefined ? viewingJob.total_vacancies : "Unlimited"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block mb-0.5">Posted On</span>
                  <span className="font-semibold text-foreground text-sm">
                    {new Date(viewingJob.created_at).toLocaleDateString()}
                  </span>
                </div>
              </div>

              {/* Description */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  Job Description
                </h3>
                <p className="text-sm text-foreground/90 whitespace-pre-wrap leading-relaxed">
                  {viewingJob.description}
                </p>
              </div>

              {/* Responsibilities */}
              {viewingJob.responsibilities && (
                <div className="pt-4 border-t">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
                    Key Responsibilities
                  </h3>
                  <p className="text-sm text-foreground/90 whitespace-pre-wrap leading-relaxed">
                    {viewingJob.responsibilities}
                  </p>
                </div>
              )}

              {/* Qualifications */}
              {viewingJob.required_qualifications && (
                <div className="pt-4 border-t">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
                    Required Qualifications
                  </h3>
                  <p className="text-sm text-foreground/90 whitespace-pre-wrap leading-relaxed">
                    {viewingJob.required_qualifications}
                  </p>
                </div>
              )}

              {/* Skills */}
              {viewingJob.required_skills && (
                <div className="pt-4 border-t">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
                    Required Skills & Competencies
                  </h3>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {viewingJob.required_skills.split(",").map((skill, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center rounded-md bg-orange-50 text-orange-800 border border-orange-200/60 px-2.5 py-1 text-xs font-medium dark:bg-orange-950/40 dark:text-orange-300"
                      >
                        {skill.trim()}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between p-4 px-6 border-t bg-muted/20">
              <Button variant="outline" size="sm" onClick={() => setViewingJob(null)}>
                Close
              </Button>

              {!isAdmin ? (
                viewingJob.my_application_status ? (
                  <Badge variant="outline" className="border-green-300 bg-green-50 text-green-700 py-1.5 px-3 text-xs dark:bg-green-950/30 dark:text-green-300">
                    Applied: {viewingJob.my_application_status.replaceAll("_", " ")}
                  </Badge>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => {
                      const target = viewingJob;
                      setViewingJob(null);
                      void startApplication(target);
                    }}
                  >
                    Apply for this position
                  </Button>
                )
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const id = viewingJob.id;
                    setViewingJob(null);
                    void loadApplications(id);
                  }}
                >
                  View Applications
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      {!loading && totalPages > 1 && <div className="flex justify-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1); }}>Previous</Button><span className="self-center text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>Next</Button></div>}

      {/* Professional Job / Internship Application Modal */}
      {applicationJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200">
          <div className="relative w-full max-w-2xl bg-background rounded-xl border border-border shadow-2xl overflow-hidden my-8">
            {/* Modal Header */}
            <div className="px-6 py-5 bg-gradient-to-r from-orange-500/10 via-amber-500/10 to-transparent border-b">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800 dark:bg-orange-950/50 dark:text-orange-300">
                      Application Form
                    </span>
                    {applicationJob.employment_type && (
                      <span className="text-xs text-muted-foreground font-medium">
                        {applicationJob.employment_type.replaceAll("_", " ")}
                      </span>
                    )}
                  </div>
                  <h2 className="mt-1 text-xl font-bold tracking-tight text-foreground">
                    Apply for {applicationJob.title}
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {applicationJob.organization_name || "Organization"} · {applicationJob.location || "Location not specified"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { setApplicationJob(null); setResume(null); }}
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  aria-label="Close application dialog"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <form onSubmit={submitApplication} className="p-6 sm:p-7 space-y-6 max-h-[75vh] overflow-y-auto">
              {/* Section 1: Contact Information */}
              <div className="space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  1. Contact Information
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5 text-sm font-medium">
                    Full Name <span className="text-destructive">*</span>
                    <Input
                      required
                      maxLength={150}
                      placeholder="Your full name"
                      value={applicantForm.fullName}
                      onChange={(e) => setApplicantForm({ ...applicantForm, fullName: e.target.value })}
                    />
                  </label>
                  <label className="block space-y-1.5 text-sm font-medium">
                    Email Address <span className="text-destructive">*</span>
                    <Input
                      required
                      type="email"
                      maxLength={255}
                      placeholder="you@example.com"
                      value={applicantForm.email}
                      onChange={(e) => setApplicantForm({ ...applicantForm, email: e.target.value })}
                    />
                  </label>
                </div>
                <label className="block space-y-1.5 text-sm font-medium">
                  Contact / WhatsApp Phone Number <span className="text-destructive">*</span>
                  <Input
                    required
                    type="tel"
                    maxLength={20}
                    placeholder="10-digit mobile number"
                    value={applicantForm.phone}
                    onChange={(e) => setApplicantForm({ ...applicantForm, phone: e.target.value })}
                  />
                </label>
              </div>

              {/* Section 2: Academic Background */}
              <div className="space-y-4 pt-4 border-t">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  2. Academic & Education Background
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5 text-sm font-medium">
                    College / University / Institute <span className="text-destructive">*</span>
                    <Input
                      required
                      maxLength={255}
                      placeholder="College or university name"
                      value={applicantForm.college}
                      onChange={(e) => setApplicantForm({ ...applicantForm, college: e.target.value })}
                    />
                  </label>
                  <label className="block space-y-1.5 text-sm font-medium">
                    Degree & Branch / Qualification <span className="text-destructive">*</span>
                    <Input
                      required
                      maxLength={255}
                      placeholder="Degree / Qualification"
                      value={applicantForm.qualification}
                      onChange={(e) => setApplicantForm({ ...applicantForm, qualification: e.target.value })}
                    />
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5 text-sm font-medium">
                    Pass-out / Graduation Year <span className="text-destructive">*</span>
                    <Input
                      required
                      maxLength={50}
                      placeholder="Graduation year (YYYY)"
                      value={applicantForm.passOutYear}
                      onChange={(e) => setApplicantForm({ ...applicantForm, passOutYear: e.target.value })}
                    />
                  </label>
                  <label className="block space-y-1.5 text-sm font-medium">
                    Experience Level <span className="text-destructive">*</span>
                    <select
                      className="h-10 w-full rounded-md border bg-background px-3 text-sm font-normal"
                      value={applicantForm.experienceLevel}
                      onChange={(e) => setApplicantForm({ ...applicantForm, experienceLevel: e.target.value })}
                    >
                      <option value="Fresher / Student (Seeking Internship)">Fresher / Student (Seeking Internship)</option>
                      <option value="Entry Level (0-1 Years)">Entry Level (0-1 Years)</option>
                      <option value="Junior (1-2 Years)">Junior (1-2 Years)</option>
                      <option value="Mid-Level (2-4 Years)">Mid-Level (2-4 Years)</option>
                      <option value="Senior (4+ Years)">Senior (4+ Years)</option>
                    </select>
                  </label>
                </div>
              </div>

              {/* Section 3: Skills */}
              <div className="space-y-4 pt-4 border-t">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  3. Key Technical & Professional Skills
                </h3>
                <label className="block space-y-1.5 text-sm font-medium">
                  Skills & Competencies <span className="text-destructive">*</span>
                  <Input
                    required
                    maxLength={5000}
                    placeholder="Enter skills separated by commas"
                    value={applicantForm.skills}
                    onChange={(e) => setApplicantForm({ ...applicantForm, skills: e.target.value })}
                  />
                  <p className="text-[11px] text-muted-foreground/80 mt-1">Separate skills with commas (e.g. React, Node.js, SQL)</p>
                </label>
              </div>

              {/* Section 4: Cover Letter & Resume */}
              <div className="space-y-4 pt-4 border-t">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  4. Cover Letter & Resume
                </h3>
                <label className="block space-y-1.5 text-sm font-medium">
                  Cover Letter / Candidate Statement <span className="text-destructive">*</span>
                  <textarea
                    required
                    maxLength={10000}
                    rows={4}
                    placeholder="Introduce yourself, describe relevant coursework, and explain why you are applying..."
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm leading-relaxed"
                    value={applicantForm.coverLetter}
                    onChange={(e) => setApplicantForm({ ...applicantForm, coverLetter: e.target.value })}
                  />
                </label>

                <label className="block space-y-1.5 text-sm font-medium">
                  Resume Source <span className="text-destructive">*</span>
                  <select
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm font-normal"
                    value={applicantForm.resumeSource}
                    onChange={(event) => setApplicantForm({ ...applicantForm, resumeSource: event.target.value as "PROFILE" | "UPLOAD" | "LINK" })}
                  >
                    <option value="PROFILE">Use my saved profile resume</option>
                    <option value="UPLOAD">Upload a new resume file (PDF, DOC, DOCX - max 5 MB)</option>
                    <option value="LINK">Provide an HTTPS resume link (Drive, LinkedIn, Portfolio)</option>
                  </select>
                </label>

                {applicantForm.resumeSource === "UPLOAD" && (
                  <label className="block text-sm font-medium space-y-1.5">
                    Resume file (PDF, DOC, DOCX; max 5 MB) <span className="text-destructive">*</span>
                    <input
                      required
                      className="mt-1 block w-full text-sm file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-orange-50 file:text-orange-700 hover:file:bg-orange-100 dark:file:bg-orange-950 dark:file:text-orange-300"
                      type="file"
                      accept=".pdf,.doc,.docx"
                      onChange={(event) => setResume(event.target.files?.[0] ?? null)}
                    />
                  </label>
                )}

                {applicantForm.resumeSource === "LINK" && (
                  <label className="block space-y-1.5 text-sm font-medium">
                    HTTPS Resume Link <span className="text-destructive">*</span>
                    <Input
                      required
                      type="url"
                      pattern="https://.*"
                      placeholder="https://drive.google.com/... or portfolio link"
                      value={applicantForm.resumeLink}
                      onChange={(e) => setApplicantForm({ ...applicantForm, resumeLink: e.target.value })}
                    />
                  </label>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t">
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => { setApplicationJob(null); setResume(null); }}
                >
                  Cancel
                </Button>
                <Button disabled={saving}>
                  {saving ? "Submitting Application..." : "Submit Application"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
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
    <select aria-label="Filter applications by status" className="h-10 rounded-md border bg-background px-3 text-sm font-medium" value={status} onChange={(event) => setStatus(event.target.value)}>
      <option value="">All</option>
      <option value="SHORTLISTED">Shortlisted</option>
      <option value="REJECTED">Rejected</option>
    </select>
    <select aria-label="Sort applications" className="h-10 rounded-md border bg-background px-3 text-sm" value={sort} onChange={(event) => setSort(event.target.value)}><option value="created_at:DESC">Newest first</option><option value="created_at:ASC">Oldest first</option><option value="full_name:ASC">Applicant A–Z</option><option value="job_title:ASC">Job title A–Z</option><option value="status:ASC">Status</option></select>
  </div>;
}
