import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  FolderKanban,
  Globe,
  Home,
  Images,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Menu,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Table2,
  UtensilsCrossed,
  WifiOff,
  X,
} from 'lucide-react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  auth,
  googleProvider,
  OWNER_ADMIN_EMAIL,
} from '../../lib/firebase';
import {
  createMenuBackup,
  deleteBackupFromFirestore,
  getDbStatusSnapshot,
  refreshFirebaseConnection,
  restoreMenuBackupFromFirestore,
  retryLastFailedOperation,
  subscribeDbStatus,
  verifyAuthorizedAdmin,
} from '../../lib/firebaseStore';
import {
  fetchAdminWorkspace,
  publishAdminMenu,
  unpublishAdminMenu,
} from '../../lib/apiClient';
import {
  AdminStats,
  DatabaseStatusInfo,
  DEFAULT_HOMEPAGE_CONFIG,
  EMPTY_RESTAURANT_SETTINGS,
  HomepageConfig,
  MediaAsset,
  MenuBackup,
  MenuCategory,
  MenuItem,
  PublishConfig,
  RestaurantSettings,
} from '../../types/menu';
import { useToast } from '../ToastProvider';
import { ConfirmModal } from '../ConfirmModal';
import { LandingHomepage } from '../LandingHomepage';
import { PublicMenu } from '../PublicMenu';
import { AdminOverview } from './AdminOverview';
import { HomepageManager } from './HomepageManager';
import { CategoryManager } from './CategoryManager';
import { MenuItemManager } from './MenuItemManager';
import { BulkManager } from './BulkManager';
import { PublishAndQrStudio } from './PublishAndQrStudio';
import { RestaurantSettingsForm } from './RestaurantSettingsForm';
import { MediaLibrary } from './MediaLibrary';
import { AdminAccessManager } from './AdminAccessManager';

type AdminTab =
  | 'overview'
  | 'homepage'
  | 'publish'
  | 'categories'
  | 'items'
  | 'bulk'
  | 'media'
  | 'settings'
  | 'access';

export interface AuthorizedAdminInfo {
  uid: string;
  email: string;
  displayName: string;
  role: 'owner' | 'admin';
  providerIds: string[];
}

interface AdminDashboardProps {
  onExitToPublicMenu: () => void;
}

