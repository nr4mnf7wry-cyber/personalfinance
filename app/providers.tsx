"use client";

import { SessionProvider } from "next-auth/react";
import { HelpProvider } from "@/components/help/Help";
import { ConfirmProvider } from "@/components/ui/Dialog";
import { ToastProvider } from "@/components/ui/Toast";
import { useApplyReduceMotion } from "@/lib/hooks/useReduceMotion";

export default function Providers({ children }: { children: React.ReactNode }) {
  useApplyReduceMotion();
  return (
    <SessionProvider>
      <ConfirmProvider><ToastProvider><HelpProvider>{children}</HelpProvider></ToastProvider></ConfirmProvider>
    </SessionProvider>
  );
}
