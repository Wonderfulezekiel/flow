import type { Metadata } from "next";
import { Suspense } from "react";
import { RegisterClient } from "@/components/RegisterClient";

export const metadata: Metadata = {
  title: "Register | FLOW Community",
  description: "Register your profile and choose your Flow Community membership plan.",
};

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh flex items-center justify-center bg-[#000000] text-[#FFFFFF]">
          <p className="text-sm font-medium text-[#C7C7C7]">Loading registration...</p>
        </div>
      }
    >
      <RegisterClient />
    </Suspense>
  );
}
