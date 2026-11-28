import React, { useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { PendingApprovalScreen } from './components/PendingApprovalScreen';
import { InventoryProvider, useInventory } from './contexts/InventoryContext';
import { canAccessRoute, getDefaultRouteForUser } from './lib/permissions';
import { AdjustmentsPage } from './pages/AdjustmentsPage';
import { DashboardPage } from './pages/DashboardPage';
import { IssuesPage } from './pages/IssuesPage';
import { MonthlyClosingPage } from './pages/MonthlyClosingPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { PartsPage } from './pages/PartsPage';
import { ReceiptsPage } from './pages/ReceiptsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TransfersPage } from './pages/TransfersPage';
import { UsersPage } from './pages/UsersPage';
import { WarehousesPage } from './pages/WarehousesPage';
import { NavRoute } from './types/inventory';

const AppContent: React.FC = () => {
  const { firebaseUser, userProfile, authLoading } = useInventory();
  const [activeRoute, setActiveRoute] = useState<NavRoute>('dashboard');
  const [partHandoff, setPartHandoff] = useState<{
    route: NavRoute;
    partId: string;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    if (userProfile && userProfile.status === 'active') {
      if (!canAccessRoute(userProfile, activeRoute)) {
        setActiveRoute(getDefaultRouteForUser(userProfile));
      }
    }
  }, [userProfile, activeRoute]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F8F7FC] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-2 border-[#E9E2F5] border-t-[#5B468A] rounded-full animate-spin mx-auto" />
          <p className="text-sm text-[#666980]">กำลังเชื่อมต่อระบบคลังอะไหล่...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !userProfile) {
    return <LoginScreen />;
  }

  if (userProfile.status !== 'active') {
    return <PendingApprovalScreen />;
  }

  const safeRoute = canAccessRoute(userProfile, activeRoute)
    ? activeRoute
    : getDefaultRouteForUser(userProfile);

  const handleQuickPartAction = (route: NavRoute, partId: string) => {
    if (!canAccessRoute(userProfile, route)) return;
    setPartHandoff({ route, partId, nonce: Date.now() });
    setActiveRoute(route);
  };

  return (
    <AppShell
      activeRoute={safeRoute}
      onNavigate={setActiveRoute}
      onQuickPartAction={handleQuickPartAction}
    >
      {safeRoute === 'dashboard' && <DashboardPage onNavigate={setActiveRoute} />}
      {safeRoute === 'parts' && (
        <PartsPage
          preselectedPart={partHandoff?.route === 'parts' ? partHandoff : null}
          onConsumePreselected={() => setPartHandoff(null)}
        />
      )}
      {safeRoute === 'receipts' && (
        <ReceiptsPage
          preselectedPart={partHandoff?.route === 'receipts' ? partHandoff : null}
          onConsumePreselected={() => setPartHandoff(null)}
        />
      )}
      {safeRoute === 'issues' && (
        <IssuesPage
          preselectedPart={partHandoff?.route === 'issues' ? partHandoff : null}
          onConsumePreselected={() => setPartHandoff(null)}
        />
      )}
      {safeRoute === 'adjustments' && <AdjustmentsPage />}
      {safeRoute === 'transfers' && <TransfersPage />}
      {safeRoute === 'warehouses' && <WarehousesPage />}
      {safeRoute === 'reports' && <ReportsPage />}
      {safeRoute === 'monthly_closing' && <MonthlyClosingPage />}
      {safeRoute === 'notifications' && <NotificationsPage onNavigate={setActiveRoute} />}
      {safeRoute === 'users' && <UsersPage />}
      {safeRoute === 'settings' && <SettingsPage />}
    </AppShell>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <InventoryProvider>
        <AppContent />
      </InventoryProvider>
    </ErrorBoundary>
  );
}
