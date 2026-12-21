import { redirect } from "next/navigation";

// Verification is a view of /admin now; admin push notifications and old
// bookmarks still open this address.
export default function VerificationQueue() {
    redirect("/admin?view=verification");
}
