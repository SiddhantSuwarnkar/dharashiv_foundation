"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import {
  Briefcase,
  Building,
  Calendar,
  Clock,
  Eye,
  IndianRupee,
  MapPin,
  Megaphone,
} from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EntrepreneurCard } from "@/components/shared/EntrepreneurCard";
import { ActivityTicker } from "@/components/shared/ActivityTicker";
import { MemberCardGridSkeleton } from "@/components/shared/MemberCardGridSkeleton";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import type {
  ApiAnnouncement,
  ApiEvent,
  ApiJob,
  ApiPage,
  ApiPublicMember,
} from "@/types/api";
import type { Entrepreneur, Role } from "@/types";

interface DashboardEvent {
  id: string;
  title: string;
  day: string;
  month: string;
  time: string;
  location: string;
  description: string;
  category: string;
  status: string;
}

interface DashboardAnnouncement {
  id: string;
  title: string;
  description: string;
  category: string;
  author: string;
  publishDate: string;
}

interface DashboardJob {
  id: string;
  title: string;
  company: string;
  location: string;
  salary?: string;
  type: string;
  description: string;
  createdAt: string;
}

function toEntrepreneur(member: ApiPublicMember): Entrepreneur {
  const isBusiness = member.registration_category === "business";
  const isStudent = member.registration_category === "student";
  const initials = member.full_name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join("+");
  const avatarUrl = member.profile_image_file_id
    ? `/api/files/${member.profile_image_file_id}`
    : `https://ui-avatars.com/api/?name=${encodeURIComponent(initials || "Member")}&background=FDBA74&color=7C2D12`;

  const skillsList = member.professional_profile?.skills
    ? member.professional_profile.skills.split(",").map((s) => s.trim()).filter(Boolean)
    : ["Networking"];

  return {
    id: member.member_id,
    name: member.full_name,
    email: member.email || "",
    role: (member.registration_category as Role) || "other",
    membershipType: isBusiness ? "Business / Member" : isStudent ? "Student" : "General Member",
    designation:
      member.professional_profile?.designation ||
      (isStudent ? "Student" : isBusiness ? "Entrepreneur" : "Member"),
    companyName:
      member.professional_profile?.business_name ||
      member.professional_profile?.organization ||
      member.education?.college_institution ||
      "Self Employed",
    location: member.current_city
      ? `${member.current_city}${member.district ? `, ${member.district}` : ""}`
      : "Pune, Maharashtra",
    currentCity: member.current_city || "Pune",
    district: member.district || "Pune",
    profileImage: avatarUrl,
    category:
      member.professional_profile?.business_category ||
      member.professional_profile?.professional_category ||
      "General",
    businessCategory: member.professional_profile?.business_category || undefined,
    industry: member.professional_profile?.business_category || "General",
    yearsInBusiness: member.professional_profile?.experience || "1 Year",
    description:
      member.biography ||
      member.professional_profile?.business_description ||
      "Community member of Dharashiv Foundation.",
    services: [],
    targetCustomers: [],
    industriesServed: [],
    lookingFor: skillsList.length > 0 ? skillsList : ["Networking"],
    businessNeeds: "",
    phone: member.phone || "",
    verified: true,
    memberSince: new Date(member.joined_at || Date.now()).getFullYear().toString(),
    status: "Active",
  };
}

