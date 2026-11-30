import { House, ChatCircle, ChartBar, User, SignOut } from '@phosphor-icons/react';
import ThemeToggle from './ThemeToggle';
import SignOutButton from './SignOutButton';
import { useAppStore } from '../hooks/useAppStore';
import UserAvatar from './UserAvatar';
import SelectionIndicator from './SelectionIndicator';
import type { Tab } from './BottomNav';

interface SidebarProps {
  activeTab: Tab;
  onTabChange: (tab: Tab) => void;
  onAuthOpen: () => void;
}

export default function Sidebar({ activeTab, onTabChange, onAuthOpen }: SidebarProps) {
  const { user, activeProfile, avatarRevision, signOut } = useAppStore();

  const navItems = [
    { id: 'home', label: 'Inicio', icon: House },
    { id: 'chat', label: 'Coach', icon: ChatCircle },
    { id: 'charts', label: 'Datos', icon: ChartBar },
    { id: 'profile', label: 'Perfil', icon: User },
  ] as const;

  return (
    <aside className="app-sidebar hidden md:flex flex-col justify-between flex-shrink-0 overflow-y-auto">
      <div>
        <div className="flex items-center gap-3 mb-10">
          <img src="/brand/calori-logo-symbol.png" alt="" className="brand-symbol brand-symbol-sidebar" />
          <span className="block text-xl font-bold">Calori</span>
        </div>

        {user && (
          <nav aria-label="Navegación principal" className="flex flex-col gap-2">
            <SelectionIndicator value={activeTab} selector='button[aria-current="page"]' className="sidebar-nav-indicator" />
            {navItems.map(({ id, label, icon: Icon }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onTabChange(id)}
                  type="button"
                  className="sidebar-nav-item"
                >
                  <Icon size={24} weight={isActive ? 'fill' : 'regular'} aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </nav>
        )}
      </div>

      <div className="flex flex-col gap-4 mt-8 pt-6 border-t sidebar-footer">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium sidebar-label">
            Tema Visual
          </span>
          <ThemeToggle />
        </div>
        
        {user ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <UserAvatar userId={user.id}
                path={activeProfile?.user_id === user.id ? activeProfile.avatar_path : null}
                revision={avatarRevision} size={40} />
              <div className="flex flex-col overflow-hidden">
                <span className="text-sm font-bold truncate">
                  {activeProfile?.user_id === user.id ? activeProfile.name : 'Usuario'}
                </span>
                <span className="text-xs sidebar-label truncate">
                  {user.email}
                </span>
              </div>
            </div>
            <SignOutButton key={user.id} signOut={signOut}
              className="flex items-center gap-2 px-3 py-2 mt-2 text-sm font-medium sidebar-signout min-h-11 rounded-[var(--radius-control)] transition-colors"
            >
              <SignOut size={18} aria-hidden="true" />
              Cerrar Sesión
            </SignOutButton>
          </div>
        ) : (
          <button
            onClick={onAuthOpen}
            className="flex items-center justify-center w-full px-4 py-2 sidebar-login min-h-11 rounded-[var(--radius-control)] font-medium text-sm transition-colors"
          >
            Ingresar / Registrarse
          </button>
        )}
      </div>
    </aside>
  );
}
