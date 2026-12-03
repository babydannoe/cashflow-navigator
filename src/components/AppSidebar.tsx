import { useEffect, useState } from 'react';
import {
  LayoutDashboard, TrendingUp, Building2, Target, FileCheck,
  CreditCard, RefreshCw, Shield, Calculator, Banknote, Settings, ChevronDown, Sun, Moon, CalendarCheck, LogOut, Inbox, ArrowLeftRight
} from 'lucide-react';
import { NavLink } from '@/components/NavLink';
import { useAuth } from '@/hooks/useAuth';
import { useLocation } from 'react-router-dom';
import { useBV } from '@/contexts/BVContext';
import { useTheme } from '@/contexts/ThemeContext';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarHeader, useSidebar,
} from '@/components/ui/sidebar';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import mrboostLogo from '@/assets/mrboost-logo.svg';

const navItems = [
  { title: 'Dashboard', url: '/', icon: LayoutDashboard },
  { title: 'Finance Meeting', url: '/finance-meeting', icon: CalendarCheck },
  { title: 'Forecast Explorer', url: '/forecast', icon: TrendingUp },
  { title: 'BV Overzicht', url: '/bv-overzicht', icon: Building2 },
  { title: 'MT Pipeline', url: '/mt-pipeline', icon: Target },
  { title: 'Facturen & Goedkeuringen', url: '/facturen', icon: FileCheck },
  { title: 'Exact Import', url: '/exact-import', icon: Inbox, hasBadge: true },
  { title: 'Moneybird → Exact', url: '/moneybird-exact', icon: ArrowLeftRight },
  { title: 'Betalingsronden', url: '/betalingsronden', icon: CreditCard },
  { title: 'Recurring Kosten', url: '/recurring', icon: RefreshCw },
  { title: 'Buffers & Liquiditeit', url: '/buffers', icon: Shield },
  { title: 'BTW & Belasting', url: '/btw', icon: Calculator },
  { title: 'Leningen & Dividend', url: '/leningen', icon: Banknote },
  { title: '2FA Instellen', url: '/mfa-setup', icon: Shield },
  { title: 'Instellingen', url: '/instellingen', icon: Settings },
] as const;

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === 'collapsed';
  const location = useLocation();
  const { bvs, selectedBVId, setSelectedBVId, selectedBV } = useBV();
  const { theme, toggleTheme } = useTheme();
  const { signOut } = useAuth();
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    const fetchCount = async () => {
      // Use raw filter to avoid type issues with new column
      const { count } = await (supabase
        .from('invoices')
        .select('*', { count: 'exact', head: true })
        .eq('bron', 'exact') as any)
        .eq('import_status', 'pending');
      setPendingCount(count ?? 0);
    };
    fetchCount();
    const interval = setInterval(fetchCount, 30_000);
    return () => clearInterval(interval);
  }, []);

  return (
    <Sidebar collapsible="icon" className="border-r border-border">
      <SidebarHeader className="p-4 border-b border-border">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {collapsed ? (
              <img
                src={mrboostLogo}
                alt="Mr. Boost"
                className={`h-8 w-8 object-contain ${theme === 'light' ? 'invert' : ''}`}
              />
            ) : (
              <img
                src={mrboostLogo}
                alt="Mr. Boost"
                className={`h-8 object-contain ${theme === 'light' ? 'invert' : ''}`}
              />
            )}
          </div>
          <button
            onClick={toggleTheme}
            className="p-1.5 rounded-md text-sidebar-foreground hover:text-foreground hover:bg-surface-raised transition-colors"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        {!collapsed && (
          <DropdownMenu>
            <DropdownMenuTrigger className="mt-3 flex w-full items-center justify-between rounded-lg bg-sidebar-accent px-3 py-2 text-sm text-sidebar-accent-foreground hover:bg-surface-raised transition-colors focus:ring-2 focus:ring-primary focus:outline-none">
              <div className="flex items-center gap-2">
                {selectedBV && (
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: selectedBV.kleur ?? '#888' }} />
                )}
                <span className="truncate">{selectedBV ? selectedBV.naam : 'Geconsolideerd'}</span>
              </div>
              <ChevronDown className="h-3.5 w-3.5 opacity-60" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuItem onClick={() => setSelectedBVId(null)}>
                <span className="font-medium">Geconsolideerd</span>
              </DropdownMenuItem>
              {bvs.map(bv => (
                <DropdownMenuItem key={bv.id} onClick={() => setSelectedBVId(bv.id)}>
                  <span className="h-2.5 w-2.5 rounded-full mr-2" style={{ backgroundColor: bv.kleur ?? '#888' }} />
                  {bv.naam}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </SidebarHeader>

      <SidebarContent className="py-2">
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map(item => {
                const isActive = item.url === '/' ? location.pathname === '/' : location.pathname.startsWith(item.url);
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild>
                      <NavLink
                        to={item.url}
                        end={item.url === '/'}
                        className={`sidebar-nav-item text-sidebar-foreground hover:text-foreground hover:bg-surface-raised ${
                          isActive ? 'bg-surface-raised text-foreground border-l-2 border-primary' : ''
                        }`}
                        activeClassName="bg-surface-raised text-foreground font-semibold border-l-2 border-primary"
                      >
                        <item.icon className="h-4 w-4 shrink-0" />
                        {!collapsed && (
                          <span className="flex-1 flex items-center justify-between">
                            <span>{item.title}</span>
                            {'hasBadge' in item && item.hasBadge && pendingCount > 0 && (
                              <Badge variant="secondary" className="ml-2 h-5 min-w-[20px] px-1.5 text-xs">
                                {pendingCount}
                              </Badge>
                            )}
                          </span>
                        )}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {!collapsed && (
          <div className="px-3 pb-3 mt-auto">
            <button
              onClick={signOut}
              className="flex items-center gap-2 w-full px-3 py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-surface-raised rounded-md transition-colors"
            >
              <LogOut className="h-4 w-4" />
              Uitloggen
            </button>
          </div>
        )}
      </SidebarContent>
    </Sidebar>
  );
}
