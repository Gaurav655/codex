"use client";

import { Sidebar } from "@/components/layout/Sidebar";
import { useAuthStore } from "@/store/authStore";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function CandidateLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isAuthenticated, user, isLoaded, loadFromStorage, logout } = useAuthStore();
  const router = useRouter();

  useEffect(() => {
    loadFromStorage();
  }, [loadFromStorage]);

  useEffect(() => {
    if (typeof window === "undefined" || !isLoaded) return;
    
    // Check localStorage directly as well to avoid one-tick delay
    const role = localStorage.getItem("codex_role") || user?.role;
    
    if (!isAuthenticated || role !== "candidate") {
      router.replace("/login?role=candidate");
      return;
    }
  }, [isAuthenticated, isLoaded, router, user]);

  const links = [
    { href: "/candidate/dashboard", label: "Dashboard" },
    { href: "/candidate/mock", label: "Mock Interview" },
  ];

  const handleLogout = () => {
    logout();
    router.push("/login");
  };

  if (!isLoaded) {
    return (
      <div className="flex min-h-screen bg-background items-center justify-center text-muted">
        Loading...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar links={links} onLogout={handleLogout} />
      <main className="flex-1 overflow-auto">{children}</main>
    </div>
  );
}
