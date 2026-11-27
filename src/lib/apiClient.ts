import { deleteDoc, doc, getDocFromServer } from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import { db, handleFirestoreError, isPermissionDeniedError, OperationType, storage } from './firebase';
import {
  bulkDeleteItemsInFirestore,
  bulkUpdateItemsInFirestore,
  clearSampleMenuDataInFirestore,
  commitSpreadsheetImportToFirestore,
  createCategoryInFirestore,
  createMenuItemInFirestore,
  deleteCategoryInFirestore,
  deleteMenuItemInFirestore,
  fetchAdminWorkspaceFromFirestore,
  publishMenuToFirestore,
  reorderCategoriesInFirestore,
  reorderItemsInFirestore,
  saveHomepageToFirestore,
  saveSettingsToFirestore,
  unpublishMenuInFirestore,
  updateCategoryInFirestore,
  updateMenuItemInFirestore,
} from './firebaseStore';
import type {
  AdminStats,
  HomepageConfig,
  MediaAsset,
  MenuBackup,
  MenuCategory,
  MenuItem,
  ParsedSpreadsheetRow,
  PublishConfig,
  RestaurantSettings,
} from '../types/menu';

async function spreadsheetApiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...options,
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {
      // Ignore parse failure
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export interface AdminWorkspaceResponse {
  settings: RestaurantSettings;
  publishConfig: PublishConfig;
  homepage: HomepageConfig;
  categories: MenuCategory[];
  items: MenuItem[];
  media: MediaAsset[];
  backups: MenuBackup[];
  stats: AdminStats;
}

export function fetchAdminWorkspace(): Promise<AdminWorkspaceResponse> {
  return fetchAdminWorkspaceFromFirestore();
}

export async function saveAdminSettings(
  settings: RestaurantSettings
): Promise<{ ok: boolean; settings: RestaurantSettings }> {
  const saved = await saveSettingsToFirestore(settings);
  return { ok: true, settings: saved };
}

export async function saveAdminHomepage(
  homepage: HomepageConfig
): Promise<{ ok: boolean; homepage: HomepageConfig }> {
  const saved = await saveHomepageToFirestore(homepage);
  return { ok: true, homepage: saved };
}

export function createCategory(payload: {
  name: string;
  description?: string;
  imageUrl?: string;
  order?: number;
  isActive?: boolean;
  isVisible?: boolean;
}): Promise<{ id: string }> {
  return createCategoryInFirestore(payload);
}

export async function updateCategory(
  id: string,
  payload: Partial<MenuCategory>
): Promise<{ ok: boolean }> {
  await updateCategoryInFirestore(id, payload);
  return { ok: true };
}

export async function deleteCategory(id: string): Promise<{ ok: boolean }> {
  await deleteCategoryInFirestore(id);
  return { ok: true };
}

export async function reorderAdminCategories(orderedIds: string[]): Promise<{ ok: boolean }> {
  await reorderCategoriesInFirestore(orderedIds);
  return { ok: true };
}

export function createMenuItem(
  payload: Omit<MenuItem, 'id' | 'createdAtMs' | 'updatedAtMs'> & { autoClearSamples?: boolean }
): Promise<{ id: string }> {
  return createMenuItemInFirestore(payload);
}

export async function updateMenuItem(
  id: string,
  payload: Partial<MenuItem> & { keepSample?: boolean }
): Promise<{ ok: boolean }> {
  await updateMenuItemInFirestore(id, payload);
  return { ok: true };
}

export async function deleteAdminMenuItem(id: string): Promise<{ ok: boolean }> {
  await deleteMenuItemInFirestore(id);
  return { ok: true };
}

export async function reorderAdminItems(orderedIds: string[]): Promise<{ ok: boolean }> {
  await reorderItemsInFirestore(orderedIds);
  return { ok: true };
}

export function bulkUpdateAdminItems(
  updates: { id: string; patch: Partial<MenuItem> }[]
): Promise<{ ok: boolean; count: number }> {
  return bulkUpdateItemsInFirestore(updates);
}

export function bulkDeleteAdminItems(ids: string[]): Promise<{ ok: boolean; count: number }> {
  return bulkDeleteItemsInFirestore(ids);
}

export async function clearSampleMenuData(): Promise<{ ok: boolean }> {
  await clearSampleMenuDataInFirestore();
  return { ok: true };
}

export function parseSpreadsheetUpload(payload: {
  fileName: string;
  fileBase64: string;
  existingKeys?: string[];
}): Promise<{ rows: ParsedSpreadsheetRow[]; headerError: string | null }> {
  return spreadsheetApiRequest('/api/admin/bulk/parse-spreadsheet', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function commitSpreadsheetImport(payload: {
  rows: ParsedSpreadsheetRow[];
  duplicateStrategy: 'skip' | 'update';
  clearSamples: boolean;
}): Promise<{
  createdCategories: number;
  createdItems: number;
  updatedItems: number;
  skippedDuplicates: number;
}> {
  return commitSpreadsheetImportToFirestore(payload);
}

export async function exportMenuWorkbookBlob(
  categories: MenuCategory[],
  items: MenuItem[]
): Promise<Blob> {
  const res = await fetch('/api/admin/bulk/export.xlsx', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ categories, items }),
  });
  if (!res.ok) {
    throw new Error(`Export failed (${res.status})`);
  }
  return res.blob();
}

export async function deleteAdminMedia(id: string): Promise<{ ok: boolean }> {
  const docRef = doc(db, 'media', id);
  try {
    const snap = await getDocFromServer(docRef);
    const storagePath = snap.exists() ? String(snap.data().storagePath || '') : '';
    await deleteDoc(docRef);
    if (storagePath) {
      await deleteObject(ref(storage, storagePath)).catch(() => undefined);
    }
    return { ok: true };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.DELETE, `media/${id}`);
    }
    throw err;
  }
}

export function publishAdminMenu(): Promise<{ version: number; publishConfig: PublishConfig }> {
  return publishMenuToFirestore();
}

export async function unpublishAdminMenu(): Promise<{ ok: boolean }> {
  await unpublishMenuInFirestore();
  return { ok: true };
}
