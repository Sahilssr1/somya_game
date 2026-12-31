import type { Metadata } from "next";
import { Admin } from "@/components/admin/Admin";
import "@/styles/admin.css";

export const metadata: Metadata = { title: "Content admin", robots: { index: false, follow: false } };

export default function AdminPage() {
  return (
    <div className="wrap page">
      <Admin />
    </div>
  );
}