export function MemberDashboard() {
  const { currentUser, applicationProfile } = useAppContext();
  const [realMembers, setRealMembers] = useState<ApiPublicMember[]>([]);
  const [realEvents, setRealEvents] = useState<ApiEvent[]>([]);
  const [realAnnouncements, setRealAnnouncements] = useState<ApiAnnouncement[]>([]);
  const [realJobs, setRealJobs] = useState<ApiJob[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<ApiPage<ApiPublicMember>>("/api/members?page=1&limit=50").catch(() => null),
      apiRequest<ApiPage<ApiEvent>>("/api/events?page=1&limit=10").catch(() => null),
      apiRequest<ApiPage<ApiAnnouncement>>("/api/announcements?page=1&limit=10").catch(() => null),
      apiRequest<ApiPage<ApiJob>>("/api/jobs?page=1&limit=10").catch(() => null),
    ]).then(([membersRes, eventsRes, announcementsRes, jobsRes]) => {
      if (!active) return;
      if (membersRes?.data) setRealMembers(membersRes.data);
      if (eventsRes?.data) setRealEvents(eventsRes.data);
      if (announcementsRes?.data) setRealAnnouncements(announcementsRes.data);
      if (jobsRes?.data) setRealJobs(jobsRes.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const displayName =
    applicationProfile?.full_name?.split(" ")[0] ||
    currentUser?.name?.split(" ")[0] ||
    "Member";

  // Only real members from the current backend database, excluding current user
  const allEntrepreneurs = useMemo(() => {
    return realMembers
      .filter((m) => m.member_id !== currentUser?.id)
      .map(toEntrepreneur);
  }, [realMembers, currentUser?.id]);

  // Real events formatted with the partner's date block layout
  const allEvents = useMemo(() => {
    return realEvents.map((e) => {
      const d = new Date(e.start_at);
      const isValid = !isNaN(d.getTime());
      return {
        id: e.id,
        title: e.title,
        day: isValid ? d.getDate().toString() : "1",
        month: isValid
          ? d.toLocaleDateString(undefined, { month: "short" }).toUpperCase()
          : "EVENT",
        time: isValid
          ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
          : "TBA",
        location: e.location || "Online",
        description: e.description || "Foundation event for registered members.",
        category: (e.status === "UPCOMING" ? "EVENT" : e.status) || "NETWORKING",
        status: e.status || "Upcoming",
      };
    });
  }, [realEvents]);

  // Real announcements from the backend
  const allAnnouncements = useMemo(() => {
    return realAnnouncements
      .filter((a) => a.status === "PUBLISHED" || !a.status)
      .map((a) => ({
        id: a.id,
        title: a.title,
        description: a.content || "Read the full announcement for details.",
        category: a.is_pinned ? "IMPORTANT" : "COMMUNITY",
        author: a.author_name || "Foundation Admin",
        publishDate: a.published_at || a.created_at,
      }));
  }, [realAnnouncements]);

  // Real jobs from the backend
  const allJobs = useMemo(() => {
    return realJobs
      .filter((j) => j.status === "OPEN" || !j.status)
      .map((j) => ({
        id: j.id,
        title: j.title,
        company: j.organization_name || "Enterprise Partner",
        location: j.location || "Pune, Maharashtra",
        salary: j.compensation || undefined,
        type: j.employment_type ? j.employment_type.replace(/_/g, " ") : "Full Time",
        description: j.description || "Open vacancy for community members.",
        createdAt: j.created_at,
      }));
  }, [realJobs]);

  const peopleCount = allEntrepreneurs.length;
  const opportunitiesCount = allJobs.length + allEvents.length;
  const eventsCount = allEvents.length;
  const announcementsCount = allAnnouncements.length;
  const jobsCount = allJobs.length;

  const tickerCounts = {
    peopleYouMayKnow: peopleCount,
    newOpportunities: opportunitiesCount,
    newJobsCount: jobsCount,
    cityEvents: eventsCount,
    localMembers: peopleCount,
    locationName: "Pune",
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-12">
      {/* 1. Header Greeting */}
      <div>
        <h2 className="text-3xl font-bold tracking-tight">
          Good Morning, {displayName} 👋
        </h2>
        <p className="text-muted-foreground mt-2">
          Grow your network. Discover opportunities. Build stronger businesses.
        </p>
      </div>

      {/* 2. Activity Ticker Bar */}
      {loading ? (
        <div className="w-full h-12 rounded-xl bg-muted/60 animate-pulse my-6" />
      ) : (
        <ActivityTicker counts={tickerCounts} />
      )}

      {/* 3. People You May Know */}
      <div className="mt-8">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold tracking-tight flex items-center gap-3">
            People You May Know
            {!loading && (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-orange-100 text-primary text-sm font-bold border border-orange-200">
                {peopleCount}
              </span>
            )}
          </h2>
          <Link
            href="/member/discover"
            className="text-sm font-medium text-primary hover:underline"
          >
            View All
          </Link>
        </div>
        {loading ? (
          <MemberCardGridSkeleton />
        ) : allEntrepreneurs.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {allEntrepreneurs.map((person) => (
              <EntrepreneurCard key={person.id} entrepreneur={person} />
            ))}
          </div>
        ) : (
          <div className="text-center py-10 border border-dashed border-orange-200/60 rounded-2xl bg-card">
            <p className="text-muted-foreground text-sm">No members to show right now.</p>
          </div>
        )}
      </div>

      {/* 4. Opportunities */}
      {opportunitiesCount > 0 && (
        <div className="mt-12">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold tracking-tight flex items-center gap-3">
              Opportunities
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-orange-100 text-primary text-sm font-bold border border-orange-200">
                {opportunitiesCount}
              </span>
            </h2>
            <Link
              href="/member/discover"
              className="text-sm font-medium text-primary hover:underline"
            >
              View All
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {allEntrepreneurs.map((opp, idx) => (
              <EntrepreneurCard
                key={`opp-${opp.id}`}
                entrepreneur={opp}
                matchPercentage={idx === 0 ? 89 : idx === 1 ? 94 : 97}
              />
            ))}
          </div>
        </div>
      )}

      {/* 5. Upcoming Events */}
      <div className="mt-12">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold tracking-tight flex items-center gap-3">
            Upcoming Events
            {!loading && (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-orange-100 text-primary text-sm font-bold border border-orange-200">
                {eventsCount}
              </span>
            )}
          </h2>
          <Link
            href="/member/events"
            className="text-sm font-medium text-primary hover:underline"
          >
            View All
          </Link>
        </div>
        {loading ? (
          <div role="status" className="grid grid-cols-1 gap-4">
            {[1, 2].map((item) => (
              <div key={item} className="h-32 rounded-2xl border border-border/60 bg-card p-6 animate-pulse flex gap-6">
                <div className="w-20 h-full rounded-xl bg-muted hidden md:block" />
                <div className="flex-1 space-y-3">
                  <div className="h-4 w-24 rounded bg-muted" />
                  <div className="h-5 w-1/2 rounded bg-muted" />
                  <div className="h-3 w-3/4 rounded bg-muted" />
                </div>
              </div>
            ))}
            <span className="sr-only">Loading upcoming events...</span>
          </div>
        ) : allEvents.length > 0 ? (
          <div className="grid grid-cols-1 gap-4">
            {allEvents.map((e) => (
              <Card key={e.id} variant="beige" className="overflow-hidden">
                <CardContent className="p-0">
                  <div className="flex flex-col md:flex-row">
                    <div className="bg-transparent p-6 md:w-32 flex flex-col justify-center items-center md:border-r border-[#E8E3DD] border-b md:border-b-0 text-center shrink-0">
                      <span className="font-bold text-3xl text-primary">{e.day}</span>
                      <span className="font-semibold text-sm uppercase tracking-widest text-muted-foreground mt-1">
                        {e.month}
                      </span>
                    </div>
                    <div className="p-6 flex-1">
                      <div className="flex justify-between items-start mb-2">
                        <Badge
                          variant="secondary"
                          className="bg-orange-100 text-primary uppercase text-[10px] border-orange-200/50 font-bold"
                        >
                          {e.category}
                        </Badge>
                        <span className="text-xs font-medium text-green-600">
                          {e.status}
                        </span>
                      </div>
                      <h3 className="text-xl font-bold mb-2 text-foreground">{e.title}</h3>
                      <p className="text-foreground/80 text-sm leading-relaxed whitespace-pre-wrap mb-4">
                        {e.description}
                      </p>
                      <div className="flex flex-wrap gap-4 text-sm text-muted-foreground font-medium">
                        <div className="flex items-center">
                          <Clock className="w-4 h-4 mr-1.5 text-[#7C7670]" />
                          {e.time}
                        </div>
                        <div className="flex items-center">
                          <MapPin className="w-4 h-4 mr-1.5 text-[#7C7670]" />
                          {e.location}
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="text-center py-12 border border-dashed border-orange-200/60 rounded-2xl bg-card shadow-sm">
            <div className="mx-auto h-12 w-12 bg-orange-100 rounded-full flex items-center justify-center mb-4">
              <Calendar className="h-6 w-6 text-primary" />
            </div>
            <h3 className="text-lg font-medium mb-1">No events scheduled</h3>
            <p className="text-sm text-muted-foreground">Check back later for upcoming events.</p>
          </div>
        )}
      </div>

      {/* 6. Community Updates */}
      <div className="mt-12">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold tracking-tight flex items-center gap-3">
            Community Updates
            {!loading && (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-orange-100 text-primary text-sm font-bold border border-orange-200">
                {announcementsCount}
              </span>
            )}
          </h2>
          <Link
            href="/member/announcements"
            className="text-sm font-medium text-primary hover:underline"
          >
            View All
          </Link>
        </div>
        {loading ? (
          <div role="status" className="space-y-3 rounded-2xl border border-border/60 bg-card p-6 animate-pulse">
            {[1, 2].map((item) => (
              <div key={item} className="space-y-2 py-2 border-b last:border-0">
                <div className="h-4 w-24 rounded bg-muted" />
                <div className="h-5 w-2/3 rounded bg-muted" />
                <div className="h-3 w-full rounded bg-muted" />
              </div>
            ))}
            <span className="sr-only">Loading community updates...</span>
          </div>
        ) : allAnnouncements.length > 0 ? (
          <Card variant="ivory" className="overflow-hidden">
            {allAnnouncements.map((e, index, arr) => (
              <Link
                key={e.id}
                href="/member/announcements"
                className={cn(
                  "block p-6 hover:bg-orange-50/30 transition-colors duration-200",
                  index < arr.length - 1 ? "border-b border-[#E8E3DD]" : "",
                  e.category.toUpperCase().includes("IMPORTANT") ||
                    e.category.toUpperCase().includes("FOUNDATION")
                    ? "border-l-4 border-l-primary bg-orange-50/40"
                    : ""
                )}
              >
                <div className="flex justify-between items-start mb-2.5">
                  <Badge
                    variant={
                      e.category.toUpperCase().includes("IMPORTANT") ||
                      e.category.toUpperCase().includes("FOUNDATION")
                        ? "default"
                        : "secondary"
                    }
                    className="uppercase text-[10px] tracking-wide font-bold"
                  >
                    [{e.category}]
                  </Badge>
                  <span className="text-xs text-muted-foreground font-medium">
                    By {e.author}
                  </span>
                </div>
                <h3 className="text-lg font-bold mb-1.5 text-foreground">{e.title}</h3>
                <p className="text-foreground/80 text-sm line-clamp-2 mb-3">
                  {e.description}
                </p>
                <div className="text-xs text-muted-foreground font-medium">
                  Posted{" "}
                  {new Date(e.publishDate).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </div>
              </Link>
            ))}
          </Card>
        ) : (
          <div className="text-center py-12 border border-dashed border-orange-200/60 rounded-2xl bg-card shadow-sm">
            <div className="mx-auto h-12 w-12 bg-orange-100 rounded-full flex items-center justify-center mb-4">
              <Megaphone className="h-6 w-6 text-primary" />
            </div>
            <h3 className="text-lg font-medium mb-1">No community updates yet</h3>
            <p className="text-sm text-muted-foreground">Foundation announcements will appear here once published.</p>
          </div>
        )}
      </div>

      {/* 7. Jobs Near You */}
      {jobsCount > 0 && (
        <div className="mt-12">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold tracking-tight flex items-center gap-3">
              Jobs Near You
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-orange-100 text-primary text-sm font-bold border border-orange-200">
                {jobsCount}
              </span>
            </h2>
            <Link
              href="/member/jobs"
              className="text-sm font-medium text-primary hover:underline"
            >
              View All
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-6">
            {allJobs.map((e) => (
              <Card
                key={e.id}
                className="overflow-hidden hover:shadow-md transition-shadow"
              >
                <CardContent className="p-6">
                  <div className="flex flex-col md:flex-row justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <Badge
                          variant="secondary"
                          className="bg-primary/10 text-primary hover:bg-primary/20 flex items-center gap-1"
                        >
                          <Briefcase className="w-3 h-3" />
                          Type: {e.type}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          Posted {new Date(e.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <h3 className="text-xl font-bold mb-1">{e.title}</h3>
                      <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground mb-4">
                        <div className="flex items-center">
                          <Building className="w-4 h-4 mr-1.5" />
                          {e.company}
                        </div>
                        <div className="flex items-center">
                          <MapPin className="w-4 h-4 mr-1.5" />
                          {e.location}
                        </div>
                        {e.salary && (
                          <div className="flex items-center">
                            <IndianRupee className="w-4 h-4 mr-1.5" />
                            {e.salary}
                          </div>
                        )}
                      </div>
                      <p className="text-sm text-foreground/80 line-clamp-2">
                        {e.description}
                      </p>
                      <div className="mt-4 pt-3 border-t flex justify-end">
                        <Button variant="outline" size="sm" asChild>
                          <Link href="/member/jobs" className="gap-1.5">
                            <Eye className="w-3.5 h-3.5" /> View details
                          </Link>
                        </Button>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
