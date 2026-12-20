import { redirect } from "next/navigation";

export default function MyStatusRedirectPage() {
  redirect("/my-registrations");
}
