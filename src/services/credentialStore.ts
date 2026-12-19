import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CredentialProviderId,
  CredentialSource,
  CredentialStatusSummary,
  ICredentialVault,
} from './credentialVaultContract.ts';

export type TaskCategory =
  | 'general'
  | 'reasoning'
  | 'research'
  | 'creative'
  | 'coding'
  | 'quick'
  | 'emotion'
  | 'agent';

export interface UserAiPreferences {
  primaryModel: string;
  fallbackModel: string;
  taskModels: Partial<Record<TaskCategory, string>>;
  elevenLabsVoiceId: string;
  elevenLabsModelId: string;
  updatedAt: string;
}

interface EncryptedEntry {
  iv: string; // hex (12 bytes)
  tag: string; // hex (16 bytes)
  ciphertext: string; // hex
  mask: string;
  updatedAt: string;
  lastVerifiedAt: string | null;
  lastVerificationOk: boolean | null;
  lastError: string | null;
}

interface VaultFileShape {
  version: 1;
  salt: string; // hex (16 bytes)
  entries: Record<string, Partial<Record<CredentialProviderId, EncryptedEntry>>>;
}

interface PreferencesFileShape {
  version: 1;
  scopes: Record<string, UserAiPreferences>;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const VAULT_FILE = path.join(DATA_DIR, 'credentials.enc.json');
const VAULT_KEY_FILE = path.join(DATA_DIR, '.vault.key');
const PREFS_FILE = path.join(DATA_DIR, 'ai-preferences.json');

export const DEFAULT_OPENROUTER_MODEL = 'openrouter/free';
export const DEFAULT_OPENROUTER_FALLBACK_MODEL = 'openrouter/free';
export const DEFAULT_ELEVENLABS_VOICE_ID = 'onwK4e9ZLuTAKqWW03F9'; // Daniel
export const DEFAULT_ELEVENLABS_MODEL_ID = 'eleven_flash_v2_5';

const MODEL_ID_PATTERN = /^[a-zA-Z0-9._:/-]{2,160}$/;
const ELEVENLABS_VOICE_ID_PATTERN = /^[a-zA-Z0-9]{10,48}$/;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function writeFileSecure(filePath: string, content: string): void {
  ensureDataDir();
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, content, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

function loadMasterSecret(): string {
  const fromEnv = (process.env.CREDENTIAL_ENCRYPTION_KEY ?? '').trim();
  if (fromEnv.length >= 16) {
    return fromEnv;
  }

  ensureDataDir();
  if (fs.existsSync(VAULT_KEY_FILE)) {
    const existing = fs.readFileSync(VAULT_KEY_FILE, 'utf8').trim();
    if (existing.length >= 32) {
      return existing;
    }
  }

  // Local development fallback key generated once via CSPRNG and stored outside git (.data/, 0600).
  // Final Windows desktop build replaces this with Windows Credential Manager / DPAPI.
  const generated = crypto.randomBytes(32).toString('hex');
  writeFileSecure(VAULT_KEY_FILE, generated);
  return generated;
}

function deriveAesKey(saltHex: string): Buffer {
  const master = loadMasterSecret();
  return crypto.scryptSync(master, Buffer.from(saltHex, 'hex'), 32);
}

function loadVault(): VaultFileShape {
  try {
    if (fs.existsSync(VAULT_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(VAULT_FILE, 'utf8')) as VaultFileShape;
      if (parsed && parsed.version === 1 && typeof parsed.salt === 'string' && parsed.entries) {
        return parsed;
      }
    }
  } catch {
    // Re-initialize empty vault if unreadable
  }
  return {
    version: 1,
    salt: crypto.randomBytes(16).toString('hex'),
    entries: {},
  };
}

function saveVault(vault: VaultFileShape): void {
  writeFileSecure(VAULT_FILE, JSON.stringify(vault, null, 2));
}

function encryptSecret(plaintext: string, saltHex: string): { iv: string; tag: string; ciphertext: string } {
  const key = deriveAesKey(saltHex);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    ciphertext: encrypted.toString('hex'),
  };
}

function decryptSecret(entry: EncryptedEntry, saltHex: string): string | null {
  try {
    const key = deriveAesKey(saltHex);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(entry.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(entry.tag, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(entry.ciphertext, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function maskSecretKey(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^postgres(?:ql)?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const dbName = parsed.pathname.replace(/^\//, '') || 'neondb';
      const user = parsed.username ? `${parsed.username.slice(0, 2)}•••` : 'user';
      return `postgresql://${user}:••••@${parsed.hostname}/${dbName}`;
    } catch {
      return 'postgresql://••••';
    }
  }
  const tail = trimmed.slice(-4);
  if (trimmed.startsWith('sk-or-') && trimmed.length >= 12) {
    return `sk-or-••••••••${tail}`;
  }
  if (trimmed.startsWith('sk_') && trimmed.length >= 10) {
    return `sk_••••••••${tail}`;
  }
  if (trimmed.length <= 6) {
    return '••••••';
  }
  return `••••••••${tail}`;
}

export function getEnvFallbackSecret(provider: CredentialProviderId): string | null {
  if (provider === 'openrouter') {
    const val = (process.env.OPENROUTER_API_KEY ?? '').trim();
    if (!val || val === 'MY_OPENROUTER_API_KEY' || val.toLowerCase().startsWith('your_')) {
      return null;
    }
    return val;
  }
  if (provider === 'elevenlabs') {
    const val = (process.env.ELEVENLABS_API_KEY ?? '').trim();
    if (!val || val === 'MY_ELEVENLABS_API_KEY' || val.toLowerCase().startsWith('your_')) {
      return null;
    }
    return val;
  }
  if (provider === 'neon') {
    const val = (process.env.NEON_DATABASE_URL ?? '').trim();
    if (!val || val.toLowerCase().startsWith('your_') || !/^postgres(?:ql)?:\/\//i.test(val)) {
      return null;
    }
    return val;
  }
  return null;
}

export function resolveScopeKey(uid?: string | null): string {
  if (uid && typeof uid === 'string' && uid.trim()) {
    // Hash Firebase UID so scope identifiers in storage files stay compact and safe
    const digest = crypto.createHash('sha256').update(uid.trim()).digest('hex').slice(0, 24);
    return `user_${digest}`;
  }
  return 'local_workspace';
}

export class EncryptedFileCredentialVault implements ICredentialVault {
  getSecret(scopeKey: string, provider: CredentialProviderId): string | null {
    const vault = loadVault();
    const entry = vault.entries[scopeKey]?.[provider];
    if (entry) {
      const decrypted = decryptSecret(entry, vault.salt);
      if (decrypted && decrypted.trim()) {
        return decrypted.trim();
      }
    }
    return getEnvFallbackSecret(provider);
  }

  getVaultOnlySecret(scopeKey: string, provider: CredentialProviderId): string | null {
    const vault = loadVault();
    const entry = vault.entries[scopeKey]?.[provider];
    if (!entry) return null;
    return decryptSecret(entry, vault.salt);
  }

  getSecretSource(scopeKey: string, provider: CredentialProviderId): CredentialSource {
    const vault = loadVault();
    const entry = vault.entries[scopeKey]?.[provider];
    if (entry && decryptSecret(entry, vault.salt)) {
      return 'vault';
    }
    if (getEnvFallbackSecret(provider)) {
      return 'env';
    }
    return 'none';
  }

  setSecret(
    scopeKey: string,
    provider: CredentialProviderId,
    secret: string,
  ): CredentialStatusSummary {
    const clean = secret.trim();
    if (clean.length < 8 || clean.length > 512) {
      throw new Error('API key length looks invalid. Please check the key and try again.');
    }
    const vault = loadVault();
    const encrypted = encryptSecret(clean, vault.salt);
    const now = new Date().toISOString();
    if (!vault.entries[scopeKey]) {
      vault.entries[scopeKey] = {};
    }
    vault.entries[scopeKey]![provider] = {
      ...encrypted,
      mask: maskSecretKey(clean),
      updatedAt: now,
      lastVerifiedAt: null,
      lastVerificationOk: null,
      lastError: null,
    };
    saveVault(vault);
    return this.getStatus(scopeKey, provider);
  }

  removeSecret(scopeKey: string, provider: CredentialProviderId): boolean {
    const vault = loadVault();
    const bucket = vault.entries[scopeKey];
    if (!bucket || !bucket[provider]) {
      return false;
    }
    delete bucket[provider];
    if (Object.keys(bucket).length === 0) {
      delete vault.entries[scopeKey];
    }
    saveVault(vault);
    return true;
  }

  recordVerification(
    scopeKey: string,
    provider: CredentialProviderId,
    ok: boolean,
    error?: string | null,
  ): void {
    const vault = loadVault();
    const entry = vault.entries[scopeKey]?.[provider];
    if (!entry) return;
    entry.lastVerifiedAt = new Date().toISOString();
    entry.lastVerificationOk = ok;
    entry.lastError = ok ? null : (error ?? 'Verification failed.').slice(0, 240);
    saveVault(vault);
  }

  getStatus(scopeKey: string, provider: CredentialProviderId): CredentialStatusSummary {
    const vault = loadVault();
    const entry = vault.entries[scopeKey]?.[provider];
    if (entry && decryptSecret(entry, vault.salt)) {
      return {
        provider,
        configured: true,
        source: 'vault',
        maskedKey: entry.mask,
        updatedAt: entry.updatedAt,
        lastVerifiedAt: entry.lastVerifiedAt,
        lastVerificationOk: entry.lastVerificationOk,
        lastError: entry.lastError,
      };
    }

    const envVal = getEnvFallbackSecret(provider);
    if (envVal) {
      return {
        provider,
        configured: true,
        source: 'env',
        maskedKey: maskSecretKey(envVal),
        updatedAt: null,
        lastVerifiedAt: null,
        lastVerificationOk: null,
        lastError: null,
      };
    }

    return {
      provider,
      configured: false,
      source: 'none',
      maskedKey: null,
      updatedAt: null,
      lastVerifiedAt: null,
      lastVerificationOk: null,
      lastError: null,
    };
  }
}

export const credentialVault = new EncryptedFileCredentialVault();

export function getStorageModeInfo(): {
  mode: 'encrypted-file-vault';
  encryption: 'AES-256-GCM';
  keySource: 'env' | 'local-dev-keyfile';
  desktopTarget: string;
} {
  const fromEnv = (process.env.CREDENTIAL_ENCRYPTION_KEY ?? '').trim();
  return {
    mode: 'encrypted-file-vault',
    encryption: 'AES-256-GCM',
    keySource: fromEnv.length >= 16 ? 'env' : 'local-dev-keyfile',
    desktopTarget: 'Windows Credential Manager / DPAPI (via ICredentialVault)',
  };
}

// --- Per-user non-secret AI & voice preferences ---

function sanitizeModelId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || !MODEL_ID_PATTERN.test(trimmed)) return null;
  return trimmed;
}

function getEnvDefaultPrimaryModel(): string {
  return sanitizeModelId(process.env.OPENROUTER_MODEL) ?? DEFAULT_OPENROUTER_MODEL;
}

function getEnvDefaultVoiceId(): string {
  const raw = (process.env.ELEVENLABS_VOICE_ID ?? '').trim();
  return ELEVENLABS_VOICE_ID_PATTERN.test(raw) ? raw : DEFAULT_ELEVENLABS_VOICE_ID;
}

function getEnvDefaultElevenLabsModel(): string {
  const raw = (process.env.ELEVENLABS_MODEL_ID ?? '').trim();
  return raw && raw.length <= 80 && /^[a-zA-Z0-9._-]+$/.test(raw)
    ? raw
    : DEFAULT_ELEVENLABS_MODEL_ID;
}

function defaultPreferences(): UserAiPreferences {
  return {
    primaryModel: getEnvDefaultPrimaryModel(),
    fallbackModel: DEFAULT_OPENROUTER_FALLBACK_MODEL,
    taskModels: {},
    elevenLabsVoiceId: getEnvDefaultVoiceId(),
    elevenLabsModelId: getEnvDefaultElevenLabsModel(),
    updatedAt: new Date().toISOString(),
  };
}

function loadPrefsFile(): PreferencesFileShape {
  try {
    if (fs.existsSync(PREFS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PREFS_FILE, 'utf8')) as PreferencesFileShape;
      if (parsed && parsed.version === 1 && parsed.scopes) {
        return parsed;
      }
    }
  } catch {
    // Fallback to empty prefs
  }
  return { version: 1, scopes: {} };
}

export function getUserAiPreferences(scopeKey: string): UserAiPreferences {
  const file = loadPrefsFile();
  const saved = file.scopes[scopeKey];
  if (!saved) {
    return defaultPreferences();
  }
  return {
    primaryModel: sanitizeModelId(saved.primaryModel) ?? getEnvDefaultPrimaryModel(),
    fallbackModel: sanitizeModelId(saved.fallbackModel) ?? DEFAULT_OPENROUTER_FALLBACK_MODEL,
    taskModels: saved.taskModels && typeof saved.taskModels === 'object' ? saved.taskModels : {},
    elevenLabsVoiceId:
      typeof saved.elevenLabsVoiceId === 'string' &&
      ELEVENLABS_VOICE_ID_PATTERN.test(saved.elevenLabsVoiceId.trim())
        ? saved.elevenLabsVoiceId.trim()
        : getEnvDefaultVoiceId(),
    elevenLabsModelId:
      typeof saved.elevenLabsModelId === 'string' &&
      /^[a-zA-Z0-9._-]{2,80}$/.test(saved.elevenLabsModelId.trim())
        ? saved.elevenLabsModelId.trim()
        : getEnvDefaultElevenLabsModel(),
    updatedAt: saved.updatedAt ?? new Date().toISOString(),
  };
}

const ALLOWED_TASK_CATEGORIES = new Set<TaskCategory>([
  'general',
  'reasoning',
  'research',
  'creative',
  'coding',
  'quick',
  'emotion',
  'agent',
]);

export function updateUserAiPreferences(
  scopeKey: string,
  patch: Partial<{
    primaryModel: string;
    fallbackModel: string;
    taskModels: Partial<Record<TaskCategory, string>>;
    elevenLabsVoiceId: string;
    elevenLabsModelId: string;
  }>,
): UserAiPreferences {
  const file = loadPrefsFile();
  const current = getUserAiPreferences(scopeKey);

  let nextPrimary = current.primaryModel;
  if (patch.primaryModel !== undefined) {
    const valid = sanitizeModelId(patch.primaryModel);
    if (!valid) {
      throw new Error('Invalid primary model ID format.');
    }
    nextPrimary = valid;
  }

  let nextFallback = current.fallbackModel;
  if (patch.fallbackModel !== undefined) {
    const valid = sanitizeModelId(patch.fallbackModel);
    if (!valid) {
      throw new Error('Invalid fallback model ID format.');
    }
    nextFallback = valid;
  }

  const nextTaskModels: Partial<Record<TaskCategory, string>> = { ...current.taskModels };
  if (patch.taskModels && typeof patch.taskModels === 'object') {
    for (const [k, v] of Object.entries(patch.taskModels)) {
      if (!ALLOWED_TASK_CATEGORIES.has(k as TaskCategory)) continue;
      if (v === '' || v === null) {
        delete nextTaskModels[k as TaskCategory];
      } else {
        const valid = sanitizeModelId(v);
        if (valid) {
          nextTaskModels[k as TaskCategory] = valid;
        }
      }
    }
  }

  let nextVoiceId = current.elevenLabsVoiceId;
  if (patch.elevenLabsVoiceId !== undefined) {
    const trimmed = patch.elevenLabsVoiceId.trim();
    if (!trimmed) {
      nextVoiceId = getEnvDefaultVoiceId();
    } else if (ELEVENLABS_VOICE_ID_PATTERN.test(trimmed)) {
      nextVoiceId = trimmed;
    } else {
      throw new Error('Invalid ElevenLabs Voice ID format.');
    }
  }

  let nextElevenModel = current.elevenLabsModelId;
  if (patch.elevenLabsModelId !== undefined) {
    const trimmed = patch.elevenLabsModelId.trim();
    if (/^[a-zA-Z0-9._-]{2,80}$/.test(trimmed)) {
      nextElevenModel = trimmed;
    }
  }

  const updated: UserAiPreferences = {
    primaryModel: nextPrimary,
    fallbackModel: nextFallback,
    taskModels: nextTaskModels,
    elevenLabsVoiceId: nextVoiceId,
    elevenLabsModelId: nextElevenModel,
    updatedAt: new Date().toISOString(),
  };

  file.scopes[scopeKey] = updated;
  writeFileSecure(PREFS_FILE, JSON.stringify(file, null, 2));
  return updated;
}
