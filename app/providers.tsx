"use client";

import { SessionProvider } from "next-auth/react";
import { ConfirmProvider } from "@/components/ui/Dialog";
import { ToastProvider } from "@/components/ui/Toast";

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ConfirmProvider><ToastProvider>{children}</ToastProvider></ConfirmProvider>
    </SessionProvider>
  );
}
