export interface ApiPage<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ApiData<T> {
  data: T;
}

export interface ApiJob {
  id: string;
  title: string;
  description: string;
  responsibilities: string | null;
  required_qualifications: string | null;
  required_skills: string | null;
  employment_type: "FULL_TIME" | "PART_TIME" | "CONTRACT" | "TEMPORARY" | "INTERNSHIP" | "FREELANCE" | null;
  experience_requirement: string | null;
  compensation: string | null;
  application_deadline: string | null;
  total_vacancies: number | null;
  hired_count: number;
  organization_name: string | null;
  location: string | null;
  status: "PENDING" | "OPEN" | "CLOSED" | "REJECTED" | "EXPIRED";
  posted_by: string;
  business_profile_id: string | null;
  created_at: string;
  updated_at: string;
  posted_by_name?: string;
  my_application_status?: string | null;
}

export interface ApiJobApplication {
  id: string;
  job_id: string;
  applicant_id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  college?: string | null;
  pass_out_year?: string | null;
  qualification?: string | null;
  skills?: string | null;
  experience_level?: string | null;
  resume_link: string;
  cover_letter: string;
  status: "APPLIED" | "UNDER_REVIEW" | "SHORTLISTED" | "REJECTED" | "HIRED" | "WITHDRAWN";
  created_at: string;
  updated_at: string;
  job_title?: string;
  reviewer_notes?: string | null;
}

export interface ApiEvent {
  id: string;
  title: string;
  description: string | null;
  organizer: string | null;
  start_at: string;
  end_at: string | null;
  location: string | null;
  registration_info: string | null;
  banner_url: string | null;
  status: "DRAFT" | "UPCOMING" | "ONGOING" | "COMPLETED" | "CANCELLED";
  registration_deadline?: string | null;
  capacity?: number | null;
  is_paid?: boolean;
  registration_fee?: number;
  registered_count?: number;
  available_seats?: number | null;
  cancelled_count?: number;
  my_registration_status?: "REGISTERED" | "ATTENDED" | "CANCELLED" | null;
}

export interface ApiAnnouncement {
  id: string;
  created_by: string;
  title: string;
  content: string;
  published_at: string | null;
  expires_at: string | null;
  status: "DRAFT" | "PUBLISHED" | "UNPUBLISHED" | "EXPIRED";
  is_pinned?: boolean;
  created_at: string;
  updated_at: string;
  author_name?: string;
  attachments?: {
    id: string;
    original_name: string;
    mime_type: string | null;
    size_bytes: number | null;
    url: string;
  }[];
}

export interface ApiNotification {
  id: string;
  title: string;
  body: string;
  notification_type: string;
  entity_type: string | null;
  entity_id: string | null;
  read_at: string | null;
  created_at: string;
}

export type ApiConnectionStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED";
export type ApiDiscoveryConnectionStatus =
  | "OUTGOING_PENDING"
  | "INCOMING_PENDING"
  | "CONNECTED"
  | null;

export interface ApiDiscoverMember {
  member_id: string;
  full_name: string;
  connection_status: ApiDiscoveryConnectionStatus;
}

export interface ApiPublicMember extends ApiDiscoverMember {
  joined_at: string;
  registration_category: string;
  current_city: string | null;
  district: string | null;
  profile_image_file_id: string | null;
  email: string | null;
  phone: string | null;
  professional_profile: {
    designation: string | null;
    organization: string | null;
    professional_category: string | null;
    experience: string | null;
    skills: string | null;
    business_name: string | null;
    business_category: string | null;
    business_description: string | null;
    website: string | null;
  } | null;
  education: {
    college_institution: string | null;
    course_degree: string | null;
    branch_department: string | null;
    class_year: string | null;
  } | null;
  biography: string | null;
  interests: string | null;
  social_score?: number;
  professional_score?: number;
  hybrid_score?: number;
  match_percentage?: number;
  recommendation_reason?: string | null;
}

export interface ApiRecommendationPage<T> {
  data: T[];
  nextCursor: string | null;
  hasMore: boolean;
  meta?: {
    mode: "recommended" | "social" | "opportunities";
    totalCandidates: number;
  };
}

export interface ApiConnection {
  id: string;
  status: ApiConnectionStatus;
  created_at: string;
  updated_at: string;
  member_id: string;
  member_name: string;
}
