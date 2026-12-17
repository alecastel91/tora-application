import type { Metadata } from "next";

// /admin installs on the founder's phone as its own web app, "TORA Admin",
// with the inverted icon (black globe on white) so it never passes for the
// members' app. Notifications come through public/admin-sw.js.
export const metadata: Metadata = {
  title: { absolute: "TORA Admin" },
  manifest: "/admin.webmanifest",
  icons: { icon: "/admin-app/icon-192.png", apple: "/admin-app/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "TORA Admin", statusBarStyle: "black" },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
