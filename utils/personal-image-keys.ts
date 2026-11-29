import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { isImageProvider, type ImageProvider } from '@/utils/image-options';
import { supabaseAdmin } from '@/utils/supabase/admin';

async function masterKey() {
  const path = process.env.PERSONAL_IMAGE_KEY_FILE;
  const encoded = path && isAbsolute(path) ? (await readFile(path, 'utf8')).trim() : '';
  if (!/^[a-f0-9]{64}$/i.test(encoded)) throw new Error('Image credential storage unavailable');
  return Buffer.from(encoded, 'hex');
}

function keyContext(userId: string, provider: ImageProvider) {
  return Buffer.from(userId + ':' + provider);
}

export async function listPersonalImageProviders(userId: string) {
  const { data, error } = await supabaseAdmin.from('personal_image_keys').select('provider').eq('user_id', userId);
  if (error) throw new Error('Could not read image credential status');
  return (data ?? []).map(row => row.provider as unknown).filter(isImageProvider);
}

export async function getPersonalImageKey(userId: string, provider: ImageProvider) {
  const { data, error } = await supabaseAdmin.from('personal_image_keys')
    .select('encrypted_key').eq('user_id', userId).eq('provider', provider).maybeSingle();
  if (error) throw new Error('Could not read the image credential');
  if (!data) return '';

  const [version, nonce, tag, ciphertext] = data.encrypted_key.split('.');
  if (version !== 'v1' || !nonce || !tag || !ciphertext) throw new Error('Invalid image credential record');
  const decipher = createDecipheriv('aes-256-gcm', await masterKey(), Buffer.from(nonce, 'base64url'));
  decipher.setAAD(keyContext(userId, provider));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8');
}

export async function savePersonalImageKey(userId: string, provider: ImageProvider, key: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', await masterKey(), nonce);
  cipher.setAAD(keyContext(userId, provider));
  const ciphertext = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()]);
  const encryptedKey = ['v1', ...[nonce, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64url'))].join('.');

  const { error } = await supabaseAdmin.from('personal_image_keys')
    .upsert({ user_id: userId, provider, encrypted_key: encryptedKey }, { onConflict: 'user_id,provider' });
  if (error) throw new Error('Could not save the image credential');
}

export async function removePersonalImageKey(userId: string, provider: ImageProvider) {
  const { error } = await supabaseAdmin.from('personal_image_keys').delete().eq('user_id', userId).eq('provider', provider);
  if (error) throw new Error('Could not remove the image credential');
}
