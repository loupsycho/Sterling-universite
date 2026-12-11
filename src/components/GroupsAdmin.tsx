import { useEffect, useState } from 'react';
import { ImagePlus, Loader2, RefreshCw, Save } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getDiscordCompatibleImageUrl } from '@/lib/imageUrls';

type Group = { id: string; name: string; group_type: 'personal' | 'mandatory'; category_key: string | null; image_url: string | null };

async function normalizeImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Impossible de préparer cette image.');
    context.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(result => result ? resolve(result) : reject(new Error('Conversion de la photo impossible.')), 'image/jpeg', 0.9);
    });
    return blob;
  } finally {
    bitmap.close();
  }
}

function groupKind(group: Group) {
  if (group.group_type === 'personal') return 'Groupe personnel';
  if (group.category_key === 'students') return 'Groupe obligatoire · Étudiants';
  if (group.category_key === 'staff') return 'Groupe obligatoire · Personnel';
  if (group.category_key?.startsWith('activity:')) return 'Activité extrascolaire';
  if (group.category_key?.startsWith('sonority:')) return 'Sonorité';
  return 'Groupe obligatoire';
}

export default function GroupsAdmin() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, File>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadGroups() {
    setLoading(true);
    setError('');
    const { data, error: loadError } = await supabase
      .from('group_conversations')
      .select('id,name,group_type,category_key,image_url')
      .order('group_type')
      .order('name');
    if (loadError) setError(loadError.message);
    else {
      const rows = (data || []) as Group[];
      setGroups(rows);
      setDrafts(Object.fromEntries(rows.map(group => [group.id, group.image_url || ''])));
    }
    setLoading(false);
  }

  useEffect(() => { void loadGroups(); }, []);

  async function saveImage(group: Group) {
    setSavingId(group.id);
    setError('');
    setNotice('');
    try {
      let imageUrl = drafts[group.id]?.trim() || null;
      const file = files[group.id];
      if (file) {
        if (!file.type.startsWith('image/')) throw new Error('Choisis un fichier image.');
        if (file.size > 12 * 1024 * 1024) throw new Error('La photo doit faire 12 Mo maximum.');
        let normalized: Blob;
        try {
          normalized = await normalizeImage(file);
        } catch {
          throw new Error('Cette photo ne peut pas être lue. Essaie de l’enregistrer en JPG ou PNG avant de la choisir.');
        }
        const path = `${group.id}/${crypto.randomUUID()}.jpg`;
        const { error: uploadError } = await supabase.storage.from('group-images').upload(path, normalized, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' });
        if (uploadError) throw uploadError;
        const { data } = supabase.storage.from('group-images').getPublicUrl(path);
        imageUrl = data.publicUrl;
      }
      const { error: updateError } = await supabase.from('group_conversations').update({ image_url: imageUrl }).eq('id', group.id);
      if (updateError) throw updateError;
      setGroups(current => current.map(item => item.id === group.id ? { ...item, image_url: imageUrl } : item));
      setDrafts(current => ({ ...current, [group.id]: imageUrl || '' }));
      setFiles(current => { const next = { ...current }; delete next[group.id]; return next; });
      setNotice(`Photo du groupe « ${group.name} » enregistrée.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible d’enregistrer la photo.');
    } finally { setSavingId(null); }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.3em] text-gold-300">Sterling Campus</p>
        <h1 className="mt-2 text-3xl font-semibold text-bone-100">Gestion des groupes</h1>
        <p className="mt-2 text-sm text-bone-300">Ajoute ou remplace la photo de chaque conversation. Les changements seront visibles dans les messages de groupe.</p>
      </div>
      <div className="flex justify-end">
        <button onClick={() => void loadGroups()} className="inline-flex items-center gap-2 rounded-lg border border-gold-500/30 px-3 py-2 text-sm text-gold-300"><RefreshCw size={15}/> Actualiser</button>
      </div>
      {error && <p className="rounded-xl border border-red-500/30 bg-red-950/20 p-3 text-sm text-red-300">{error}</p>}
      {notice && <p className="rounded-xl border border-gold-500/30 bg-gold-500/10 p-3 text-sm text-gold-200">{notice}</p>}
      {loading ? <div className="flex items-center gap-2 text-bone-300"><Loader2 className="animate-spin" size={18}/> Chargement des groupes…</div> : groups.length === 0 ? <p className="rounded-xl border border-white/10 p-5 text-bone-300">Aucun groupe trouvé.</p> : (
        <div className="grid gap-4 sm:grid-cols-2">
          {groups.map(group => {
            const selectedFile = files[group.id];
            const preview = selectedFile ? URL.createObjectURL(selectedFile) : drafts[group.id] || group.image_url;
            return (
              <article key={group.id} className="rounded-2xl border border-gold-500/20 bg-ink-900/70 p-4">
                <div className="flex items-center gap-3">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-gold-500/30 bg-black">
                    {preview ? <img src={getDiscordCompatibleImageUrl(preview)} alt={group.name} className="h-full w-full object-cover"/> : <div className="flex h-full items-center justify-center text-gold-300"><ImagePlus/></div>}
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-semibold text-bone-100">{group.name}</h2>
                    <p className="mt-1 text-xs text-gold-300">{groupKind(group)}</p>
                  </div>
                </div>
                <label className="mt-4 block text-xs text-bone-300">Photo du groupe
                  <input type="file" accept="image/*" onChange={event => {
                    const file = event.target.files?.[0];
                    if (file) setFiles(current => ({ ...current, [group.id]: file }));
                  }} className="mt-2 block w-full text-xs text-bone-300 file:mr-3 file:rounded-lg file:border-0 file:bg-gold-500 file:px-3 file:py-2 file:font-semibold file:text-ink-950"/>
                </label>
                <label className="mt-3 block text-xs text-bone-300">Ou coller une URL d’image
                  <input value={drafts[group.id] || ''} onChange={event => setDrafts(current => ({ ...current, [group.id]: event.target.value }))} placeholder="https://…" className="mt-2 w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-sm text-bone-100 outline-none focus:border-gold-400"/>
                </label>
                <button disabled={savingId === group.id} onClick={() => void saveImage(group)} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gold-500 px-4 py-2.5 text-sm font-semibold text-ink-950 disabled:opacity-50">
                  {savingId === group.id ? <Loader2 className="animate-spin" size={16}/> : <Save size={16}/>} Enregistrer la photo
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
