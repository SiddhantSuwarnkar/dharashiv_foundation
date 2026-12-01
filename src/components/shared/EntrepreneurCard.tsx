"use client";

import { useState } from "react";
import Link from "next/link";
import { MapPin, Briefcase, CheckCircle, TrendingUp, GraduationCap, Building2, Sparkles } from "lucide-react";
import { Card, CardContent, CardFooter } from "@/components/ui/Card";
import { Button, buttonVariants } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Entrepreneur } from "@/types";
import { Avatar } from "@/components/ui/Avatar";
import { useAppContext } from "@/context/AppContext";
import { apiRequest } from "@/lib/api";

const headerVariants = [
  "linear-gradient(135deg, #FFFDFC 0%, #FFF7EF 45%, #F8F1E8 100%)",
  "linear-gradient(135deg, #FFFCF7 0%, #FDF7F0 45%, #F5EFE7 100%)",
  "linear-gradient(135deg, #FFF8F2 0%, #FDF1E8 45%, #F9EEE4 100%)",
  "linear-gradient(135deg, #FFFFFF 0%, #FCFBF9 45%, #F7F5F2 100%)",
];

export function EntrepreneurCard({
  entrepreneur,
  matchPercentage,
  compact = false,
}: {
  entrepreneur: Entrepreneur;
  matchPercentage?: number;
  compact?: boolean;
}) {
  const { currentUser, connections, sendConnectionRequest, acceptConnectionRequest, openChat } = useAppContext();
  const [sentLocally, setSentLocally] = useState(false);
  
  const connection = connections.find(c => 
    (c.requesterId === currentUser?.id && c.recipientId === entrepreneur.id) ||
    (c.recipientId === currentUser?.id && c.requesterId === entrepreneur.id)
  );

  let connectAction = "Connect";
  let connectDisabled = false;
  let isConnected = false;

  if (sentLocally) {
    connectAction = "Request Sent";
    connectDisabled = true;
  } else if (connection) {
    if (connection.status === "Connected") {
      connectAction = "Message";
      connectDisabled = false;
      isConnected = true;
    } else if (connection.requesterId === currentUser?.id) {
      connectAction = "Request Sent";
      connectDisabled = true;
    } else {
      connectAction = "Accept";
    }
  }

  const handleConnect = async () => {
    if (isConnected) {
      openChat(entrepreneur.id);
      return;
    }
    if (!connectDisabled) {
      if (connectAction === "Connect") {
        setSentLocally(true);
        try {
          await apiRequest<{ data: { id: string } }>("/api/connections/requests", {
            method: "POST",
            body: JSON.stringify({ memberId: entrepreneur.id }),
          });
        } catch {
          sendConnectionRequest(entrepreneur.id);
        }
      } else if (connectAction === "Accept" && connection) {
        acceptConnectionRequest(connection.id);
      }
    }
  };

  const initials = entrepreneur.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
  const variantIndex = entrepreneur.name.length % headerVariants.length;
  const headerBg = headerVariants[variantIndex];

  const isBusiness = entrepreneur.role === "business" || (!entrepreneur.role && entrepreneur.membershipType === "Business / Member");
  const isStudent = entrepreneur.role === "student" || (!entrepreneur.role && entrepreneur.membershipType === "Student");
  const isProfessional = entrepreneur.role === "professional" || entrepreneur.role === "government";
  
  const isAdmin = currentUser?.applicationRole === "SYSTEM_ADMIN";
  const viewProfileHref =
    entrepreneur.id.length > 20
      ? isAdmin
        ? `/admin/profile/${entrepreneur.id}`
        : `/member/profile/${entrepreneur.id}`
      : isAdmin
        ? "/admin/members"
        : "/member/discover";

  const effectiveMatch = matchPercentage ?? entrepreneur.matchPercentage;

  return (
    <Card className="flex flex-col h-full overflow-hidden group">
      <div
        className={`relative border-b border-[#EAE4DC] ${
          compact ? "p-3.5 pb-2.5" : "p-5 sm:p-6 pb-4 sm:pb-5"
        }`}
        style={{ background: headerBg }}
      >
        <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent opacity-80"></div>
        <div className="absolute top-0 inset-x-0 h-12 bg-[radial-gradient(ellipse_at_top,_rgba(255,255,255,0.4)_0%,_transparent_70%)] pointer-events-none"></div>
        
        {effectiveMatch && (
          <div className={`absolute ${compact ? "top-2.5 right-2.5" : "top-4 right-4"}`}>
            <Badge variant="success" className="bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]/60 text-[10px] px-2 py-0.5">{effectiveMatch}% Match</Badge>
          </div>
        )}

        <div className={`flex items-start ${compact ? "space-x-2.5" : "space-x-3.5 sm:space-x-4"}`}>
          <div className="relative shrink-0">
            <Avatar
              size={compact ? "md" : "xl"}
              src={entrepreneur.profileImage}
              fallback={initials}
              className={`${
                compact
                  ? "w-11 h-11 text-sm"
                  : "w-[52px] h-[52px] sm:w-[64px] sm:h-[64px]"
              } object-cover border-[2px] border-[#F3D7BE] shadow-[0_0_0_2px_rgba(255,255,255,0.8),_0_4px_12px_rgba(60,40,20,0.08)] group-hover:scale-[1.02] transition-transform duration-250 font-semibold`}
            />
            {entrepreneur.status === "Active" && (
              <span className="absolute bottom-0 right-0 sm:bottom-0.5 sm:right-0.5 w-[9px] h-[9px] bg-[#16A34A] border-2 border-white rounded-full"></span>
            )}
          </div>
          <div className="flex-1 min-w-0 pt-0.5">
            <h3 className={`font-semibold text-neutral-900 flex items-center gap-1 leading-tight mb-0.5 ${compact ? "text-[14px] sm:text-[15px]" : "text-[17px] sm:text-[18px]"}`}>
              <span className="truncate">{entrepreneur.name}</span>
              {entrepreneur.verified && <CheckCircle className="h-[13px] w-[13px] text-primary shrink-0" />}
            </h3>
            <div className="flex flex-col gap-0.5">
              {isStudent ? (
                <span className={`font-medium text-neutral-800 line-clamp-1 ${compact ? "text-xs" : "text-[14px] sm:text-[15px]"}`}>Student</span>
              ) : isProfessional ? (
                <span className={`font-medium text-neutral-800 line-clamp-1 ${compact ? "text-xs" : "text-[14px] sm:text-[15px]"}`}>{entrepreneur.companyName}</span>
              ) : (
                <span className={`font-medium text-neutral-800 line-clamp-1 ${compact ? "text-xs" : "text-[14px] sm:text-[15px]"}`}>{entrepreneur.businessType || entrepreneur.companyName}</span>
              )}
              
              {!isStudent && entrepreneur.designation && (
                <span className={`text-muted-foreground line-clamp-1 ${compact ? "text-[11px]" : "text-[13px] sm:text-[14px]"}`}>{entrepreneur.designation}</span>
              )}
            </div>
            {(entrepreneur.role === "admin" || entrepreneur.membershipType === "Core Member / Admin") && (
              <div className={compact ? "mt-1" : "mt-2"}>
                <Badge variant="secondary" className="bg-[#FFF7ED] text-[#EA580C] border border-[#FDBA74]/50 rounded-md font-medium px-1.5 py-0 text-[10px]">
                  Core Member
                </Badge>
              </div>
            )}
          </div>
        </div>
      </div>
      
      <CardContent className={compact ? "p-3.5 pb-2.5 pt-2.5" : "p-5 sm:p-6 pb-4 sm:pb-5"}>
        {entrepreneur.recommendationReason && (
          <div className={`flex items-center gap-1.5 rounded-lg bg-orange-50/90 border border-orange-200/60 px-2.5 py-1 text-primary font-medium ${compact ? "mb-2 text-[11px]" : "mb-3 text-xs"}`}>
            <Sparkles className="h-3 w-3 shrink-0 text-primary" />
            <span className="truncate">{entrepreneur.recommendationReason}</span>
          </div>
        )}
        <div>
          <h4 className={`font-semibold text-[#817A73] tracking-[0.08em] uppercase ${compact ? "text-[10px] mb-1.5" : "text-[11px] mb-2.5"}`}>
            {isBusiness ? "Business Information" : isStudent ? "Education" : isProfessional ? "Professional Information" : "Information"}
          </h4>
          <div className={`text-neutral-700 ${compact ? "space-y-1 text-xs" : "space-y-2 text-[14px] sm:text-[15px]"}`}>
            {isBusiness && (
              <>
                <div className="flex items-center">
                  <Briefcase className={`${compact ? "h-3.5 w-3.5 mr-2" : "h-[16px] w-[16px] mr-2.5"} shrink-0 text-[#9A9188]`} />
                  <span className="line-clamp-1 font-medium text-neutral-800">{entrepreneur.businessCategory || entrepreneur.category}</span>
                </div>
                <div className="flex items-center">
                  <MapPin className={`${compact ? "h-3.5 w-3.5 mr-2" : "h-[16px] w-[16px] mr-2.5"} shrink-0 text-[#9A9188]`} />
                  <span className="line-clamp-1">{entrepreneur.currentCity || entrepreneur.location}</span>
                </div>
                {!compact && entrepreneur.turnoverRange && (
                  <div className="flex items-center">
                    <TrendingUp className="h-[16px] w-[16px] mr-2.5 shrink-0 text-[#9A9188]" />
                    <span className="line-clamp-1">Turnover: {entrepreneur.turnoverRange === "5CRPLUS" ? "5CR+" : entrepreneur.turnoverRange}</span>
                  </div>
                )}
              </>
            )}

            {isStudent && (
              <>
                <div className="flex items-center">
                  <GraduationCap className={`${compact ? "h-3.5 w-3.5 mr-2" : "h-[16px] w-[16px] mr-2.5"} shrink-0 text-[#9A9188]`} />
                  <span className="line-clamp-1 font-medium text-neutral-800">{entrepreneur.companyName || "N/A"}</span>
                </div>
                <div className="flex items-center">
                  <MapPin className={`${compact ? "h-3.5 w-3.5 mr-2" : "h-[16px] w-[16px] mr-2.5"} shrink-0 text-[#9A9188]`} />
                  <span className="line-clamp-1">{entrepreneur.currentCity || entrepreneur.location}</span>
                </div>
              </>
            )}

            {isProfessional && (
              <>
                <div className="flex items-center">
                  <Building2 className={`${compact ? "h-3.5 w-3.5 mr-2" : "h-[16px] w-[16px] mr-2.5"} shrink-0 text-[#9A9188]`} />
                  <span className="line-clamp-1 font-medium text-neutral-800">{entrepreneur.companyName}</span>
                </div>
                <div className="flex items-center">
                  <MapPin className={`${compact ? "h-3.5 w-3.5 mr-2" : "h-[16px] w-[16px] mr-2.5"} shrink-0 text-[#9A9188]`} />
                  <span className="line-clamp-1">{entrepreneur.currentCity || entrepreneur.location}</span>
                </div>
              </>
            )}

            {!isBusiness && !isStudent && !isProfessional && (
              <div className="flex items-center">
                <MapPin className={`${compact ? "h-3.5 w-3.5 mr-2" : "h-[16px] w-[16px] mr-2.5"} shrink-0 text-[#9A9188]`} />
                <span className="line-clamp-1">{entrepreneur.currentCity || entrepreneur.location}</span>
              </div>
            )}
          </div>
        </div>

        <div className={compact ? "my-2.5 border-t border-[#EAE4DC]" : "my-4 border-t border-[#EAE4DC]"}></div>

        <div>
          <h4 className={`font-semibold text-[#817A73] tracking-[0.08em] uppercase ${compact ? "text-[10px] mb-1" : "text-[11px] mb-2"}`}>Looking For</h4>
          <div className={`font-medium text-neutral-600 flex flex-wrap gap-[2px_6px] leading-snug ${compact ? "text-xs line-clamp-1" : "text-[14px]"}`}>
            {entrepreneur.lookingFor && entrepreneur.lookingFor.length > 0 ? entrepreneur.lookingFor.map((item, i) => (
              <span key={item} className="flex items-center whitespace-normal">
                <span className="text-neutral-700">{item}</span>
                {i < entrepreneur.lookingFor.length - 1 && <span className="text-[#EAE4DC] ml-1.5 font-light">|</span>}
              </span>
            )) : (
              <span className="text-neutral-700">Networking</span>
            )}
          </div>
        </div>
      </CardContent>

      <CardFooter className={`${compact ? "px-3.5 pb-3.5 pt-2.5 gap-2" : "px-5 sm:px-6 pb-5 sm:pb-6 pt-5 gap-3"} border-t border-[#EAE4DC] flex bg-transparent mt-auto`}>
        <Link 
          href={viewProfileHref}
          className={buttonVariants({
            variant: "outline",
            className: `${compact ? "h-8 text-xs rounded-lg" : "h-[42px] sm:h-[44px] rounded-[10px] sm:rounded-[12px]"} w-full flex-1 bg-transparent border-primary/40 text-primary hover:border-primary hover:bg-[#FFFDFC] transition-all duration-200 hover:-translate-y-px`,
          })}
        >
          View Profile
        </Link>
        <Button 
          className={`${compact ? "h-8 text-xs rounded-lg" : "h-[42px] sm:h-[44px] rounded-[10px] sm:rounded-[12px]"} w-full flex-1 bg-primary text-white hover:bg-[#E65100] transition-all duration-200 hover:-translate-y-px`} 
          variant={connectAction === "Accept" ? "default" : (connectDisabled ? "secondary" : "default")}
          disabled={connectDisabled}
          onClick={handleConnect}
        >
          {connectAction}
        </Button>
      </CardFooter>
    </Card>
  );
}
