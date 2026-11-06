"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import {
  Calendar,
  Hash,
  Mail,
  MapPin,
  Phone,
  UserRound,
} from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import type { ApplicationProfile } from "@/lib/supabase/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { ProfileCompletionAvatar } from "@/components/ui/ProfileCompletionAvatar";
import { apiFetch } from "@/lib/api";

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

function ProfileField({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start space-x-4 min-w-0">
      <div className="p-2 border rounded-full text-muted-foreground shrink-0">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">
          {label}
        </p>
        <p className="font-medium break-words">{value || "Not provided"}</p>
      </div>
    </div>
  );
}

export function ApplicationProfileView({ editHref }: { editHref: string }) {
  const {
    currentUser,
    applicationProfile,
    authLoading,
    authError,
    profileCompletionRequired,
  } = useAppContext();
  const [profileImage, setProfileImage] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let imageUrl: string | null = null;
    const fileId = applicationProfile?.profile_image_file_id;
    if (!fileId) return;
    apiFetch(`/api/files/${fileId}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load your profile image.");
        imageUrl = URL.createObjectURL(await response.blob());
        if (active) {
          setProfileImage(imageUrl);
          setImageError(null);
        } else {
          URL.revokeObjectURL(imageUrl);
        }
      })
      .catch((error: unknown) => {
        if (active) setImageError(error instanceof Error ? error.message : "Unable to load your profile image.");
      });
    return () => {
      active = false;
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [applicationProfile?.profile_image_file_id]);

  if (authLoading) {
    return (
      <div role="status" className="max-w-6xl mx-auto animate-pulse space-y-6">
        <div className="h-48 rounded-2xl bg-muted" />
        <div className="h-64 rounded-2xl bg-muted" />
        <span className="sr-only">Loading your profile...</span>
      </div>
    );
  }

  if (authError) {
    return (
      <div role="alert" className="max-w-3xl mx-auto rounded-xl border border-destructive/30 bg-destructive/5 p-6">
        <h1 className="text-xl font-semibold">Unable to load your profile</h1>
        <p className="mt-2 text-muted-foreground">{authError}</p>
      </div>
    );
  }

  if (profileCompletionRequired || !applicationProfile) {
    return (
      <div role="status" className="max-w-3xl mx-auto rounded-xl border bg-card p-6">
        <h1 className="text-xl font-semibold">Complete your profile</h1>
        <p className="mt-2 text-muted-foreground">
          Your application profile is not available yet. Complete the required
          details to continue.
        </p>
        <Button asChild className="mt-4">
          <Link href="/register?complete=1">Complete profile</Link>
        </Button>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div role="alert" className="max-w-3xl mx-auto rounded-xl border bg-card p-6">
        <h1 className="text-xl font-semibold">Sign in to view your profile</h1>
        <Button asChild className="mt-4">
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    );
  }

  const profile: ApplicationProfile = applicationProfile;

  return (
    <div className="max-w-6xl mx-auto animate-in fade-in duration-500 pb-12">
      <Card className="overflow-hidden border-border shadow-sm mb-6 rounded-2xl">
        {imageError && <p role="status" className="sr-only">{imageError}</p>}
        <div className="h-40 bg-orange-50 w-full relative">
          <div className="absolute -bottom-16 left-8">
            <div className="bg-background rounded-full inline-flex p-1 shadow-sm border border-border">
              <ProfileCompletionAvatar
                profile={{
                  name: profile.full_name,
                  profile_completion_percent: profile.profile_completion_percent,
                  profileImage: applicationProfile?.profile_image_file_id
                    ? profileImage ?? undefined
                    : undefined,
                }}
                size={140}
                strokeWidth={6}
                ringColorClass="text-primary"
              />
            </div>
          </div>
        </div>

        <CardContent className="p-8 pt-20 bg-background">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
            <div>
              <div className="flex items-center flex-wrap gap-3">
                <h1 className="text-3xl font-bold text-foreground">
                  {profile.full_name}
                </h1>
                <Badge variant="outline" className="font-normal">
                  {currentUser.applicationRole === "SYSTEM_ADMIN"
                    ? "System Admin"
                    : "General Member"}
                </Badge>
              </div>
              <div className="flex items-center text-sm text-muted-foreground mt-2">
                <UserRound className="h-4 w-4 mr-1.5" />
                {profile.registration_category}
              </div>
            </div>
            <Button asChild className="px-8 rounded-full">
              <Link href={editHref}>Edit Profile</Link>
            </Button>
          </div>

          <div className="mt-10 border-t pt-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-y-8 gap-x-4">
              <ProfileField
                icon={<Mail className="h-5 w-5" />}
                label="Email address"
                value={profile.email}
              />
              <ProfileField
                icon={<Phone className="h-5 w-5" />}
                label="WhatsApp mobile"
                value={profile.whatsapp_mobile}
              />
              <ProfileField
                icon={<Phone className="h-5 w-5" />}
                label="Calling mobile"
                value={profile.calling_mobile}
              />
              <ProfileField
                icon={<Hash className="h-5 w-5" />}
                label="Local member ID"
                value={profile.id}
              />
              <ProfileField
                icon={<Calendar className="h-5 w-5" />}
                label="Date of birth"
                value={formatDate(profile.date_of_birth)}
              />
              <ProfileField
                icon={<UserRound className="h-5 w-5" />}
                label="Gender"
                value={profile.gender}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="bg-card text-card-foreground border border-border shadow-sm mb-6 rounded-2xl">
        <CardContent className="p-6">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex-1 space-y-2 w-full">
              <h2 className="text-xl font-bold">
                Profile {profile.profile_completion_percent}% Complete
              </h2>
              <div
                role="progressbar"
                aria-valuenow={profile.profile_completion_percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Profile completion"
                className="h-2 w-full bg-muted rounded-full overflow-hidden"
              >
                <div
                  className="h-full bg-primary rounded-full transition-all duration-500"
                  style={{ width: `${profile.profile_completion_percent}%` }}
                />
              </div>
            </div>
            <Button className="shrink-0" asChild>
              <Link href={editHref}>Edit Profile</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="border-none shadow-sm">
          <CardContent className="p-6">
            <h2 className="font-semibold mb-4 text-lg border-b pb-2">
              Personal details
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <ProfileField
                icon={<MapPin className="h-5 w-5" />}
                label="Village"
                value={profile.village}
              />
              <ProfileField
                icon={<MapPin className="h-5 w-5" />}
                label="Taluka"
                value={profile.taluka}
              />
              <ProfileField
                icon={<MapPin className="h-5 w-5" />}
                label="District"
                value={profile.district}
              />
              <ProfileField
                icon={<MapPin className="h-5 w-5" />}
                label="Current city"
                value={profile.current_city}
              />
            </div>
          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-primary/5">
          <CardContent className="p-6">
            <h2 className="font-semibold text-lg text-primary mb-4">
              Application account
            </h2>
            <dl className="space-y-4 text-sm">
              <div>
                <dt className="text-muted-foreground">Application role</dt>
                <dd className="font-medium">
                  {currentUser.applicationRole === "SYSTEM_ADMIN"
                    ? "SYSTEM_ADMIN"
                    : "GENERAL_MEMBER"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Account status</dt>
                <dd className="font-medium">{currentUser.accountStatus}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Application user ID</dt>
                <dd className="font-medium break-all">{currentUser.id}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Supabase user ID</dt>
                <dd className="font-medium break-all">
                  {currentUser.supabaseUid ?? "Unavailable"}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
