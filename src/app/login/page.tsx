import type { Metadata } from "next";
import { LoginClient } from "@/components/LoginClient";

export const metadata: Metadata = {
  title: "Sign in | FLOW Community",
  description: "Sign in to view your Flow Community membership and payment status.",
};

export default function LoginPage() {
  return <LoginClient />;
}
