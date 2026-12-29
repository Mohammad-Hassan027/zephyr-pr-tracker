import type { Metadata } from "next";
import { AdminClubProfilePage } from "@/features/club-profile/AdminClubProfilePage";

export const metadata: Metadata = {
  title: "Club Profile — Admin Workspace",
  description:
    "Edit your chapter's public branding, logo, description, organizer desk contacts, social links, and participation guidelines.",
};

export default function Page() {
  return <AdminClubProfilePage />;
}
