"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Briefcase, GraduationCap, Building2, Landmark, UserCircle, User, Loader2, LogOut } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { useAppContext } from "@/context/AppContext";
import {
  completeBackendRegistration,
  getAuthErrorMessage,
  verifyBackendSession,
} from "@/lib/supabase/auth";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const defaultBusinessCategories = [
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
  "Other",
];

const registrationCategories = [
  { id: "business", label: "Business / Entrepreneur", icon: <Briefcase className="w-6 h-6" /> },
  { id: "student", label: "Student", icon: <GraduationCap className="w-6 h-6" /> },
  { id: "professional", label: "Service / Salaried Professional", icon: <Building2 className="w-6 h-6" /> },
  { id: "government", label: "Government Service", icon: <Landmark className="w-6 h-6" /> },
  { id: "freelancer", label: "Self-Employed / Freelancer", icon: <UserCircle className="w-6 h-6" /> },
  { id: "other", label: "Other", icon: <User className="w-6 h-6" /> },
] as const;

type RegistrationCategory = (typeof registrationCategories)[number]["id"];

export default function RegisterPage() {
  const router = useRouter();
  const { setAuthenticatedUser } = useAppContext();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [businessCategories, setBusinessCategories] = useState<{ id: string; name: string }[]>(
    defaultBusinessCategories.map((name) => ({ id: name, name }))
  );
  const [businessCategoriesError, setBusinessCategoriesError] = useState<string | null>(null);
  const [hasAuthenticatedSession, setHasAuthenticatedSession] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [formData, setFormData] = useState({
    name: "", gaon: "", taluka: "", district: "", currentCity: "",
    dob: "", gender: "", whatsappMobile: "", callingMobile: "", email: "",
    password: "", confirmPassword: "",
    registrationCategory: "" as RegistrationCategory | "",
    businessCategory: "", businessType: "",
  });

  useEffect(() => {
    let active = true;

    const initializeRegistration = async () => {
      try {
        const supabase = getSupabaseBrowserClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session) return;

        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!active || !user) return;

        setHasAuthenticatedSession(true);
        const metadata = user.user_metadata ?? {};
        const category = registrationCategories.some(
          (item) => item.id === metadata.registrationCategory
        )
          ? (metadata.registrationCategory as RegistrationCategory)
          : "";

        try {
          const verified = await verifyBackendSession(session.access_token);
          if (!active) return;
          if (verified.applicationUser && !verified.profileCompletionRequired) {
            if (verified.applicationUser.status === "ACTIVE") {
              setAuthenticatedUser(verified);
              router.replace(verified.applicationUser.role === "SYSTEM_ADMIN" ? "/admin" : "/member");
              return;
            }
          }
        } catch {
          // Allow user to proceed with completing profile or switch accounts below
        }

        setFormData((previous) => ({
          ...previous,
          name: typeof metadata.fullName === "string"
            ? metadata.fullName
            : typeof metadata.full_name === "string"
              ? metadata.full_name
              : typeof metadata.name === "string"
                ? metadata.name
                : previous.name,
          gaon: typeof metadata.village === "string" ? metadata.village : previous.gaon,
          taluka: typeof metadata.taluka === "string" ? metadata.taluka : previous.taluka,
          district: typeof metadata.district === "string" ? metadata.district : previous.district,
          currentCity: typeof metadata.currentCity === "string" ? metadata.currentCity : previous.currentCity,
          dob: typeof metadata.dateOfBirth === "string" ? metadata.dateOfBirth : previous.dob,
          gender: typeof metadata.gender === "string" ? metadata.gender : previous.gender,
          whatsappMobile: typeof metadata.whatsappMobile === "string" ? metadata.whatsappMobile : previous.whatsappMobile,
          callingMobile: typeof metadata.callingMobile === "string" ? metadata.callingMobile : previous.callingMobile,
          email: user.email ?? previous.email,
          registrationCategory: category || previous.registrationCategory,
          businessCategory: typeof metadata.businessCategory === "string" ? metadata.businessCategory : previous.businessCategory,
          businessType: typeof metadata.businessType === "string" ? metadata.businessType : previous.businessType,
        }));
      } catch {
        if (new URLSearchParams(window.location.search).get("complete") === "1") {
          setError("Your sign-in session could not be loaded. Please sign in again.");
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    };

    void initializeRegistration();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15_000);
    const apiUrl = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000").replace(/\/$/, "");
    const headers: Record<string, string> = {};
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      headers["X-Request-ID"] = crypto.randomUUID();
    }
    fetch(`${apiUrl}/api/auth/business-categories`, {
      cache: "no-store",
      headers,
      signal: controller.signal,
    })
      .then(async (response) => {
        const result: unknown = await response.json().catch(() => null);
        if (!response.ok || !result || typeof result !== "object" || !("data" in result) || !Array.isArray(result.data)) {
          throw new Error("Business categories are temporarily unavailable.");
        }
        return result.data.filter(
          (category): category is { id: string; name: string } =>
            typeof category === "object" && category !== null &&
            "id" in category && typeof category.id === "string" &&
            "name" in category && typeof category.name === "string"
        );
      })
      .then((categories) => {
        if (active) setBusinessCategories(categories);
      })
      .catch(() => {
        if (active) setBusinessCategoriesError("Business categories could not be loaded. Please try again later.");
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
      });
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, []);

  useEffect(() => {
    const reason = new URLSearchParams(window.location.search).get("reason");
    const message =
      reason === "verification"
        ? "Verify your email address before completing community registration."
        : reason === "profile"
          ? "Please complete all required personal details before continuing."
          : reason === "retry"
            ? "Your profile could not be saved. Review your details and try again."
            : null;
    if (message) {
      const timeout = window.setTimeout(() => setError(message), 0);
      return () => window.clearTimeout(timeout);
    }
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleRegistrationCategorySelect = (registrationCategory: RegistrationCategory) => {
    setFormData({ ...formData, registrationCategory });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!formData.registrationCategory) {
      setError("Please select what best describes you.");
      return;
    }

    if (formData.registrationCategory === "business" && !formData.businessCategory) {
      setError("Please select a Business Category.");
      return;
    }

    if (!hasAuthenticatedSession && formData.password !== formData.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (!termsAccepted) {
      setError("Please accept the Terms of Service and Privacy Policy to continue.");
      return;
    }

    setIsLoading(true);

    try {
      const registrationData = {
        fullName: formData.name.trim(),
        village: formData.gaon.trim(),
        taluka: formData.taluka.trim(),
        district: formData.district.trim(),
        currentCity: formData.currentCity.trim(),
        dateOfBirth: formData.dob,
        gender: formData.gender,
        whatsappMobile: formData.whatsappMobile.trim(),
        callingMobile: formData.callingMobile.trim(),
        registrationCategory: formData.registrationCategory,
        businessCategory: formData.businessCategory.trim(),
        businessType: formData.businessType.trim(),
        termsAccepted,
      };

      const supabase = getSupabaseBrowserClient();
      if (hasAuthenticatedSession) {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session) {
          throw new Error("Your sign-in session expired. Please sign in again.");
        }

        await completeBackendRegistration(session.access_token, registrationData);
        const verifiedUser = await verifyBackendSession(session.access_token);
        setAuthenticatedUser(verifiedUser);
        router.replace(
          verifiedUser.applicationUser?.role === "SYSTEM_ADMIN" ? "/admin" : "/member"
        );
        return;
      }

      const callbackUrl = new URL("/auth/callback?next=/member", window.location.origin);
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: formData.email.trim(),
        password: formData.password,
        options: {
          emailRedirectTo: callbackUrl.toString(),
          data: registrationData,
        },
      });

      if (signUpError) throw signUpError;
      if (data.user?.identities?.length === 0) {
        throw new Error("An account with this email already exists. Please sign in instead.");
      }

      if (data.session) {
        await completeBackendRegistration(data.session.access_token, registrationData);
        const verifiedUser = await verifyBackendSession(data.session.access_token);
        setAuthenticatedUser(verifiedUser);
        router.replace(
          verifiedUser.applicationUser?.role === "SYSTEM_ADMIN" ? "/admin" : "/member"
        );
        return;
      }

      setSuccess(
        "Check your email and follow the verification link to finish creating your community profile. Your application account will be created after verification."
      );
      setIsLoading(false);
    } catch (authError) {
      setError(getAuthErrorMessage(authError));
      setIsLoading(false);
    }
  };

  const handleSwitchAccount = async () => {
    setError(null);
    setSuccess(null);
    setIsLoading(true);
    try {
      await getSupabaseBrowserClient().auth.signOut();
      setHasAuthenticatedSession(false);
      setFormData((previous) => ({
        ...previous,
        email: "",
        password: "",
        confirmPassword: "",
      }));
      router.replace("/register");
    } catch {
      setError("Could not sign out of the current session. Clear cookies or try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setError(null);
    setSuccess(null);
    setIsLoading(true);

    try {
      const callbackUrl = new URL("/auth/callback?next=/member", window.location.origin);
      const { error: oauthError } = await getSupabaseBrowserClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callbackUrl.toString() },
      });

      if (oauthError) throw oauthError;
    } catch (authError) {
      setError(getAuthErrorMessage(authError));
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7] py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-10">
          <Link href="/" className="inline-block">
            <img src="/logo.png" alt="Dharashiv Foundation Logo" className="h-16 w-16 mx-auto object-contain rounded-full shadow-md border-2 border-white" />
          </Link>
          <h2 className="mt-6 text-3xl font-bold tracking-tight text-foreground">
            Create Your Foundation Account
          </h2>
          <p className="mt-2 text-muted-foreground">
            Join the Dharashiv Foundation community
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-8">
          {hasAuthenticatedSession && !checkingSession && (
            <div className="p-4 text-sm bg-blue-50 border border-blue-200 rounded-lg shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-blue-950">
                <p className="font-semibold">Signed in as {formData.email}</p>
                <p className="text-xs text-blue-800 mt-0.5">
                  Complete your details below to finish setting up your profile, or switch accounts to register manually with another email.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isLoading}
                onClick={handleSwitchAccount}
                className="shrink-0 bg-white border-blue-300 text-blue-950 hover:bg-blue-100"
              >
                <LogOut className="w-3.5 h-3.5 mr-1.5" />
                Switch Account
              </Button>
            </div>
          )}
          {error && (
            <div className="p-4 text-sm font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg shadow-sm">
              {error}
            </div>
          )}
          {success && (
            <div role="status" className="p-4 text-sm font-medium text-green-700 bg-green-50 border border-green-200 rounded-lg shadow-sm">
              {success}
            </div>
          )}

          {/* Section 1: Personal Details */}
          <Card className="shadow-md border-border/50">
            <CardHeader className="bg-white rounded-t-xl border-b pb-4">
              <CardTitle className="text-xl text-foreground">Personal Details</CardTitle>
            </CardHeader>
            <CardContent className="pt-6 bg-white rounded-b-xl grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-2 md:col-span-2">
                <label className="text-sm font-medium text-foreground">Name <span className="text-red-500">*</span></label>
                <Input name="name" value={formData.name} onChange={handleChange} required placeholder="Full Name" className="bg-white border-gray-300 focus-visible:ring-primary" />
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Gaon / Village <span className="text-red-500">*</span></label>
                <Input name="gaon" value={formData.gaon} onChange={handleChange} required placeholder="Your Village" className="bg-white border-gray-300 focus-visible:ring-primary" />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Taluka <span className="text-red-500">*</span></label>
                <Input name="taluka" value={formData.taluka} onChange={handleChange} required placeholder="Your Taluka" className="bg-white border-gray-300 focus-visible:ring-primary" />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">District <span className="text-red-500">*</span></label>
                <Input name="district" value={formData.district} onChange={handleChange} required placeholder="e.g. Dharashiv" className="bg-white border-gray-300 focus-visible:ring-primary" />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Current City <span className="text-red-500">*</span></label>
                <Input name="currentCity" value={formData.currentCity} onChange={handleChange} required placeholder="Where do you live now?" className="bg-white border-gray-300 focus-visible:ring-primary" />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Date of Birth <span className="text-red-500">*</span></label>
                <Input type="date" name="dob" value={formData.dob} onChange={handleChange} required className="bg-white border-gray-300 focus-visible:ring-primary" />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Gender <span className="text-red-500">*</span></label>
                <select name="gender" value={formData.gender} onChange={handleChange} required className="flex h-10 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                  <option value="">Select Gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">WhatsApp Mobile Number <span className="text-red-500">*</span></label>
                <Input type="tel" name="whatsappMobile" value={formData.whatsappMobile} onChange={handleChange} required placeholder="10-digit number" className="bg-white border-gray-300 focus-visible:ring-primary" />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Calling Mobile Number <span className="text-red-500">*</span></label>
                <Input type="tel" name="callingMobile" value={formData.callingMobile} onChange={handleChange} required placeholder="10-digit number" className="bg-white border-gray-300 focus-visible:ring-primary" />
              </div>

              <div className="space-y-2 md:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-sm font-medium text-foreground">Email Address <span className="text-red-500">*</span></label>
                  {hasAuthenticatedSession && (
                    <button
                      type="button"
                      onClick={handleSwitchAccount}
                      disabled={isLoading}
                      className="text-xs font-medium text-primary hover:underline cursor-pointer"
                    >
                      Use a different email
                    </button>
                  )}
                </div>
                <Input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  required
                  readOnly={hasAuthenticatedSession}
                  placeholder="name@example.com"
                  className={hasAuthenticatedSession ? "bg-zinc-100 text-zinc-600 border-gray-300 cursor-not-allowed" : "bg-white border-gray-300 focus-visible:ring-primary"}
                />
                {hasAuthenticatedSession && (
                  <p className="text-xs text-muted-foreground">
                    Locked to your active Google/sign-in session. Click &ldquo;Use a different email&rdquo; to register manually with another email.
                  </p>
                )}
              </div>

              {!hasAuthenticatedSession && !checkingSession && (
                <>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">Password <span className="text-red-500">*</span></label>
                    <Input type="password" name="password" value={formData.password} onChange={handleChange} required autoComplete="new-password" className="bg-white border-gray-300 focus-visible:ring-primary" />
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">Confirm Password <span className="text-red-500">*</span></label>
                    <Input type="password" name="confirmPassword" value={formData.confirmPassword} onChange={handleChange} required autoComplete="new-password" className="bg-white border-gray-300 focus-visible:ring-primary" />
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Section 2: Registration category */}
          <Card className="shadow-md border-border/50 overflow-hidden">
            <CardHeader className="bg-white border-b pb-4">
              <CardTitle className="text-xl text-foreground">What best describes you?</CardTitle>
            </CardHeader>
            <CardContent className="pt-6 bg-white grid grid-cols-1 sm:grid-cols-2 gap-4">
              {registrationCategories.map((r) => {
                const isSelected = formData.registrationCategory === r.id;
                return (
                  <div 
                    key={r.id}
                    onClick={() => handleRegistrationCategorySelect(r.id)}
                    className={`relative flex items-center p-4 border rounded-xl cursor-pointer transition-all duration-200 group hover:-translate-y-0.5 hover:shadow-md ${
                      isSelected 
                        ? 'border-primary bg-primary/5 ring-1 ring-primary' 
                        : 'border-border/60 bg-white hover:border-primary/40 hover:bg-gray-50'
                    }`}
                  >
                    <div className={`mr-4 shrink-0 transition-colors ${isSelected ? 'text-primary' : 'text-muted-foreground group-hover:text-primary/70'}`}>
                      {r.icon}
                    </div>
                    <span className={`font-medium transition-colors ${isSelected ? 'text-foreground' : 'text-muted-foreground group-hover:text-foreground'}`}>
                      {r.label}
                    </span>
                    {isSelected && (
                      <CheckCircle2 className="absolute top-4 right-4 w-5 h-5 text-primary" />
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {/* Section 3: Business Information (Conditional) */}
          {formData.registrationCategory === "business" && (
            <Card className="shadow-md border-border/50 border-t-4 border-t-primary animate-in fade-in slide-in-from-bottom-4 duration-300">
              <CardHeader className="bg-white border-b pb-4">
                <CardTitle className="text-xl text-foreground">Business Information</CardTitle>
                <CardDescription>Details about your business for the directory</CardDescription>
              </CardHeader>
              <CardContent className="pt-6 bg-white grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">Business / Professional Category <span className="text-red-500">*</span></label>
                  <select 
                    name="businessCategory" 
                    value={formData.businessCategory} 
                    onChange={handleChange} 
                    required 
                    className="flex h-10 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    <option value="">Select a Category</option>
                    {businessCategories.map((category) => (
                      <option key={category.id} value={category.name}>{category.name}</option>
                    ))}
                  </select>
                  {businessCategoriesError && <p role="alert" className="text-sm text-red-600">{businessCategoriesError}</p>}
                  {!businessCategoriesError && businessCategories.length === 0 && <p className="text-sm text-muted-foreground">No business categories are currently available.</p>}
                </div>
                
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">Business Type <span className="text-muted-foreground font-normal">(Optional)</span></label>
                  <Input 
                    name="businessType" 
                    value={formData.businessType} 
                    onChange={handleChange} 
                    placeholder="e.g. Kirana / Grocery Store, IT Consultancy" 
                    className="bg-white border-gray-300 focus-visible:ring-primary" 
                  />
                </div>
              </CardContent>
            </Card>
          )}

          <div className="flex flex-col items-center gap-4 pt-4">
            <label className="flex items-start gap-2.5 text-xs text-muted-foreground max-w-md cursor-pointer select-none">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                required
              />
              <span>
                I agree to the{" "}
                <Link href="/terms" className="text-primary hover:underline font-medium">Terms of Service</Link>
                {" "}and{" "}
                <Link href="/privacy" className="text-primary hover:underline font-medium">Privacy Policy</Link>
                , and consent to processing of my community profile data.
              </span>
            </label>
            {success && (
              <div role="status" className="w-full p-4 text-sm font-medium text-green-700 bg-green-50 border border-green-200 rounded-lg shadow-sm">
                {success}
              </div>
            )}
            <Button type="submit" size="lg" disabled={isLoading || checkingSession} className="w-full sm:w-auto min-w-[200px] h-14 rounded-full text-lg shadow-lg hover:shadow-xl transition-all">
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                  {hasAuthenticatedSession ? "Saving Profile..." : "Creating Account..."}
                </>
              ) : (
                hasAuthenticatedSession ? "Complete Profile" : "Create Account"
              )}
            </Button>

            {!hasAuthenticatedSession ? (
              <>
                <div className="w-full flex items-center gap-3 text-sm text-muted-foreground">
                  <span className="flex-1 border-t border-border" />
                  <span>Or sign up with</span>
                  <span className="flex-1 border-t border-border" />
                </div>

                <Button
                  type="button"
                  variant="outline"
                  disabled={isLoading || checkingSession}
                  onClick={handleGoogleSignUp}
                  className="w-full sm:w-auto min-w-[200px] bg-white"
                >
                  <span aria-hidden="true" className="mr-2 font-bold text-blue-600">G</span>
                  Continue with Google
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                disabled={isLoading}
                onClick={handleSwitchAccount}
                className="w-full sm:w-auto min-w-[220px] bg-white"
              >
                <LogOut className="w-4 h-4 mr-2" />
                Sign out to use a different account
              </Button>
            )}
            
            <p className="text-sm text-muted-foreground">
              Already have an account? <Link href="/login" className="text-primary hover:underline font-medium">Log in</Link>
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
