type ApplicationRole = "SYSTEM_ADMIN" | "GENERAL_MEMBER";
type ApplicationStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED";

interface ApplicationBusinessProfile {
  id: string;
  category_id: string;
  category_name: string;
  business_type: string | null;
  business_name: string | null;
}

export interface ApplicationProfile {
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
  profile_image_file_id?: string | null;
  created_at: string;
  updated_at: string;
  business_profile: ApplicationBusinessProfile | null;
}

export interface BackendAuthUser {
  id: string;
  supabaseUserId: string;
  email: string | null;
  userId: string | null;
  role: ApplicationRole | null;
  status: ApplicationStatus | null;
  applicationUser: {
    id: string;
    supabase_uid: string;
    role: ApplicationRole;
    status: ApplicationStatus;
  } | null;
  profile: ApplicationProfile | null;
  profileCompletionRequired: boolean;
}

export interface RegistrationCompletion {
  userId: string;
  supabaseUserId: string;
  role: ApplicationRole;
  status: ApplicationStatus;
  profile: Record<string, unknown>;
}

export function getSafePostAuthRedirectPath(path: string | null, origin: string) {
  if (!path) return "/member";

  try {
    const destination = new URL(path, origin);
    const isMemberPath =
      destination.pathname === "/member" || destination.pathname.startsWith("/member/");
    const isAdminPath =
      destination.pathname === "/admin" || destination.pathname.startsWith("/admin/");
    const isRegisterPath = destination.pathname === "/register";
    const isPasswordResetPath = destination.pathname === "/reset-password";
    if (
      destination.origin !== origin ||
      (!isMemberPath && !isAdminPath && !isRegisterPath && !isPasswordResetPath)
    ) {
      return "/member";
    }
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return "/member";
  }
}

export function getRoleDashboardRedirect(
  role: ApplicationRole,
  requestedPath: string | null,
  origin: string
) {
  const dashboardPath = role === "SYSTEM_ADMIN" ? "/admin" : "/member";
  const safePath = getSafePostAuthRedirectPath(requestedPath, origin);
  return safePath === dashboardPath || safePath.startsWith(`${dashboardPath}/`)
    ? safePath
    : dashboardPath;
}

const inflightSessionVerifications = new Map<string, Promise<BackendAuthUser>>();

export function verifyBackendSession(accessToken: string): Promise<BackendAuthUser> {
  const existing = inflightSessionVerifications.get(accessToken);
  if (existing) return existing;
  const promise = fetchBackendSession(accessToken).finally(() => {
    inflightSessionVerifications.delete(accessToken);
  });
  inflightSessionVerifications.set(accessToken, promise);
  return promise;
}