export function AdminDashboard({ onExitToPublicMenu }: AdminDashboardProps) {
  const { notify } = useToast();

  // Firebase Auth State
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [admin, setAdmin] = useState<AuthorizedAdminInfo | null>(null);
  const [unauthorizedReason, setUnauthorizedReason] = useState<string>('');

  // Login Form Fields (Google Sign-In primary + Email/Password optional)
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');

  // Database Connection & Save Status
  const [dbStatus, setDbStatus] = useState<DatabaseStatusInfo>(() => getDbStatusSnapshot());

  // Admin Workspace State
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<null | 'menu' | 'homepage'>(null);
  const [previewHomepageDraft, setPreviewHomepageDraft] = useState<HomepageConfig | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);

  const [settings, setSettings] = useState<RestaurantSettings>(EMPTY_RESTAURANT_SETTINGS);
  const [homepage, setHomepage] = useState<HomepageConfig>(DEFAULT_HOMEPAGE_CONFIG);
  const [publishConfig, setPublishConfig] = useState<PublishConfig>({
    isPublished: false,
    version: 0,
    hasUnpublishedChanges: false,
    publishedAtMs: null,
    publishedBy: '',
    lastEditedAtMs: Date.now(),
  });
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [backups, setBackups] = useState<MenuBackup[]>([]);
  const [stats, setStats] = useState<AdminStats>({
    totalCategories: 0,
    totalItems: 0,
    availableItems: 0,
    unavailableItems: 0,
    sampleItems: 0,
    publishedItems: 0,
    hasDraftChanges: false,
  });

  // Signals for quick-opening modals from overview
  const [addCatSignal, setAddCatSignal] = useState(0);
  const [addItemSignal, setAddItemSignal] = useState(0);
  const [externalEditItem, setExternalEditItem] = useState<MenuItem | null>(null);
  const [hasUnsavedFormChanges, setHasUnsavedFormChanges] = useState(false);
  const [pendingTabSwitch, setPendingTabSwitch] = useState<AdminTab | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  useEffect(() => {
    return subscribeDbStatus(setDbStatus);
  }, []);

  useEffect(() => {
    if (!hasUnsavedFormChanges) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedFormChanges]);

  const evaluateUserAuthorization = useCallback(async (user: User | null) => {
    setFirebaseUser(user);
    if (!user) {
      setAdmin(null);
      setUnauthorizedReason('');
      setAuthReady(true);
      return;
    }

    const res = await verifyAuthorizedAdmin(user);
    if (res.authorized) {
      setAdmin({
        uid: user.uid,
        email: user.email || OWNER_ADMIN_EMAIL,
        displayName: user.displayName || user.email || 'Administrator',
        role: res.role || 'admin',
        providerIds: user.providerData.map((p) => p.providerId),
      });
      setUnauthorizedReason('');
    } else {
      setAdmin(null);
      setUnauthorizedReason(
        res.reason ||
          `Signed-in account (${user.email || user.uid}) is not authorized to access this dashboard.`
      );
    }
    setAuthReady(true);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      void evaluateUserAuthorization(user);
    });
    return () => unsub();
  }, [evaluateUserAuthorization]);

  const requestTabChange = (nextTab: AdminTab) => {
    if (nextTab === activeTab) {
      setMobileNavOpen(false);
      return;
    }
    if (hasUnsavedFormChanges) {
      setPendingTabSwitch(nextTab);
      setMobileNavOpen(false);
      return;
    }
    setActiveTab(nextTab);
    setMobileNavOpen(false);
  };

  const loadWorkspace = useCallback(async () => {
    setWorkspaceLoading(true);
    try {
      const data = await fetchAdminWorkspace();
      setSettings({ ...EMPTY_RESTAURANT_SETTINGS, ...data.settings });
      if (data.homepage) setHomepage(data.homepage);
      setPublishConfig(data.publishConfig);
      setCategories(data.categories);
      setItems(data.items);
      setMedia(data.media);
      setBackups(data.backups);
      setStats(data.stats);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load Firebase workspace.';
      notify(msg, 'error');
    } finally {
      setWorkspaceLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    if (authReady && admin) {
      void loadWorkspace();
    }
  }, [authReady, admin, loadWorkspace]);

  const handleRefreshFromDb = async () => {
    await refreshFirebaseConnection();
    await loadWorkspace();
    notify('Synced latest data from Firebase Firestore.');
  };

  const handleRetryLastSave = async () => {
    try {
      const retried = await retryLastFailedOperation();
      if (retried) {
        await loadWorkspace();
        notify('Saved Successfully');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Not Saved — Connection Error', 'error');
    }
  };

  const handleCreateBackup = async (note: string) => {
    try {
      await createMenuBackup(note);
      await loadWorkspace();
      notify('Saved Successfully — Backup snapshot created in Firebase.');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Not Saved — Connection Error while creating backup.',
        'error'
      );
    }
  };

  const handleRestoreBackup = async (backupId: string) => {
    try {
      const res = await restoreMenuBackupFromFirestore(backupId);
      await loadWorkspace();
      notify(
        `Saved Successfully — Restored ${res.categoriesRestored} categories and ${res.itemsRestored} items to draft. Click Publish when ready to push live.`
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Not Saved — Connection Error while restoring backup.',
        'error'
      );
    }
  };

  const handleDeleteBackup = async (backupId: string) => {
    try {
      await deleteBackupFromFirestore(backupId);
      await loadWorkspace();
      notify('Backup snapshot deleted.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete backup.', 'error');
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setAuthSubmitting(true);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const cred = await signInWithPopup(auth, googleProvider);
      await evaluateUserAuthorization(cred.user);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Sign-in popup was closed before completing login.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'This domain is not yet added to Authorized Domains in Firebase Authentication settings.'
        );
      } else {
        setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const cred = await signInWithEmailAndPassword(auth, emailInput.trim(), passwordInput);
      setPasswordInput('');
      await evaluateUserAuthorization(cred.user);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setAuthError(
          'Email/Password sign-in is disabled in Firebase Console. Use Google Sign-In above or enable Email/Password under Authentication → Sign-in method.'
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setAuthError('Invalid email or password.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleResetPasswordEmail = async () => {
    if (!emailInput.trim()) {
      setAuthError('Enter your admin email address first to send a password reset email.');
      return;
    }
    setAuthError('');
    try {
      await sendPasswordResetEmail(auth, emailInput.trim());
      notify(`Password reset email sent to ${emailInput.trim()}.`);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Could not send password reset email.'
      );
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } finally {
      setAdmin(null);
      setFirebaseUser(null);
      setPreviewMode(null);
      notify('Signed out of admin dashboard.', 'info');
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    try {
      const res = await publishAdminMenu();
      await loadWorkspace();
      notify(`Saved Successfully — Website & Menu v${res.version} published live!`);
      setPreviewMode(null);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Not Saved — Connection Error while publishing.',
        'error'
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublish = async () => {
    try {
      await unpublishAdminMenu();
      await loadWorkspace();
      notify('Live menu unpublished.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unpublish failed.', 'error');
    }
  };

  // Auth Loading Screen
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0D0D0C] text-[#F2ECE1] flex items-center justify-center p-6">
        <div className="flex items-center gap-2.5 text-sm text-[#C8B89A]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Verifying Firebase administrator session...</span>
        </div>
      </div>
    );
  }

  // Signed in with an Unauthorized Firebase Account
  if (firebaseUser && !admin) {
    return (
      <div className="min-h-screen bg-[#0D0D0C] text-[#F2ECE1] charcoal-grain flex items-center justify-center p-4">
        <div className="max-w-md w-full border border-[#C8B89A]/30 bg-[#141311] p-8 space-y-5 shadow-2xl">
          <div className="flex items-center gap-2.5 text-amber-300">
            <ShieldAlert className="w-5 h-5" />
            <span className="text-xs uppercase tracking-[0.2em]">Unauthorized Account</span>
          </div>
          <h1 className="font-editorial text-3xl font-semibold">Admin Access Restricted</h1>
          <p className="text-sm text-[#D8CEBE] leading-relaxed">
            You are currently signed in as{' '}
            <span className="text-[#C8B89A] font-medium">
              {firebaseUser.email || firebaseUser.uid}
            </span>
            .
          </p>
          <p className="text-xs text-[#9D9281] leading-relaxed">
            {unauthorizedReason ||
              `Sign in with the owner account (${OWNER_ADMIN_EMAIL}) or ask the owner to add your Firebase UID to the authorized /admins list.`}
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => void evaluateUserAuthorization(firebaseUser)}
              className="px-4 py-2 text-xs border border-[#C8B89A]/35 text-[#F2ECE1] hover:bg-white/5"
            >
              Check Access Again
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="px-4 py-2 text-xs font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF]"
            >
              Sign Out &amp; Switch Account
            </button>
            <button
              type="button"
              onClick={onExitToPublicMenu}
              className="px-4 py-2 text-xs text-[#9D9281] hover:text-[#F2ECE1]"
            >
              Back to Website
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Firebase Admin Sign-In Screen
  if (!admin) {
    return (
      <div className="min-h-screen bg-[#0D0D0C] text-[#F2ECE1] charcoal-grain flex items-center justify-center p-4">
        <div className="max-w-md w-full border border-[#C8B89A]/30 bg-[#141311] p-8 space-y-6 shadow-2xl">
          <div className="flex items-center gap-2.5 text-[#C8B89A]">
            <Lock className="w-5 h-5" />
            <span className="text-xs uppercase tracking-[0.2em]">Protected Portal</span>
          </div>
          <div>
            <h1 className="font-editorial text-3xl font-semibold">Restaurant Admin Login</h1>
            <p className="text-sm text-[#9D9281] mt-2 leading-relaxed">
              Sign in with your authorized administrator account to manage categories, dishes, photos, homepage cards, and Firebase Cloud publishing.
            </p>
          </div>

          {authError && (
            <div className="p-3 border border-red-400/40 bg-red-950/30 text-red-200 text-xs leading-relaxed">
              {authError}
            </div>
          )}

          <div className="space-y-4">
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={authSubmitting}
              className="w-full py-3 px-5 bg-[#C8B89A] text-[#0D0D0C] font-medium text-sm hover:bg-[#DFCFAF] transition-colors disabled:opacity-50 flex items-center justify-center gap-2.5"
            >
              {authSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>{authSubmitting ? 'Signing In...' : 'Sign in with Google (Authorized Admin)'}</span>
            </button>

            <label className="flex items-center gap-2 text-xs text-[#D8CEBE] cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="accent-[#C8B89A]"
              />
              <span>Keep me signed in on this device</span>
            </label>

            <div className="border-t border-[#C8B89A]/15 pt-3">
              <button
                type="button"
                onClick={() => setShowEmailForm((s) => !s)}
                className="text-xs text-[#9D9281] hover:text-[#C8B89A]"
              >
                {showEmailForm ? 'Hide Email & Password sign-in' : 'Or sign in with Email & Password'}
              </button>

              {showEmailForm && (
                <form onSubmit={handleEmailSignIn} className="space-y-3.5 mt-4">
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
                      Admin Email
                    </label>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder={OWNER_ADMIN_EMAIL}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        placeholder="Enter password"
                        className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9D9281] hover:text-[#F2ECE1]"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="submit"
                      disabled={authSubmitting}
                      className="px-4 py-2 text-xs font-medium border border-[#C8B89A]/45 text-[#F2ECE1] hover:bg-white/5 disabled:opacity-50"
                    >
                      Sign In with Email
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResetPasswordEmail()}
                      className="text-xs text-[#C8B89A] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-[#C8B89A]/15 flex items-center justify-between text-xs text-[#8C8170]">
            <span>Secured by Firebase Authentication</span>
            <button
              type="button"
              onClick={onExitToPublicMenu}
              className="text-[#C8B89A] hover:underline"
            >
              Back to Public Site
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Interactive Draft Preview Modes
  if (previewMode === 'homepage') {
    return (
      <LandingHomepage
        settings={settings}
        homepage={previewHomepageDraft || homepage}
        loading={false}
        isPreview
        onExitPreview={() => setPreviewMode(null)}
        onPublishFromPreview={handlePublish}
        onNavigateInternal={(target) => {
          if (target.startsWith('/menu')) {
            setPreviewMode('menu');
          }
        }}
        onNavigateAdmin={() => setPreviewMode(null)}
      />
    );
  }

  if (previewMode === 'menu') {
    return (
      <PublicMenu
        settings={settings}
        config={{ ...publishConfig, isPublished: true }}
        categories={categories}
        items={items}
        loading={false}
        isPreview
        onExitPreview={() => setPreviewMode(null)}
        onPublishFromPreview={handlePublish}
        onNavigateHome={() => setPreviewMode('homepage')}
        onNavigateAdmin={() => setPreviewMode(null)}
      />
    );
  }

  const navItems: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Dashboard & Database', icon: LayoutDashboard },
    { id: 'homepage', label: 'Homepage Management', icon: Home },
    { id: 'publish', label: 'Customer Display / Live', icon: Globe },
    { id: 'categories', label: 'Categories', icon: FolderKanban },
    { id: 'items', label: 'Menu Items', icon: UtensilsCrossed },
    { id: 'bulk', label: 'Excel / CSV Bulk Import', icon: Table2 },
    { id: 'media', label: 'Image Library', icon: Images },
    { id: 'settings', label: 'Restaurant Settings', icon: Settings },
    { id: 'access', label: 'Account Security', icon: SlidersHorizontal },
  ];

  const currencySymbol = settings.currencySymbol || 'Rs.';

  return (
    <div className="min-h-screen bg-[#0D0D0C] text-[#F2ECE1] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-[#C8B89A]/20 bg-[#12110F]">
        <div className="h-16 px-5 border-b border-[#C8B89A]/20 flex items-center gap-3">
          {settings.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt="Logo"
              className="w-8 h-8 object-contain shrink-0"
            />
          ) : (
            <UtensilsCrossed className="w-5 h-5 text-[#C8B89A] shrink-0" />
          )}
          <span className="font-editorial text-xl font-semibold truncate">
            {settings.name || 'Menu Studio'}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((nav) => {
            const Icon = nav.icon;
            const active = activeTab === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => requestTabChange(nav.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm text-left transition-colors ${
                  active
                    ? 'bg-[#C8B89A] text-[#0D0D0C] font-medium'
                    : 'text-[#BFB4A2] hover:text-[#F2ECE1] hover:bg-white/[0.04]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{nav.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#C8B89A]/20 space-y-3 text-xs">
          <div className="truncate text-[#9D9281]" title={admin.email}>
            Admin: <span className="text-[#DFCFAF]">{admin.email}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onExitToPublicMenu}
              className="flex-1 py-2 px-2.5 border border-[#C8B89A]/25 text-[#D8CEBE] hover:bg-white/5 text-center"
            >
              Public Site
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              className="inline-flex items-center gap-1 py-2 px-2.5 border border-[#C8B89A]/25 text-[#9D9281] hover:text-red-300"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/75 flex"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-72 bg-[#12110F] border-r border-[#C8B89A]/25 flex flex-col h-full"
          >
            <div className="h-16 px-5 border-b border-[#C8B89A]/20 flex items-center justify-between">
              <span className="font-editorial text-xl font-semibold truncate">
                {settings.name || 'Menu Studio'}
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1 text-[#9D9281]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((nav) => {
                const Icon = nav.icon;
                const active = activeTab === nav.id;
                return (
                  <button
                    key={nav.id}
                    type="button"
                    onClick={() => requestTabChange(nav.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 text-sm text-left ${
                      active
                        ? 'bg-[#C8B89A] text-[#0D0D0C] font-medium'
                        : 'text-[#BFB4A2] hover:text-[#F2ECE1]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{nav.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#C8B89A]/20 flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={onExitToPublicMenu}
                className="flex-1 py-2 border border-[#C8B89A]/30 text-[#F2ECE1]"
              >
                Public Menu
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="py-2 px-3 border border-red-400/30 text-red-300"
              >
                Logout
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 border-b border-[#C8B89A]/20 bg-[#12110F] px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open admin navigation"
              className="lg:hidden p-2 border border-[#C8B89A]/25 text-[#F2ECE1]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-xs sm:text-sm text-[#9D9281] truncate">
              Admin <span aria-hidden="true">/</span>{' '}
              <span className="text-[#F2ECE1] font-medium">
                {navItems.find((n) => n.id === activeTab)?.label}
              </span>
            </div>

            {/* Compact Live Database Save Indicator */}
            <div className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] border border-[#C8B89A]/20 bg-[#181613] shrink-0">
              {dbStatus.lastSaveError ? (
                <>
                  <AlertTriangle className="w-3 h-3 text-red-400" />
                  <span className="text-red-300">Not Saved</span>
                </>
              ) : dbStatus.connectionState === 'offline' ? (
                <>
                  <WifiOff className="w-3 h-3 text-amber-300" />
                  <span className="text-amber-300">Offline</span>
                </>
              ) : dbStatus.connectionState === 'connecting' ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin text-[#C8B89A]" />
                  <span className="text-[#C8B89A]">Syncing...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                  <span className="text-emerald-300">
                    {dbStatus.lastSavedAtMs ? 'Saved Successfully' : 'Firebase Connected'}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleRefreshFromDb()}
              disabled={workspaceLoading}
              title="Refresh From Database"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-2 text-xs border border-[#C8B89A]/25 text-[#D8CEBE] hover:bg-white/5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${workspaceLoading ? 'animate-spin' : ''}`} />
              <span className="hidden xl:inline">Refresh DB</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPreviewHomepageDraft(homepage);
                setPreviewMode('homepage');
              }}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs sm:text-sm border border-[#C8B89A]/35 text-[#F2ECE1] hover:bg-white/5 whitespace-nowrap"
            >
              <Eye className="w-4 h-4" />
              <span className="hidden sm:inline">Preview Homepage</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode('menu')}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs sm:text-sm border border-[#C8B89A]/35 text-[#F2ECE1] hover:bg-white/5 whitespace-nowrap"
            >
              <Eye className="w-4 h-4" />
              <span className="hidden sm:inline">Preview Menu</span>
            </button>
            <button
              type="button"
              onClick={handlePublish}
              disabled={publishing}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] whitespace-nowrap disabled:opacity-50"
            >
              <Globe className="w-4 h-4" />
              <span>{publishing ? 'Publishing...' : 'Publish'}</span>
            </button>
          </div>
        </header>

        {/* Connection / Save Error Banner with Retry */}
        {dbStatus.lastSaveError && (
          <div className="bg-red-950/50 border-b border-red-400/40 px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs sm:text-sm text-red-200">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{dbStatus.lastSaveError}</span>
            </div>
            <div className="flex items-center gap-2">
              {dbStatus.pendingRetryLabel && (
                <button
                  type="button"
                  onClick={() => void handleRetryLastSave()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium bg-red-300 text-[#0D0D0C] hover:bg-red-200"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry Save
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleRefreshFromDb()}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs border border-red-300/40 text-red-100 hover:bg-red-900/40"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh DB
              </button>
            </div>
          </div>
        )}

        {/* Persistent Publish Status Banner when Draft Changes Exist or Site is Offline */}
        {!workspaceLoading && (publishConfig.hasUnpublishedChanges || !publishConfig.isPublished) && (
          <div className="bg-[#1B1813] border-b border-[#C8B89A]/30 px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs sm:text-sm text-[#DFCFAF]">
              {!publishConfig.isPublished ? (
                <span>
                  <strong className="text-amber-300">Website Unpublished:</strong> Customers cannot view the menu until you publish live.
                </span>
              ) : (
                <span>
                  <strong className="text-[#C8B89A]">Unpublished Draft Changes:</strong> Saved edits are waiting in Firebase draft and not yet live on the public website.
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handlePublish}
              disabled={publishing || hasUnsavedFormChanges}
              title={
                hasUnsavedFormChanges
                  ? 'Save your current form edits first or click Save & Publish Live'
                  : 'Publish saved draft changes to the live website'
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] whitespace-nowrap disabled:opacity-50"
            >
              <Globe className="w-3.5 h-3.5" />
              {publishing ? 'Publishing...' : 'Publish Live Now'}
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto">
          {workspaceLoading && categories.length === 0 && items.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#9D9281]">
              Loading permanent restaurant workspace from Firebase Firestore...
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <AdminOverview
                  categories={categories}
                  items={items}
                  stats={stats}
                  mediaCount={media.length}
                  backups={backups}
                  dbStatus={dbStatus}
                  publishConfig={publishConfig}
                  currencySymbol={currencySymbol}
                  refreshing={workspaceLoading}
                  onNavigateTab={(tab) => requestTabChange(tab)}
                  onOpenAddCategory={() => {
                    requestTabChange('categories');
                    setAddCatSignal((s) => s + 1);
                  }}
                  onOpenAddItem={() => {
                    requestTabChange('items');
                    setAddItemSignal((s) => s + 1);
                  }}
                  onEditItem={(item) => {
                    setExternalEditItem(item);
                    requestTabChange('items');
                  }}
                  onPreviewMenu={() => setPreviewMode('menu')}
                  onPublishMenu={handlePublish}
                  onRefresh={loadWorkspace}
                  onRefreshFromDb={handleRefreshFromDb}
                  onRetryLastError={handleRetryLastSave}
                  onCreateBackup={handleCreateBackup}
                  onRestoreBackup={handleRestoreBackup}
                  onDeleteBackup={handleDeleteBackup}
                  publishing={publishing}
                />
              )}

              {activeTab === 'homepage' && (
                <HomepageManager
                  homepage={homepage}
                  settings={settings}
                  media={media}
                  publishing={publishing}
                  onRefresh={loadWorkspace}
                  onPublishMenu={handlePublish}
                  onPreviewHomepage={(draft) => {
                    setPreviewHomepageDraft(draft);
                    setPreviewMode('homepage');
                  }}
                  onDirtyChange={setHasUnsavedFormChanges}
                />
              )}

              {activeTab === 'publish' && (
                <PublishAndQrStudio
                  settings={settings}
                  publishConfig={publishConfig}
                  publishing={publishing}
                  onPreviewMenu={() => setPreviewMode('menu')}
                  onPublishMenu={handlePublish}
                  onUnpublishMenu={handleUnpublish}
                  onCreateBackup={handleCreateBackup}
                />
              )}

              {activeTab === 'categories' && (
                <CategoryManager
                  categories={categories}
                  items={items}
                  media={media}
                  onRefresh={loadWorkspace}
                  openCreateSignal={addCatSignal}
                />
              )}

              {activeTab === 'items' && (
                <MenuItemManager
                  categories={categories}
                  items={items}
                  media={media}
                  currencySymbol={currencySymbol}
                  onRefresh={loadWorkspace}
                  openCreateSignal={addItemSignal}
                  externalEditItem={externalEditItem}
                  onClearExternalEdit={() => setExternalEditItem(null)}
                />
              )}

              {activeTab === 'bulk' && (
                <BulkManager
                  categories={categories}
                  items={items}
                  currencySymbol={currencySymbol}
                  onRefresh={loadWorkspace}
                />
              )}

              {activeTab === 'media' && (
                <MediaLibrary media={media} onRefresh={loadWorkspace} />
              )}

              {activeTab === 'settings' && (
                <RestaurantSettingsForm
                  settings={settings}
                  media={media}
                  publishing={publishing}
                  onRefresh={loadWorkspace}
                  onPublishMenu={handlePublish}
                  onDirtyChange={setHasUnsavedFormChanges}
                />
              )}

              {activeTab === 'access' && (
                <AdminAccessManager
                  admin={admin}
                  onWorkspaceRefresh={loadWorkspace}
                />
              )}
            </>
          )}
        </main>
      </div>

      <ConfirmModal
        open={pendingTabSwitch !== null}
        title="Discard Unsaved Changes?"
        description="You have unsaved edits on this page. Leaving now without saving will discard your recent changes."
        confirmLabel="Discard & Switch"
        destructive
        onConfirm={() => {
          const target = pendingTabSwitch;
          setPendingTabSwitch(null);
          setHasUnsavedFormChanges(false);
          if (target) setActiveTab(target);
        }}
        onCancel={() => setPendingTabSwitch(null)}
      />
    </div>
  );
}
