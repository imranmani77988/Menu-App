import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth, OWNER_ADMIN_EMAIL } from '../../lib/firebase';
import {
  addAuthorizedAdmin,
  listAdmins,
  migrateLegacyDataToFirestoreIfFresh,
  removeAuthorizedAdmin,
} from '../../lib/firebaseStore';
import { AdminUser } from '../../types/menu';
import { useToast } from '../ToastProvider';
import { ConfirmModal } from '../ConfirmModal';
import type { AuthorizedAdminInfo } from './AdminDashboard';

interface AdminAccessManagerProps {
  admin: AuthorizedAdminInfo;
  onWorkspaceRefresh?: () => Promise<void>;
}

export function AdminAccessManager({
  admin,
  onWorkspaceRefresh,
}: AdminAccessManagerProps) {
  const { notify } = useToast();
  const [adminsList, setAdminsList] = useState<AdminUser[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const [newUid, setNewUid] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<'admin' | 'owner'>('admin');
  const [addingAdmin, setAddingAdmin] = useState(false);

  const [removeTarget, setRemoveTarget] = useState<AdminUser | null>(null);
  const [removing, setRemoving] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [checkingMigration, setCheckingMigration] = useState(false);

  const isOwner =
    admin.role === 'owner' ||
    admin.email.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase();

  const loadAdminsList = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await listAdmins();
      setAdminsList(list);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load authorized admins.', 'error');
    } finally {
      setLoadingList(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadAdminsList();
  }, [loadAdminsList]);

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUid.trim() || !newEmail.trim()) {
      notify('Firebase UID and email address are required.', 'error');
      return;
    }
    setAddingAdmin(true);
    try {
      await addAuthorizedAdmin({
        uid: newUid.trim(),
        email: newEmail.trim(),
        displayName: newDisplayName.trim() || newEmail.trim(),
        role: newRole,
      });
      setNewUid('');
      setNewEmail('');
      setNewDisplayName('');
      setNewRole('admin');
      await loadAdminsList();
      notify('Saved Successfully — Authorized administrator added to Firebase.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Not Saved — Connection Error', 'error');
    } finally {
      setAddingAdmin(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!removeTarget) return;
    setRemoving(true);
    try {
      await removeAuthorizedAdmin(removeTarget.uid);
      await loadAdminsList();
      setRemoveTarget(null);
      notify('Administrator access removed.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to remove administrator.', 'error');
    } finally {
      setRemoving(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!admin.email) return;
    setSendingReset(true);
    try {
      await sendPasswordResetEmail(auth, admin.email);
      notify(`Password reset email sent to ${admin.email}.`);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to send password reset email.',
        'error'
      );
    } finally {
      setSendingReset(false);
    }
  };

  const handleCheckLegacyMigration = async () => {
    setCheckingMigration(true);
    try {
      const res = await migrateLegacyDataToFirestoreIfFresh({ forceManual: true });
      if (res.migrated && onWorkspaceRefresh) {
        await onWorkspaceRefresh();
      }
      notify(res.message, res.migrated ? 'success' : 'info');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to check legacy database migration.',
        'error'
      );
    } finally {
      setCheckingMigration(false);
    }
  };

  const hasPasswordProvider = admin.providerIds.includes('password');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-3xl font-semibold text-[#F2ECE1]">
          Admin Account &amp; Firebase Security
        </h1>
        <p className="text-sm text-[#9D9281] mt-1">
          Access is enforced server-side by Firebase Authentication and Firestore/Storage Security Rules. Customers on the public menu remain strictly read-only.
        </p>
      </div>

      {/* Active Administrator Summary */}
      <div className="border border-[#C8B89A]/20 bg-[#141311] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[#C8B89A]">
            <ShieldCheck className="w-5 h-5" />
            <h2 className="font-editorial text-xl font-semibold">Active Administrator Session</h2>
          </div>
          <span className="px-2.5 py-1 text-xs border border-emerald-400/35 text-emerald-300 inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {admin.role === 'owner' ? 'Primary Owner' : 'Authorized Admin'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
          <div className="border border-[#C8B89A]/15 bg-[#1B1917] p-3">
            <div className="text-[#9D9281]">Signed-In Email</div>
            <div className="text-[#F2ECE1] font-medium mt-0.5 truncate">{admin.email}</div>
          </div>
          <div className="border border-[#C8B89A]/15 bg-[#1B1917] p-3">
            <div className="text-[#9D9281]">Firebase User UID</div>
            <div className="font-numeric text-[#C8B89A] mt-0.5 truncate">{admin.uid}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-[#8C8170]">
          <span>
            Public website visitors can only read published documents; all writes require verified admin authentication.
          </span>
          {hasPasswordProvider && (
            <button
              type="button"
              disabled={sendingReset}
              onClick={() => void handleSendPasswordReset()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#C8B89A]/35 text-[#DFCFAF] hover:bg-white/5 disabled:opacity-50"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {sendingReset ? 'Sending Email...' : 'Send Password Reset Email'}
            </button>
          )}
        </div>
      </div>

      {/* Authorized Admin Team Roster */}
      <div className="border border-[#C8B89A]/20 bg-[#141311] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#C8B89A]/15 pb-4">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[#C8B89A]" />
            <div>
              <h2 className="font-editorial text-2xl font-semibold">
                Authorized Admin Accounts
              </h2>
              <p className="text-xs text-[#9D9281]">
                Primary owner ({OWNER_ADMIN_EMAIL}) and any delegated staff UIDs stored in Firestore.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadAdminsList()}
            disabled={loadingList}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#C8B89A]/25 text-[#D8CEBE] hover:bg-white/5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {loadingList ? (
          <div className="py-4 text-xs text-[#9D9281]">Loading authorized accounts...</div>
        ) : adminsList.length === 0 ? (
          <div className="p-4 border border-dashed border-[#C8B89A]/20 text-xs text-[#9D9281]">
            Owner account ({OWNER_ADMIN_EMAIL}) is active via Firebase security rules.
          </div>
        ) : (
          <div className="divide-y divide-[#C8B89A]/15 border border-[#C8B89A]/15">
            {adminsList.map((member) => {
              const isPrimaryOwner =
                member.email.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase();
              return (
                <div
                  key={member.uid}
                  className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[#F2ECE1]">
                        {member.displayName || member.email}
                      </span>
                      <span className="uppercase tracking-wider text-[10px] px-2 py-0.5 border border-[#C8B89A]/30 text-[#C8B89A]">
                        {member.role}
                      </span>
                    </div>
                    <div className="text-[#9D9281] truncate">
                      {member.email} · UID: <span className="font-numeric">{member.uid}</span>
                    </div>
                  </div>
                  {isOwner && !isPrimaryOwner && member.uid !== admin.uid && (
                    <button
                      type="button"
                      onClick={() => setRemoveTarget(member)}
                      aria-label={`Revoke admin ${member.email}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-red-400/30 text-red-300 hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Revoke
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {isOwner && (
          <form
            onSubmit={handleAddAdmin}
            className="pt-4 border-t border-[#C8B89A]/15 space-y-4"
          >
            <h3 className="text-xs uppercase tracking-wider text-[#C8B89A] font-medium">
              Grant Admin Access to Another Verified Firebase User
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={newUid}
                onChange={(e) => setNewUid(e.target.value)}
                placeholder="Firebase User UID *"
                className="px-3 py-2 text-xs font-numeric bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
              />
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Verified Email Address *"
                className="px-3 py-2 text-xs bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
              />
              <input
                type="text"
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                placeholder="Manager Name (Optional)"
                className="px-3 py-2 text-xs bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
              />
              <div className="flex gap-2">
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as 'admin' | 'owner')}
                  className="px-2.5 py-2 text-xs bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                >
                  <option value="admin">Admin</option>
                  <option value="owner">Owner</option>
                </select>
                <button
                  type="submit"
                  disabled={addingAdmin}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {addingAdmin ? 'Saving...' : 'Add Admin'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Non-Destructive Legacy Import Verification */}
      <div className="border border-[#C8B89A]/20 bg-[#141311] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Database className="w-5 h-5 text-[#C8B89A] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="font-editorial text-xl font-semibold">Legacy Data Migration Guard</h2>
            <p className="text-xs text-[#9D9281]">
              Checks whether Firestore is empty and safely imports any legacy restaurant records once. Never overwrites existing Firebase data.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={checkingMigration}
          onClick={() => void handleCheckLegacyMigration()}
          className="px-4 py-2 text-xs border border-[#C8B89A]/35 text-[#DFCFAF] hover:bg-white/5 disabled:opacity-50 whitespace-nowrap self-start sm:self-auto"
        >
          {checkingMigration ? 'Checking...' : 'Check Migration Status'}
        </button>
      </div>

      <ConfirmModal
        open={Boolean(removeTarget)}
        title={`Revoke Admin Access for ${removeTarget?.email}?`}
        description="This user will immediately lose permission to edit categories, dishes, settings, or publish changes."
        confirmLabel="Revoke Access"
        destructive
        busy={removing}
        onConfirm={handleConfirmRemove}
        onCancel={() => setRemoveTarget(null)}
      />
    </div>
  );
}
