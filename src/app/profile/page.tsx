import type { Metadata } from "next";
import { Profile } from "@/components/site/Profile";

export const metadata: Metadata = { title: "Your profile", robots: { index: false } };

export default function ProfilePage() {
  return (
    <div className="wrap page">
      <Profile />
    </div>
  );
}