async function fetchBackendSession(accessToken: string): Promise<BackendAuthUser> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
  const response = await fetch(`${apiUrl}/api/auth/me`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message = getBackendErrorMessage(
      result,
      "Unable to verify your account with the backend."
    );
    throw new Error(message);
  }

  if (!isObject(result) || typeof result.id !== "string") {
    throw new Error("The backend returned an invalid authentication response.");
  }

  if (
    !("email" in result) ||
    (typeof result.email !== "string" && result.email !== null) ||
    !("userId" in result) ||
    (typeof result.userId !== "string" && result.userId !== null) ||
    !("role" in result) ||
    (result.role !== null &&
      result.role !== "SYSTEM_ADMIN" &&
      result.role !== "GENERAL_MEMBER") ||
    !("status" in result) ||
    (result.status !== null && !isApplicationStatus(result.status)) ||
    !("applicationUser" in result) ||
    !("profile" in result) ||
    !("profileCompletionRequired" in result) ||
    typeof result.profileCompletionRequired !== "boolean"
  ) {
    throw new Error("The backend returned an invalid authentication response.");
  }

  const applicationUser = result.applicationUser;
  let parsedApplicationUser: BackendAuthUser["applicationUser"] = null;
  if (
    applicationUser !== null
  ) {
    if (
      !isObject(applicationUser) ||
      typeof applicationUser.id !== "string" ||
      typeof applicationUser.supabase_uid !== "string" ||
      (applicationUser.role !== "SYSTEM_ADMIN" &&
        applicationUser.role !== "GENERAL_MEMBER") ||
      !isApplicationStatus(applicationUser.status)
    ) {
      throw new Error("The backend returned an invalid application account.");
    }

    parsedApplicationUser = {
      id: applicationUser.id,
      supabase_uid: applicationUser.supabase_uid,
      role: applicationUser.role,
      status: applicationUser.status,
    };
  }

  const profile = result.profile;
  let parsedProfile: ApplicationProfile | null = null;
  if (profile !== null) {
    if (
      !isObject(profile) ||
      typeof profile.id !== "string" ||
      typeof profile.registration_category !== "string" ||
      typeof profile.full_name !== "string" ||
      typeof profile.village !== "string" ||
      typeof profile.taluka !== "string" ||
      typeof profile.district !== "string" ||
      typeof profile.current_city !== "string" ||
      typeof profile.date_of_birth !== "string" ||
      typeof profile.gender !== "string" ||
      typeof profile.whatsapp_mobile !== "string" ||
      typeof profile.calling_mobile !== "string" ||
      typeof profile.email !== "string" ||
      typeof profile.profile_completion_percent !== "number" ||
      typeof profile.created_at !== "string" ||
      typeof profile.updated_at !== "string"
    ) {
      throw new Error("The backend returned an invalid application profile.");
    }

    const businessProfile = profile.business_profile;
    if (!isApplicationBusinessProfile(businessProfile)) {
      throw new Error("The backend returned an invalid business profile.");
    }

    parsedProfile = {
      id: profile.id,
      registration_category: profile.registration_category,
      full_name: profile.full_name,
      village: profile.village,
      taluka: profile.taluka,
      district: profile.district,
      current_city: profile.current_city,
      date_of_birth: profile.date_of_birth,
      gender: profile.gender,
      whatsapp_mobile: profile.whatsapp_mobile,
      calling_mobile: profile.calling_mobile,
      email: profile.email,
      profile_completion_percent: profile.profile_completion_percent,
      profile_image_file_id:
        typeof profile.profile_image_file_id === "string"
          ? profile.profile_image_file_id
          : null,
      created_at: profile.created_at,
      updated_at: profile.updated_at,
      business_profile: businessProfile,
    };
  }

  if (
    typeof result.supabaseUserId !== "string" ||
    result.supabaseUserId !== result.id
  ) {
    throw new Error("The backend returned inconsistent Supabase user information.");
  }
  if (
    result.userId !== (parsedApplicationUser?.id ?? null) ||
    result.role !== (parsedApplicationUser?.role ?? null) ||
    result.status !== (parsedApplicationUser?.status ?? null)
  ) {
    throw new Error("The backend returned inconsistent application account information.");
  }

  return {
    id: result.id,
    supabaseUserId: result.supabaseUserId,
    email: result.email,
    userId: result.userId,
    role: result.role,
    status: result.status,
    applicationUser: parsedApplicationUser,
    profile: parsedProfile,
    profileCompletionRequired: result.profileCompletionRequired,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isApplicationBusinessProfile(
  value: unknown
): value is ApplicationBusinessProfile | null {
  return (
    value === null ||
    (isObject(value) &&
      typeof value.id === "string" &&
      typeof value.category_id === "string" &&
      typeof value.category_name === "string" &&
      (typeof value.business_type === "string" || value.business_type === null) &&
      (typeof value.business_name === "string" || value.business_name === null))
  );
}

export async function completeBackendRegistration(
  accessToken: string,
  profile: Record<string, unknown>
): Promise<RegistrationCompletion> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
  const response = await fetch(`${apiUrl}/api/auth/complete-registration`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(profile),
    cache: "no-store",
  });

  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = getBackendErrorMessage(
      result,
      "Unable to complete community registration."
    );
    const error = new Error(message) as Error & { code?: string; status?: number };
    if (isObject(result)) {
      const errorBody = isObject(result.error) ? result.error : result;
      if (typeof errorBody.code === "string") error.code = errorBody.code;
    }
    error.status = response.status;
    throw error;
  }

  if (
    !isObject(result) ||
    typeof result.userId !== "string" ||
    typeof result.supabaseUserId !== "string" ||
    (result.role !== "SYSTEM_ADMIN" && result.role !== "GENERAL_MEMBER") ||
    !isApplicationStatus(result.status) ||
    !isObject(result.profile)
  ) {
    throw new Error("The backend returned an invalid registration response.");
  }

  return {
    userId: result.userId,
    supabaseUserId: result.supabaseUserId,
    role: result.role,
    status: result.status,
    profile: result.profile,
  };
}

export async function verifyCurrentPassword(accessToken: string, currentPassword: string): Promise<void> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
  const response = await fetch(`${apiUrl}/api/auth/verify-password`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ currentPassword }),
    cache: "no-store",
  });

  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(getBackendErrorMessage(result, "Current password is incorrect."));
  }
}

export async function changeAccountPassword(
  accessToken: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
  const response = await fetch(`${apiUrl}/api/auth/change-password`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ currentPassword, newPassword }),
    cache: "no-store",
  });

  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(getBackendErrorMessage(result, "Unable to update your password."));
  }
}

function getBackendErrorMessage(value: unknown, fallback: string) {
  if (!isObject(value)) return fallback;
  const errorBody = isObject(value.error) ? value.error : value;
  return typeof errorBody.message === "string"
    ? errorBody.message
    : typeof value.error === "string"
      ? value.error
      : fallback;
}

function isApplicationStatus(value: unknown): value is ApplicationStatus {
  return (
    value === "PENDING" ||
    value === "ACTIVE" ||
    value === "SUSPENDED" ||
    value === "REJECTED"
  );
}

export function getAuthErrorMessage(error: unknown) {
  const authError =
    error instanceof Error
      ? error as Error & { code?: string }
      : { code: undefined, message: "Authentication failed. Please try again." };

  if (authError.code === "invalid_credentials") {
    return "Incorrect email or password.";
  }

  if (authError.code === "email_not_confirmed") {
    return "Please verify your email address before signing in.";
  }

  if (authError.code === "user_already_exists") {
    return "An account with this email already exists. Please sign in instead.";
  }

  if (authError.code === "email_exists") {
    return "An account with this email already exists. Please sign in instead.";
  }

  if (authError.code === "weak_password") {
    return "Choose a stronger password and try again.";
  }

  if (
    authError.code === "over_email_send_rate_limit" ||
    authError.code === "over_request_rate_limit"
  ) {
    return "Too many attempts. Please wait a while and try again.";
  }

  return authError.message || "Authentication failed. Please try again.";
}
