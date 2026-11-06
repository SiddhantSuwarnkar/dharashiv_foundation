"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { apiFetch, apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { verifyBackendSession } from "@/lib/supabase/auth";
import { useAppContext } from "@/context/AppContext";

interface OptionalProfile {
  college_institution?: string | null;
  course_degree?: string | null;
  branch_department?: string | null;
  class_year?: string | null;
  designation?: string | null;
  organization?: string | null;
  professional_category?: string | null;
  experience?: string | null;
  skills?: string | null;
}

interface EditableProfile {
  id: string;
  registration_category: string;
  full_name: string;
  village: string;
  taluka: string;
  district: string;
  current_city: string;
  date_of_birth: string;
  gender: string;
  whatsapp_mobile: string;
  calling_mobile: string;
  email: string;
  profile_completion_percent: number;
  profile_image_file_id: string | null;
  student_profile: OptionalProfile | null;
  professional_profile: OptionalProfile | null;
  business_profile: {
    id: string;
    category_id: string;
    category_name: string;
    business_type: string | null;
    business_name: string | null;
  } | null;
}

interface BusinessCategory {
  id: string;
  name: string;
}

const emptyOptionalProfile: OptionalProfile = {};

export function ProfileEditor({ profileHref }: { profileHref: string }) {
  const router = useRouter();
  const { authLoading, setAuthenticatedUser } = useAppContext();
  const [profile, setProfile] = useState<EditableProfile | null>(null);
  const [categories, setCategories] = useState<BusinessCategory[]>([]);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    async function load() {
      try {
        const [profileResult, categoryResult] = await Promise.all([
          apiRequest<{ data: EditableProfile | null }>("/api/profile/me"),
          apiRequest<{ data: BusinessCategory[] }>("/api/profile/business-categories"),
        ]);
        if (!active) return;
        if (!profileResult.data) {
          setProfile(null);
          return;
        }
        setProfile(profileResult.data);
        setCategories(categoryResult.data);
        if (profileResult.data.profile_image_file_id) {
          const response = await apiFetch(`/api/files/${profileResult.data.profile_image_file_id}`);
          if (!response.ok) throw new Error("Unable to load your profile image.");
          objectUrl = URL.createObjectURL(await response.blob());
          if (active) setImageUrl(objectUrl);
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load your profile.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);

  useEffect(() => () => {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
  }, [imageUrl]);

  async function refreshIdentity() {
    const { data, error: sessionError } = await getSupabaseBrowserClient().auth.getSession();
    if (sessionError) throw new Error("Profile saved, but identity refresh failed. Reload the page to see updates.");
    if (!data.session?.access_token) throw new Error("Profile saved, but your session has expired.");
    setAuthenticatedUser(await verifyBackendSession(data.session.access_token));
  }

  function updateField(key: keyof EditableProfile, value: string) {
    setProfile((current) => current ? { ...current, [key]: value } : current);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        registrationCategory: profile.registration_category,
        fullName: profile.full_name,
        village: profile.village,
        taluka: profile.taluka,
        district: profile.district,
        currentCity: profile.current_city,
        dateOfBirth: profile.date_of_birth,
        gender: profile.gender,
        whatsappMobile: profile.whatsapp_mobile,
        callingMobile: profile.calling_mobile,
        studentProfile: profile.student_profile
          ? {
              collegeInstitution: profile.student_profile.college_institution ?? "",
              courseDegree: profile.student_profile.course_degree ?? "",
              branchDepartment: profile.student_profile.branch_department ?? "",
              classYear: profile.student_profile.class_year ?? "",
            }
          : null,
        professionalProfile: profile.professional_profile
          ? {
              designation: profile.professional_profile.designation ?? "",
              organization: profile.professional_profile.organization ?? "",
              professionalCategory: profile.professional_profile.professional_category ?? "",
              experience: profile.professional_profile.experience ?? "",
              skills: profile.professional_profile.skills ?? "",
            }
          : null,
        businessProfile: profile.business_profile
          ? {
              categoryId: profile.business_profile.category_id,
              businessType: profile.business_profile.business_type ?? "",
              businessName: profile.business_profile.business_name ?? "",
            }
          : null,
      };
      const updated = await apiRequest<{ data: EditableProfile }>("/api/profile/me", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setProfile(updated.data);
      await refreshIdentity();
      setNotice("Your profile has been saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save your profile.");
    } finally {
      setSaving(false);
    }
  }

  async function handleImageChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !profile) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError("Choose a JPEG, PNG, or WebP image no larger than 5 MB.");
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const result = await apiRequest<{ data: { fileId: string } }>("/api/profile/me/profile-image", {
        method: "POST",
        body,
      });
      const response = await apiFetch(`/api/files/${result.data.fileId}`);
      if (!response.ok) throw new Error("Image uploaded, but it could not be retrieved.");
      const nextUrl = URL.createObjectURL(await response.blob());
      setImageUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return nextUrl;
      });
      setProfile({ ...profile, profile_image_file_id: result.data.fileId });
      await refreshIdentity();
      setNotice("Profile image updated.");
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Unable to upload your image.");
    }
  }

  async function handleImageDelete() {
    if (!profile?.profile_image_file_id) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/profile/me/profile-image/${profile.profile_image_file_id}`, { method: "DELETE" });
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      setImageUrl(null);
      setProfile({ ...profile, profile_image_file_id: null });
      await refreshIdentity();
      setNotice("Profile image removed.");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to remove your image.");
    }
  }

  if (authLoading || loading) {
    return <div role="status" className="mx-auto max-w-4xl animate-pulse space-y-4"><div className="h-24 rounded-xl bg-muted" /><div className="h-96 rounded-xl bg-muted" /><span className="sr-only">Loading profile editor...</span></div>;
  }

  if (error && !profile) {
    return <div role="alert" className="mx-auto max-w-3xl rounded-xl border border-destructive/30 bg-destructive/5 p-6"><h1 className="text-xl font-semibold">Unable to load your profile</h1><p className="mt-2">{error}</p></div>;
  }

  if (!profile) {
    return <div className="mx-auto max-w-3xl rounded-xl border bg-card p-6"><h1 className="text-xl font-semibold">Profile not found</h1><p className="mt-2 text-muted-foreground">Complete the required details to create your application profile.</p><Button asChild className="mt-4"><Link href="/register?complete=1">Complete profile</Link></Button></div>;
  }

  function updateOptionalProfile(key: "student_profile" | "professional_profile", field: keyof OptionalProfile, value: string) {
    setProfile((current) => current ? {
      ...current,
      [key]: { ...(current[key] ?? emptyOptionalProfile), [field]: value },
    } : current);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Edit Profile</h1>
        <p className="mt-1 text-sm text-muted-foreground">Update the information associated with your application account.</p>
      </div>
      {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}
      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader><CardTitle>Personal details</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-center gap-4">
              {imageUrl ? <Image src={imageUrl} alt="Your profile" width={80} height={80} unoptimized className="h-20 w-20 rounded-full object-cover" /> : <div className="flex h-20 w-20 items-center justify-center rounded-full bg-muted text-sm text-muted-foreground">No image</div>}
              <div className="space-y-2">
                <label className="block text-sm font-medium" htmlFor="profile-image">Profile image (JPEG, PNG, or WebP; up to 5 MB)</label>
                <input id="profile-image" type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageChange} />
                {profile.profile_image_file_id && <Button type="button" size="sm" variant="outline" onClick={handleImageDelete}>Remove image</Button>}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" value={profile.full_name} onChange={(value) => updateField("full_name", value)} required />
              <Field label="Email" value={profile.email} disabled />
              <label className="space-y-1 text-sm font-medium">Registration category<select className="flex h-10 w-full rounded-xl border border-border bg-card px-3 text-sm" required value={profile.registration_category} onChange={(event) => updateField("registration_category", event.target.value)}>{["business", "student", "professional", "government", "freelancer", "other"].map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
              <Field label="Date of birth" type="date" value={profile.date_of_birth} onChange={(value) => updateField("date_of_birth", value)} required />
              <Field label="Gender" value={profile.gender} onChange={(value) => updateField("gender", value)} required />
              <Field label="WhatsApp mobile" value={profile.whatsapp_mobile} onChange={(value) => updateField("whatsapp_mobile", value)} required />
              <Field label="Calling mobile" value={profile.calling_mobile} onChange={(value) => updateField("calling_mobile", value)} required />
              <Field label="Village" value={profile.village} onChange={(value) => updateField("village", value)} required />
              <Field label="Taluka" value={profile.taluka} onChange={(value) => updateField("taluka", value)} required />
              <Field label="District" value={profile.district} onChange={(value) => updateField("district", value)} required />
              <Field label="Current city" value={profile.current_city} onChange={(value) => updateField("current_city", value)} required />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Optional student details</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <OptionalField label="College / institution" value={profile.student_profile?.college_institution ?? ""} onChange={(value) => updateOptionalProfile("student_profile", "college_institution", value)} />
            <OptionalField label="Course / degree" value={profile.student_profile?.course_degree ?? ""} onChange={(value) => updateOptionalProfile("student_profile", "course_degree", value)} />
            <OptionalField label="Branch / department" value={profile.student_profile?.branch_department ?? ""} onChange={(value) => updateOptionalProfile("student_profile", "branch_department", value)} />
            <OptionalField label="Class / year" value={profile.student_profile?.class_year ?? ""} onChange={(value) => updateOptionalProfile("student_profile", "class_year", value)} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Optional professional details</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <OptionalField label="Designation" value={profile.professional_profile?.designation ?? ""} onChange={(value) => updateOptionalProfile("professional_profile", "designation", value)} />
            <OptionalField label="Organization" value={profile.professional_profile?.organization ?? ""} onChange={(value) => updateOptionalProfile("professional_profile", "organization", value)} />
            <OptionalField label="Professional category" value={profile.professional_profile?.professional_category ?? ""} onChange={(value) => updateOptionalProfile("professional_profile", "professional_category", value)} />
            <OptionalField label="Experience" value={profile.professional_profile?.experience ?? ""} onChange={(value) => updateOptionalProfile("professional_profile", "experience", value)} />
            <OptionalField label="Skills" value={profile.professional_profile?.skills ?? ""} onChange={(value) => updateOptionalProfile("professional_profile", "skills", value)} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Optional business details</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium">
              Business category
              <select className="flex h-10 w-full rounded-xl border border-border bg-card px-3 text-sm" value={profile.business_profile?.category_id ?? ""} onChange={(event) => {
                const category = categories.find((item) => item.id === event.target.value);
                setProfile((current) => current ? {
                  ...current,
                  business_profile: event.target.value
                    ? { id: current.business_profile?.id ?? "", category_id: event.target.value, category_name: category?.name ?? "", business_type: current.business_profile?.business_type ?? "", business_name: current.business_profile?.business_name ?? "" }
                    : null,
                } : current);
              }}>
                <option value="">No business profile</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
            <OptionalField label="Business type" value={profile.business_profile?.business_type ?? ""} onChange={(value) => setProfile((current) => current?.business_profile ? { ...current, business_profile: { ...current.business_profile, business_type: value } } : current)} />
            <OptionalField label="Business name" value={profile.business_profile?.business_name ?? ""} onChange={(value) => setProfile((current) => current?.business_profile ? { ...current, business_profile: { ...current.business_profile, business_name: value } } : current)} />
          </CardContent>
        </Card>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={() => router.push(profileHref)}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save profile"}</Button>
        </div>
      </form>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required = false,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange?: (value: string) => void;
  type?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  return <label className="space-y-1 text-sm font-medium">{label}<input className="flex h-10 w-full rounded-xl border border-border bg-card px-3 text-sm disabled:bg-muted" type={type} value={value ?? ""} onChange={(event) => onChange?.(event.target.value)} required={required} disabled={disabled} /></label>;
}

function OptionalField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <Field label={label} value={value} onChange={onChange} />;
}
