"use client";

import React from 'react';
import { toast } from 'sonner';
import { adminLogout } from '@/services/submissions';
import { Navigation } from '@/components/ui/Navigation';
import { AdminUser } from '@/types';

interface AdminLayoutProps {
  children: React.ReactNode;
  user: AdminUser;
  onLogout: () => void;
  currentPage?: 'admin' | 'admin-duplicates';
}

export function AdminLayout({
  children,
  user,
  onLogout,
  currentPage = 'admin',
}: AdminLayoutProps) {
  const handleLogout = async () => {
    try {
      await adminLogout();
      onLogout();
    } catch {
      toast.error('Sign-out failed. Please try again.');
    }
  };

  return (
    <div className="min-h-dvh">
      <Navigation 
        currentPage={currentPage}
        showAdminLink={false} 
        user={user}
        onLogout={handleLogout}
      />

      <main id="main-content" tabIndex={-1} className="portal-width portal-section">
        {children}
      </main>
    </div>
  );
} 
