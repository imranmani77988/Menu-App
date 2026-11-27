import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, handleFirestoreError, isPermissionDeniedError, OperationType, storage } from './firebase';
import { MediaAsset } from '../types/menu';

export interface CropAdjustOptions {
  zoom: number;
  offsetX: number;
  offsetY: number;
  brightness: number;
  contrast: number;
  aspectRatio?: number;
  preserveTransparency?: boolean;
  maxDimension?: number;
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for processing.'));
    img.src = src;
  });
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Unable to read selected image file.'));
    reader.readAsDataURL(file);
  });
}

export async function renderCroppedOptimizedImage(
  sourceDataUrl: string,
  options: CropAdjustOptions
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number; mimeType: string }> {
  const img = await loadImageElement(sourceDataUrl);
  const maxDim = options.maxDimension ?? (options.preserveTransparency ? 512 : 900);
  const naturalAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const targetAspect = options.aspectRatio ?? naturalAspect;

  let outWidth: number;
  let outHeight: number;

  if (targetAspect >= 1) {
    outWidth = Math.min(maxDim, Math.max(320, Math.round(maxDim)));
    outHeight = Math.round(outWidth / targetAspect);
  } else {
    outHeight = Math.min(maxDim, Math.max(320, Math.round(maxDim)));
    outWidth = Math.round(outHeight * targetAspect);
  }

  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }

  if (!options.preserveTransparency) {
    ctx.fillStyle = '#11100F';
    ctx.fillRect(0, 0, outWidth, outHeight);
  } else {
    ctx.clearRect(0, 0, outWidth, outHeight);
  }

  ctx.filter = `brightness(${options.brightness}%) contrast(${options.contrast}%)`;

  const coverScale = Math.max(outWidth / img.naturalWidth, outHeight / img.naturalHeight);
  const drawScale = coverScale * options.zoom;
  const drawW = img.naturalWidth * drawScale;
  const drawH = img.naturalHeight * drawScale;

  const cx = outWidth / 2 + (options.offsetX / 100) * outWidth * 0.5;
  const cy = outHeight / 2 + (options.offsetY / 100) * outHeight * 0.5;

  ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);

  const mimeType = options.preserveTransparency ? 'image/png' : 'image/webp';
  let quality = options.preserveTransparency ? undefined : 0.82;

  let dataUrl = canvas.toDataURL(mimeType, quality);

  if (!options.preserveTransparency) {
    let attempts = 0;
    while (dataUrl.length > 260000 && attempts < 4 && (quality ?? 0.8) > 0.4) {
      quality = (quality ?? 0.82) - 0.12;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
      attempts++;
    }
  } else if (dataUrl.length > 420000) {
    const scaleCanvas = document.createElement('canvas');
    scaleCanvas.width = Math.round(outWidth * 0.7);
    scaleCanvas.height = Math.round(outHeight * 0.7);
    const sCtx = scaleCanvas.getContext('2d');
    if (sCtx) {
      sCtx.drawImage(canvas, 0, 0, scaleCanvas.width, scaleCanvas.height);
      dataUrl = scaleCanvas.toDataURL('image/png');
    }
  }

  const res = await fetch(dataUrl);
  const blob = await res.blob();

  return {
    blob,
    dataUrl,
    width: outWidth,
    height: outHeight,
    mimeType: blob.type || mimeType,
  };
}

function extensionFromMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('gif')) return 'gif';
  return 'webp';
}

export async function uploadOptimizedMedia(params: {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  mimeType: string;
  fileName: string;
  usage: MediaAsset['usage'];
}): Promise<MediaAsset> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in as an administrator to upload images.');
  }

  const id = `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const safeName =
    params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'image.webp';
  const ext = extensionFromMime(params.mimeType);
  const storagePath = `restaurant/${params.usage}/${id}.${ext}`;
  const storageRef = ref(storage, storagePath);

  let downloadUrl = '';
  try {
    await uploadBytes(storageRef, params.blob, {
      contentType: params.mimeType,
      cacheControl: 'public, max-age=31536000',
    });
    downloadUrl = await getDownloadURL(storageRef);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Firebase Storage upload failed (${code || 'error'}): ${detail}. Ensure Firebase Storage is enabled in your Firebase Console and storage.rules allows admin writes.`
    );
  }

  const mediaDoc = {
    id,
    name: safeName,
    url: downloadUrl,
    storagePath,
    mimeType: params.mimeType.slice(0, 60),
    sizeBytes: params.blob.size,
    width: params.width,
    height: params.height,
    usage: params.usage,
    uploadedBy: user.uid,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'media', id), mediaDoc);
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.CREATE, `media/${id}`);
    }
    throw err;
  }

  return {
    id,
    name: safeName,
    url: downloadUrl,
    storagePath,
    mimeType: params.mimeType,
    sizeBytes: params.blob.size,
    width: params.width,
    height: params.height,
    usage: params.usage,
    uploadedBy: user.uid,
    createdAtMs: Date.now(),
  };
}
