/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { ASSETS } from '../lib/assets';
import { Menu, X, Calendar, Download, LayoutGrid } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { InstallModalIOS } from './InstallModalIOS';
import { useDeviceIdentity } from '../hooks/useDeviceIdentity';
import { DeviceRegistrationModal } from './DeviceRegistrationModal';
import { useWebAuth } from '../hooks/useWebAuth';
import { WebAuthModal } from './WebAuthModal';
import { WebReservationManagementModal } from './WebReservationManagementModal';
import { useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { getReservationButtonMeta } from '../utils/reservations';
import { setAnalyticsAdminPanelOpen } from '../lib/analytics';

interface NavbarProps {
  onNavigate?: (sectionId: string) => void;
}

class ReservationButtonErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.warn('[Navbar] Reservation status query fallback:', error.message);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

interface ReservationCtaProps {
  dvc: string | null;
  onClick: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  variant: 'desktop' | 'mobile-header' | 'mobile-drawer';
}

const ReservationCtaContent: React.FC<ReservationCtaProps & { meta: ReturnType<typeof getReservationButtonMeta> }> = ({
  onClick,
  variant,
  meta,
}) => {
  if (variant === 'mobile-header') {
    return (
      <a
        href="#reservas"
        onClick={onClick}
        className={`inline-flex items-center justify-center w-[112px] h-[28px] px-2 text-xs font-semibold uppercase tracking-wider text-center leading-none ${meta.badgeClass} rounded transition-colors whitespace-nowrap shrink-0 overflow-hidden`}
      >
        {meta.label}
      </a>
    );
  }

  if (variant === 'mobile-drawer') {
    return (
      <a
        href="#reservas"
        onClick={onClick}
        className={`w-full text-center py-3 text-xs font-semibold uppercase tracking-wider ${meta.badgeClass} rounded shadow transition-colors whitespace-nowrap`}
      >
        {meta.label}
      </a>
    );
  }

  return (
    <a
      href="#reservas"
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-2 w-[156px] h-[38px] px-3 text-xs font-semibold uppercase tracking-wider text-center leading-none ${meta.badgeClass} rounded transition-colors shadow-sm whitespace-nowrap shrink-0 overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFBF2]`}
    >
      <Calendar className="w-3.5 h-3.5 shrink-0" />
      <span>{meta.label}</span>
    </a>
  );
};

const DynamicReservationQueryButton: React.FC<ReservationCtaProps> = ({ dvc, onClick, variant }) => {
  const reservations = useQuery(
    api.reservations.listPublicReservationsByDvc,
    dvc ? { clientDvcCode: dvc } : 'skip'
  );
  const latestReservation = reservations?.[0];
  const meta = getReservationButtonMeta(latestReservation?.status);
  return <ReservationCtaContent dvc={dvc} onClick={onClick} variant={variant} meta={meta} />;
};

const SafeReservationButton: React.FC<ReservationCtaProps> = (props) => {
  const defaultMeta = getReservationButtonMeta(undefined);
  const fallback = <ReservationCtaContent {...props} meta={defaultMeta} />;

  return (
    <ReservationButtonErrorBoundary fallback={fallback}>
      <DynamicReservationQueryButton {...props} />
    </ReservationButtonErrorBoundary>
  );
};

export const Navbar: React.FC<NavbarProps> = ({ onNavigate }) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const {
    isInstallable,
    isInstalled,
    isIOS,
    showIOSGuide,
    setShowIOSGuide,
    promptInstall,
  } = usePWAInstall();

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 40);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Device Identity Logic
  const { dvc, status, error } = useDeviceIdentity();
  const [showDVCModal, setShowDVCModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showManagementModal, setShowManagementModal] = useState(false);
  const [pressTimer, setPressTimer] = useState<number | null>(null);

  const {
    token,
    user,
    isAuthenticated,
    isLoggingIn,
    authError,
    setAuthError,
    login,
    logout,
  } = useWebAuth(dvc, status);

  useEffect(() => {
    setAnalyticsAdminPanelOpen(showDVCModal || showAuthModal || showManagementModal);
    return () => setAnalyticsAdminPanelOpen(false);
  }, [showDVCModal, showAuthModal, showManagementModal]);

  useEffect(() => {
    const openGestionIfAuthorized = () => {
      if (status !== 'ACTIVE') return;
      if (isAuthenticated) {
        setShowManagementModal(true);
      } else {
        setShowAuthModal(true);
      }
    };

    const params = new URLSearchParams(window.location.search);
    if (params.get('openGestion') === '1' && status === 'ACTIVE') {
      openGestionIfAuthorized();
      params.delete('openGestion');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }

    if (!('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'DG_OPEN_GESTION') {
        openGestionIfAuthorized();
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [status, isAuthenticated]);

  const handlePressStart = () => {
    const timer = window.setTimeout(() => {
      if (status !== 'ACTIVE') {
        setShowDVCModal(true);
      } else if (isAuthenticated) {
        setShowManagementModal(true);
      } else {
        setShowAuthModal(true);
      }
    }, 5000);
    setPressTimer(timer);
  };

  const handlePressEnd = () => {
    if (pressTimer) {
      window.clearTimeout(pressTimer);
      setPressTimer(null);
    }
  };

  const handleWebLogin = async (username: string, password: string) => {
    await login(username, password);
    setShowAuthModal(false);
    setShowManagementModal(true);
  };

  const handleWebLogout = async () => {
    setShowManagementModal(false);
    await logout();
  };

  const navItems = [
    { label: 'Inicio', href: '#inicio' },
    { label: 'Nosotros', href: '#nosotros' },
    { label: 'Menú', href: '#menu' },
    { label: 'Reservas', href: '#reservas' },
    { label: 'Contacto', href: '#contacto' },
  ];

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    const targetElement = document.querySelector(href);
    if (targetElement) {
      targetElement.scrollIntoView({ behavior: 'smooth' });
    }
    if (onNavigate) {
      onNavigate(href.replace('#', ''));
    }
  };

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
          isScrolled
            ? 'glass-panel-dark border-b border-[#E9E2D6]/10 py-3 shadow-lg shadow-black/40'
            : 'bg-gradient-to-b from-[#1E1E1E]/90 to-transparent py-5'
        }`}
      >
        <div className="max-w-7xl mx-auto px-6 sm:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single Brand Element with Commercial Logo */}
          <a
            href="#inicio"
            onClick={(e) => handleLinkClick(e, '#inicio')}
            className="flex items-center gap-3 group shrink-0 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9B1B30] rounded-sm"
          >
            <div 
              className="h-10 w-10 sm:h-12 sm:w-12 rounded-full overflow-hidden border border-[#E9E2D6]/20 bg-[#1E1E1E] flex items-center justify-center p-1 shadow-sm transition-transform group-hover:scale-105"
              onMouseDown={handlePressStart}
              onMouseUp={handlePressEnd}
              onMouseLeave={handlePressEnd}
              onTouchStart={handlePressStart}
              onTouchEnd={handlePressEnd}
            >
              <img
                src={ASSETS.logoTransparent}
                alt="Logo Doña Gloria Bar-Terraza"
                className="w-full h-full object-contain pointer-events-none"
              />
            </div>
            <div className="flex flex-col">
              <span className="font-serif text-lg sm:text-xl font-bold tracking-tight text-[#FFFBF2] group-hover:text-[#E9E2D6] transition-colors">
                Doña Gloria
              </span>
              <span className="text-[10px] tracking-widest uppercase text-[#8A8380] font-sans">
                Bar — Terraza
              </span>
            </div>
          </a>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-[#E9E2D6]/80">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => handleLinkClick(e, item.href)}
                className="hover:text-[#FFFBF2] transition-colors whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[#9B1B30]"
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Zone 3: Actions */}
          <div className="hidden md:flex items-center gap-3 shrink-0">
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => setShowManagementModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-[#E3B87C] hover:text-[#FFFBF2] bg-[#1E1E1E]/90 hover:bg-[#2A2A2A] border border-[#E3B87C]/40 rounded transition-all shadow-sm whitespace-nowrap shrink-0"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Gestión</span>
              </button>
            )}

            {!isInstalled && (isInstallable || isIOS) && (
              <button
                onClick={promptInstall}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-[#E9E2D6] hover:text-[#FFFBF2] bg-[#1E1E1E]/80 hover:bg-[#2A2A2A] border border-[#E9E2D6]/20 hover:border-[#9B1B30]/60 rounded transition-all shadow-sm whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9B1B30]"
                title={isIOS ? 'Cómo instalar en iPhone / iPad' : 'Instalar Doña Gloria en tu dispositivo'}
              >
                <Download className="w-3.5 h-3.5 text-[#9B1B30]" />
                <span>Instalar App</span>
              </button>
            )}

            <SafeReservationButton
              dvc={dvc}
              onClick={(e) => handleLinkClick(e, '#reservas')}
              variant="desktop"
            />
          </div>

          {/* Mobile menu trigger */}
          <div className="flex md:hidden items-center gap-2">
            {!isInstalled && (isInstallable || isIOS) && (
              <button
                onClick={promptInstall}
                className="p-1.5 text-[#E9E2D6] hover:text-[#FFFBF2] bg-[#1E1E1E]/80 border border-[#E9E2D6]/20 rounded transition-colors"
                title={isIOS ? 'Cómo instalar en iPhone/iPad' : 'Instalar App'}
                aria-label="Instalar aplicación"
              >
                <Download className="w-4 h-4 text-[#9B1B30]" />
              </button>
            )}
            <SafeReservationButton
              dvc={dvc}
              onClick={(e) => handleLinkClick(e, '#reservas')}
              variant="mobile-header"
            />
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-[#FFFBF2] hover:text-[#E9E2D6] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9B1B30] rounded"
              aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 md:hidden bg-[#1E1E1E]/95 backdrop-blur-xl pt-24 px-6 flex flex-col justify-between pb-8">
          <nav className="flex flex-col gap-6 text-lg font-serif">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => handleLinkClick(e, item.href)}
                className="text-[#FFFBF2] hover:text-[#9B1B30] border-b border-[#E9E2D6]/10 pb-3 transition-colors flex items-center justify-between"
              >
                <span>{item.label}</span>
                <span className="text-xs font-sans text-[#8A8380]">→</span>
              </a>
            ))}
          </nav>

          <div className="pt-6 border-t border-[#E9E2D6]/10 flex flex-col gap-3">
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowManagementModal(true);
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold uppercase tracking-wider text-[#E3B87C] bg-[#2A2A2A] hover:bg-[#333333] border border-[#E3B87C]/40 rounded transition-colors shadow-sm"
              >
                <LayoutGrid className="w-4 h-4" />
                <span>Gestión de Reservas</span>
              </button>
            )}

            {!isInstalled && (isInstallable || isIOS) && (
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  promptInstall();
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold uppercase tracking-wider text-[#FFFBF2] bg-[#2A2A2A] hover:bg-[#333333] border border-[#E9E2D6]/20 rounded transition-colors shadow-sm"
              >
                <Download className="w-4 h-4 text-[#9B1B30]" />
                <span>{isIOS ? 'Cómo instalar en iPhone / iPad' : 'Instalar Doña Gloria'}</span>
              </button>
            )}

            <SafeReservationButton
              dvc={dvc}
              onClick={(e) => handleLinkClick(e, '#reservas')}
              variant="mobile-drawer"
            />
            <p className="text-center text-xs text-[#8A8380]">
              Doña Gloria Bar-Terraza · Experiencia culinaria
            </p>
          </div>
        </div>
      )}

      {/* iOS Safari Installation Guide Modal */}
      <InstallModalIOS
        isOpen={showIOSGuide}
        onClose={() => setShowIOSGuide(false)}
      />

      {/* DVC Identity Modal */}
      {dvc && (
        <DeviceRegistrationModal
          isOpen={showDVCModal}
          onClose={() => setShowDVCModal(false)}
          dvc={dvc}
          status={status}
          error={error}
        />
      )}

      {/* WEB Authentication Modal (solo cuando DVC está ACTIVE) */}
      {dvc && status === 'ACTIVE' && (
        <WebAuthModal
          isOpen={showAuthModal}
          onClose={() => setShowAuthModal(false)}
          dvc={dvc}
          onLogin={handleWebLogin}
          isLoggingIn={isLoggingIn}
          authError={authError}
          onClearError={() => setAuthError(null)}
        />
      )}

      {/* WEB Reservation Management Modal */}
      {dvc && isAuthenticated && token && user && (
        <WebReservationManagementModal
          isOpen={showManagementModal}
          onClose={() => setShowManagementModal(false)}
          sessionToken={token}
          dvcCode={dvc}
          user={user}
          onLogout={handleWebLogout}
        />
      )}
    </>
  );
};
