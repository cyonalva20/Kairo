import { getUserCacheDb } from '../../db/kairoDb';
import type { WardrobeItem } from '../../models/types';
import { isNetworkError, requireSupabaseClient } from '../../supabase/client';
import {
  createSignedMediaUrl,
  deleteMediaFromStorage,
  isDataImageUrl,
  uploadDataImageToStorage,
} from '../../supabase/storage';
import { markSyncError, markSyncOfflineCache, markSyncSuccess } from '../../supabase/syncStatus';
import type { WardrobeRepository } from '../contracts';
import { wardrobeFromRow, wardrobeToRow } from './mappers';

export class SupabaseWardrobeRepository implements WardrobeRepository {
  constructor(private readonly getUserId: () => string) {}

  async listAll(): Promise<WardrobeItem[]> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('wardrobe_items')
        .select('*')
        .eq('user_id', userId)
        .order('fecha_guardado', { ascending: false });
      if (error) throw error;

      const rows = data ?? [];
      const items = await Promise.all(
        rows.map(async (row) => {
          const fotoPath = String(row.foto_path ?? '');
          const signedUrl = fotoPath ? await createSignedMediaUrl(fotoPath) : '';
          return wardrobeFromRow(row, signedUrl);
        })
      );

      await cache.transaction('rw', cache.wardrobeItems, async () => {
        await cache.wardrobeItems.clear();
        if (items.length > 0) await cache.wardrobeItems.bulkPut(items);
      });
      markSyncSuccess();
      return items;
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        return await cache.wardrobeItems.orderBy('fechaGuardado').reverse().toArray();
      }
      markSyncError(err);
      throw err;
    }
  }

  async upsert(item: WardrobeItem): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      let fotoPath = item.fotoPath ?? '';

      // Nunca se guarda base64 pesado en Postgres: se sube al bucket privado `kairo-media`
      if (item.fotoBase64 && isDataImageUrl(item.fotoBase64)) {
        fotoPath = await uploadDataImageToStorage({
          userId,
          folder: 'wardrobe',
          itemId: item.id,
          dataUrl: item.fotoBase64,
        });
      }

      const client = requireSupabaseClient();
      const { error } = await client
        .from('wardrobe_items')
        .upsert(wardrobeToRow(userId, item, fotoPath), { onConflict: 'user_id,id' });
      if (error) throw error;

      const signedUrl = fotoPath ? await createSignedMediaUrl(fotoPath) : item.fotoBase64;
      await cache.wardrobeItems.put({
        ...item,
        fotoPath: fotoPath || undefined,
        fotoBase64: signedUrl,
      });
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.wardrobeItems.put(item);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async remove(id: string): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    const existing = await cache.wardrobeItems.get(id);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('wardrobe_items')
        .delete()
        .eq('user_id', userId)
        .eq('id', id)
        .select('foto_path')
        .maybeSingle();
      if (error) throw error;

      await cache.wardrobeItems.delete(id);
      const pathToDelete = String(data?.foto_path ?? existing?.fotoPath ?? '');
      if (pathToDelete) {
        await deleteMediaFromStorage(pathToDelete);
      }
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.wardrobeItems.delete(id);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }
}
