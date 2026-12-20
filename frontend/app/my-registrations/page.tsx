import type { Metadata } from "next";
import { MyRegistrationsView } from "@/features/registrations/MyRegistrationsView";
import { absoluteSiteUrl } from "@/lib/site-url";

export const metadata: Metadata = {
  title: "My Registrations & Entry Passes",
  description:
    "View your Zephyr 2027 event registrations, payment status, and live digital QR entry passes.",
  alternates: { canonical: absoluteSiteUrl("/my-registrations") },
};

export default function MyRegistrationsPage() {
  return <MyRegistrationsView />;
}
