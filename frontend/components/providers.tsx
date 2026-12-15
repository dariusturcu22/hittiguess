"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/shadcn/sonner";
import { GlobalScrollbar } from "@/components/global-scrollbar";
import { shouldRetryQuery } from "@/lib/query-error";

export default function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: (failureCount, error) => shouldRetryQuery(failureCount, error),
            staleTime: 60 * 1000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider
        attribute="class"
        defaultTheme="system"
        enableSystem
      >
        {children}
        <GlobalScrollbar />
        <Toaster />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
