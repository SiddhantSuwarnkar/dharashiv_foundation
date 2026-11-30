"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type {
  Activity,
  Announcement,
  Category,
  ChatMessage,
  Connection,
  Entrepreneur,
  Event,
  Job,
  Notification,
  User,
} from "@/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  type ApplicationProfile,
  type BackendAuthUser,
  verifyBackendSession,
} from "@/lib/supabase/auth";

export interface SystemSettings {
  autoApprove: boolean;
  requireEmailVerification: boolean;
  allowPublicProfiles: boolean;
  maintenanceMode: boolean;
  notifyOnNewMember: boolean;
  notifyOnReport: boolean;
}

interface AppContextType {
  currentUser: User | null;
  authLoading: boolean;
  authError: string | null;
  profileCompletionRequired: boolean;
  applicationProfile: ApplicationProfile | null;
  setAuthenticatedUser: (user: BackendAuthUser) => void;
  logout: () => Promise<void>;
  entrepreneurs: Entrepreneur[];
  categories: Category[];
  announcements: Announcement[];
  events: Event[];
  jobs: Job[];
  activities: Activity[];
  connections: Connection[];
  notifications: Notification[];
  settings: SystemSettings;
  activeChatUserId: string | null;
  chatMessages: ChatMessage[];
  openChat: (userId: string) => void;
  closeChat: () => void;
  sendMessage: (recipientId: string, text: string) => void;
  updateProfile: (id: string, updates: Partial<Entrepreneur>) => void;
  updateEntrepreneurStatus: (id: string, status: "Active" | "Pending" | "Rejected" | "Inactive") => void;
  addEntrepreneur: (data: Partial<Entrepreneur>) => void;
  updateEntrepreneur: (id: string, data: Partial<Entrepreneur>) => void;
  addCategory: (category: Omit<Category, "id">) => void;
  updateCategory: (id: string, category: Partial<Category>) => void;
  deleteCategory: (id: string) => void;
  sendConnectionRequest: (recipientId: string) => void;
  acceptConnectionRequest: (connectionId: string) => void;
  rejectConnectionRequest: (connectionId: string) => void;
  cancelConnectionRequest: (connectionId: string) => void;
  addAnnouncement: (announcement: Omit<Announcement, "id" | "createdAt">) => void;
  updateAnnouncement: (id: string, announcement: Partial<Announcement>) => void;
  deleteAnnouncement: (id: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  addEvent: (event: Omit<Event, "id" | "createdAt">) => void;
  updateEvent: (id: string, event: Partial<Event>) => void;
  deleteEvent: (id: string) => void;
  updateSettings: (newSettings: Partial<SystemSettings>) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);
const noEntrepreneurs: Entrepreneur[] = [];
const noCategories: Category[] = [];
const noAnnouncements: Announcement[] = [];
const noEvents: Event[] = [];
const noJobs: Job[] = [];
const noActivities: Activity[] = [];
const noConnections: Connection[] = [];
const noNotifications: Notification[] = [];
const noChatMessages: ChatMessage[] = [];
const unsupportedSettings: SystemSettings = {
  autoApprove: false,
  requireEmailVerification: true,
  allowPublicProfiles: false,
  maintenanceMode: false,
  notifyOnNewMember: false,
  notifyOnReport: false,
};

function unavailable(feature: string) {
  if (typeof window !== "undefined") {
    window.alert(`${feature} is not available in V1.`);
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profileCompletionRequired, setProfileCompletionRequired] = useState(false);
  const [applicationProfile, setApplicationProfile] = useState<ApplicationProfile | null>(null);
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
    let active = true;
    let previousToken: string | null | undefined;
    let hasInitialized = false;
    let checkId = 0;
    let supabase;

    try {
      supabase = getSupabaseBrowserClient();
    } catch (error) {
      window.setTimeout(() => {
        if (active) {
          setAuthError(error instanceof Error ? error.message : "Supabase is not configured.");
          setAuthLoading(false);
        }
      }, 0);
      return () => { active = false; };
    }

    const syncSession = async (accessToken: string | null, forceRefresh = false) => {
      if (!active || (!forceRefresh && accessToken === previousToken)) return;
      previousToken = accessToken;
      const currentCheck = ++checkId;
      setAuthError(null);

      if (!accessToken) {
        hasInitialized = true;
        setCurrentUser(null);
        setProfileCompletionRequired(false);
        setApplicationProfile(null);
        setAuthLoading(false);
        return;
      }

      // Only trigger full loading state on first initialization
      if (!hasInitialized) {
        setAuthLoading(true);
      }

      try {
        const verifiedUser = await verifyBackendSession(accessToken);
        if (active && currentCheck === checkId) {
          hasInitialized = true;
          setCurrentUser(toCurrentUser(verifiedUser));
          setProfileCompletionRequired(verifiedUser.profileCompletionRequired);
          setApplicationProfile(verifiedUser.profile);
          setAuthError(
            verifiedUser.applicationUser && verifiedUser.applicationUser.status !== "ACTIVE"
              ? `Your application account is ${verifiedUser.applicationUser.status.toLowerCase()}. Contact an administrator for assistance.`
              : null
          );
          setAuthLoading(false);
        }
      } catch (error) {
        if (active && currentCheck === checkId) {
          hasInitialized = true;
          setCurrentUser(null);
          setAuthError(error instanceof Error ? error.message : "Unable to verify your account.");
          setProfileCompletionRequired(false);
          setApplicationProfile(null);
          setAuthLoading(false);
        }
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      window.setTimeout(() => {
        const refreshApplicationRole =
          event === "SIGNED_IN" ||
          event === "TOKEN_REFRESHED" ||
          event === "USER_UPDATED";
        void syncSession(session?.access_token ?? null, refreshApplicationRole);
      }, 0);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const setAuthenticatedUser = (user: BackendAuthUser) => {
    setCurrentUser(toCurrentUser(user));
    setProfileCompletionRequired(user.profileCompletionRequired);
    setApplicationProfile(user.profile);
    setAuthError(
      user.applicationUser && user.applicationUser.status !== "ACTIVE"
        ? `Your application account is ${user.applicationUser.status.toLowerCase()}. Contact an administrator for assistance.`
        : null
    );
    setAuthLoading(false);
  };

  const logout = async () => {
    const { error } = await getSupabaseBrowserClient().auth.signOut();
    if (error) throw new Error("Unable to sign out. Please try again.");
    setCurrentUser(null);
    setProfileCompletionRequired(false);
    setApplicationProfile(null);
    setAuthError(null);
  };

  if (!isClient) return null;

  return (
    <AppContext.Provider value={{
      currentUser,
      authLoading,
      authError,
      profileCompletionRequired,
      applicationProfile,
      setAuthenticatedUser,
      logout,
      entrepreneurs: noEntrepreneurs,
      categories: noCategories,
      announcements: noAnnouncements,
      events: noEvents,
      jobs: noJobs,
      activities: noActivities,
      connections: noConnections,
      notifications: noNotifications,
      settings: unsupportedSettings,
      activeChatUserId: null,
      chatMessages: noChatMessages,
      openChat: () => unavailable("Personal messaging"),
      closeChat: () => unavailable("Personal messaging"),
      sendMessage: () => unavailable("Personal messaging"),
      updateProfile: () => unavailable("Legacy profile editing"),
      updateEntrepreneurStatus: () => unavailable("Legacy member management"),
      addEntrepreneur: () => unavailable("Public member profiles"),
      updateEntrepreneur: () => unavailable("Public member profiles"),
      addCategory: () => unavailable("Legacy category management"),
      updateCategory: () => unavailable("Legacy category management"),
      deleteCategory: () => unavailable("Legacy category management"),
      sendConnectionRequest: () => unavailable("Member connections"),
      acceptConnectionRequest: () => unavailable("Member connections"),
      rejectConnectionRequest: () => unavailable("Member connections"),
      cancelConnectionRequest: () => unavailable("Member connections"),
      addAnnouncement: () => unavailable("Legacy announcement management"),
      updateAnnouncement: () => unavailable("Legacy announcement management"),
      deleteAnnouncement: () => unavailable("Legacy announcement management"),
      markNotificationRead: () => unavailable("Legacy notification management"),
      markAllNotificationsRead: () => unavailable("Legacy notification management"),
      addEvent: () => unavailable("Legacy event management"),
      updateEvent: () => unavailable("Legacy event management"),
      deleteEvent: () => unavailable("Legacy event management"),
      updateSettings: () => unavailable("Application settings"),
    }}>
      {children}
    </AppContext.Provider>
  );
}

function toCurrentUser(user: BackendAuthUser): User | null {
  if (!user.applicationUser) return null;
  return {
    id: user.applicationUser.id,
    supabaseUid: user.applicationUser.supabase_uid,
    name: user.profile?.full_name ?? user.email ?? "",
    email: user.email ?? "",
    role: user.applicationUser.role === "SYSTEM_ADMIN" ? "admin" : "other",
    applicationRole: user.applicationUser.role,
    accountStatus: user.applicationUser.status,
  };
}

export function useAppContext() {
  const context = useContext(AppContext);
  if (!context) throw new Error("useAppContext must be used within an AppProvider");
  return context;
}
