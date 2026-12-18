import {
  Case,
  CaseExportBundle,
  EncryptedPhotoPayload,
  ObservationLog,
  PhotoBlobRecord,
} from '../types/schema';

export interface EncryptedEnvelope {
  format: 'RTI_QUICKLOG_ENC_V1';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-GCM-256';
  salt: string;
  iv: string;
  ciphertext: string;
}

const PBKDF2_ITERATIONS = 200_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  return bytesToBase64(new Uint8Array(buffer));
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const bytes = base64ToBytes(base64);
  return new Blob([bytes], { type: mimeType || 'image/jpeg' });
}

async function deriveAesKey(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBundle(
  bundle: CaseExportBundle,
  password: string
): Promise<EncryptedEnvelope> {
  if (!password || password.length < 4) {
    throw new Error('加密密碼至少需要 4 個字元');
  }

  const saltBuf = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuf);
  crypto.getRandomValues(salt);

  const ivBuf = new ArrayBuffer(12);
  const iv = new Uint8Array(ivBuf);
  crypto.getRandomValues(iv);

  const key = await deriveAesKey(password, salt, PBKDF2_ITERATIONS);
  const plaintext = new TextEncoder().encode(JSON.stringify(bundle));

  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext
  );

  return {
    format: 'RTI_QUICKLOG_ENC_V1',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    cipher: 'AES-GCM-256',
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
}

export async function decryptBundle(
  envelope: EncryptedEnvelope,
  password: string
): Promise<CaseExportBundle> {
  if (!envelope || envelope.format !== 'RTI_QUICKLOG_ENC_V1') {
    throw new Error('檔案格式不正確，請確認為 RTI Quick 加密檔（.enc.json）');
  }

  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  const iterations = envelope.iterations || PBKDF2_ITERATIONS;

  const key = await deriveAesKey(password, salt, iterations);

  try {
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );
    const jsonText = new TextDecoder().decode(plainBuffer);
    const parsed = JSON.parse(jsonText) as CaseExportBundle;
    if (!parsed.caseData || !Array.isArray(parsed.logs)) {
      throw new Error('解密後資料結構異常');
    }
    return parsed;
  } catch {
    throw new Error('解密失敗：密碼錯誤或檔案已損毀');
  }
}

export async function packCaseBundle(
  caseData: Case,
  logs: ObservationLog[],
  photos: PhotoBlobRecord[]
): Promise<CaseExportBundle> {
  const encodedPhotos: EncryptedPhotoPayload[] = [];
  for (const photo of photos) {
    encodedPhotos.push({
      blobId: photo.blobId,
      logId: photo.logId,
      mimeType: photo.mimeType,
      fileName: photo.fileName,
      createdAt: photo.createdAt,
      dataBase64: await blobToBase64(photo.blob),
    });
  }

  return {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    caseData,
    logs,
    photos: encodedPhotos,
  };
}

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
