import type { Metadata } from "next";
import { Suspense } from "react";
import { MemberDashboard } from "@/components/MemberDashboard";

export const metadata: Metadata = {
  title: "Member Dashboard | FLOW Community",
  description: "Manage your Flow Community membership plan, Flutterwave payment, and WhatsApp details.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh flex items-center justify-center bg-[#000000] text-[#FFFFFF]">
          <p className="text-sm font-medium text-[#C7C7C7]">Loading member dashboard...</p>
        </div>
      }
    >
      <MemberDashboard />
    </Suspense>
  );
}
