import { cache } from "react";
import type { Viewer } from "./auth";
import { createSupabaseServerClient, isSupabaseConfigured } from "./supabase/server";
import type { StaffMember } from "./types";

/** One staff membership of the branch the viewer is currently working in. */
export interface TeamMember {
  membershipId: string;
  userId: string;
  roleId: string;
  fullName: string;
  email: string;
  isActive: boolean;
  isSelf: boolean;
}

interface MembershipRow {
  id: string;
  user_id: string;
  role_id: string;
  full_name: string;
  email: string;
  is_active: boolean;
}

function fromStaff(staff: StaffMember[], viewerId: string): TeamMember[] {
  return staff.map((member) => ({
    membershipId: member.id,
    userId: member.id,
    roleId: member.role_id,
    fullName: member.full_name,
    email: member.email,
    isActive: member.is_active,
    isSelf: member.id === viewerId,
  }));
}

/**
 * Team of the active property. Demo Mode and databases without migration 0017
 * fall back to the `staff` rows the Settings screen already loaded, so the list
 * never disappears.
 */
export const getPropertyTeam = cache(
  async (viewer: Viewer, fallbackStaff: StaffMember[] = []): Promise<TeamMember[]> => {
    if (viewer.isDemo || !isSupabaseConfigured()) return fromStaff(fallbackStaff, viewer.userId);

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("property_memberships")
      .select("id, user_id, role_id, full_name, email, is_active")
      .eq("property_id", viewer.property.id)
      .order("created_at", { ascending: true });

    if (error || !data || data.length === 0) return fromStaff(fallbackStaff, viewer.userId);

    return (data as MembershipRow[]).map((row) => ({
      membershipId: row.id,
      userId: row.user_id,
      roleId: row.role_id,
      fullName: row.full_name,
      email: row.email,
      isActive: row.is_active,
      isSelf: row.user_id === viewer.userId,
    }));
  },
);
