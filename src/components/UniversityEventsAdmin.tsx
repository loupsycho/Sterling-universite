import { useEffect, useState, type FormEvent, type ChangeEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { getDiscordCompatibleImageUrl } from '@/lib/imageUrls';
import UniversityEventVotingAdmin from '@/components/UniversityEventVotingAdmin';

type EventRow = {
  id: string;
  title: string;
  description: string | null;
  banner_url: string | null;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  status: 'scheduled' | 'active' | 'completed' | 'cancelled';
  voting_open: boolean;
};

const BUCKET = 'university-event-posters';

const localInput = (value?: string | null) => {
  const date = value ? new Date(value) : new Date();
  const pad = (number: number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

async function normalizeImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Impossible de préparer cette image.');
    context.drawImage(bitmap, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        result => result
          ? resolve(result)
          : reject(new Error('Conversion de la photo impossible.')),
        'image/jpeg',
        0.9,
      );
    });
  } finally {
    bitmap.close();
  }
}

function storagePathFromPublicUrl(url: string) {
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  const index = url.indexOf(marker);
  if (index < 0) return null;
  try {
    return decodeURIComponent(url.slice(index + marker.length));
  } catch {
    return url.slice(index + marker.length);
  }
}

export default function UniversityEventsAdmin() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [banner, setBanner] = useState('');
  const [start, setStart] = useState(localInput());
  const [end, setEnd] = useState('');
  const [location, setLocation] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState('');

  async function load() {
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from('university_events')
      .select('id,title,description,banner_url,starts_at,ends_at,location,status,voting_open')
      .order('starts_at');
    if (loadError) setError('Impossible de charger les événements.');
    else setEvents((data || []) as EventRow[]);
    setLoading(false);
  }

  useEffect(() => {
    void load();
    const channel = supabase
      .channel('admin-university-events')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'university_events' }, () => {
        void load();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    if (!image) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  function reset() {
    setEditing(null);
    setTitle('');
    setDescription('');
    setBanner('');
    setStart(localInput());
    setEnd('');
    setLocation('');
    setImage(null);
    setPreview('');
    setError('');
  }

  function edit(event: EventRow) {
    setEditing(event.id);
    setTitle(event.title);
    setDescription(event.description || '');
    setBanner(event.banner_url || '');
    setStart(localInput(event.starts_at));
    setEnd(event.ends_at ? localInput(event.ends_at) : '');
    setLocation(event.location || '');
    setImage(null);
    setPreview(event.banner_url || '');
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function chooseImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] || null;
    if (!file) {
      setImage(null);
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choisis une image JPG, PNG ou WEBP.');
      event.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('L’image ne doit pas dépasser 10 Mo.');
      event.target.value = '';
      return;
    }
    setError('');
    setImage(file);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !start) {
      setError('Ajoute au minimum un titre et une date.');
      return;
    }
    if (end && new Date(end) < new Date(start)) {
      setError('La fin doit être après le début.');
      return;
    }

    setSaving(true);
    setError('');
    const payload = {
      title: title.trim(),
      description: description.trim() || null,
      starts_at: new Date(start).toISOString(),
      ends_at: end ? new Date(end).toISOString() : null,
      location: location.trim() || null,
    };
    let eventId = editing;
    const oldBanner = banner;

    try {
      if (eventId) {
        const { error: updateError } = await supabase
          .from('university_events')
          .update(payload)
          .eq('id', eventId);
        if (updateError) throw updateError;
      } else {
        const { data, error: insertError } = await supabase
          .from('university_events')
          .insert(payload)
          .select('id')
          .single();
        if (insertError) throw insertError;
        eventId = data.id;
        // Keep the new event in edit mode if the poster upload needs to be retried.
        setEditing(eventId);
      }

      if (image && eventId) {
        let normalized: Blob;
        try {
          normalized = await normalizeImage(image);
        } catch {
          await load();
          setEditing(eventId);
          setError('L’événement est enregistré, mais cette photo ne peut pas être préparée. Essaie de l’enregistrer en JPG ou PNG puis de la sélectionner à nouveau.');
          return;
        }

        const path = `${eventId}/${crypto.randomUUID()}.jpg`;
        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(path, normalized, {
            upsert: false,
            contentType: 'image/jpeg',
            cacheControl: '3600',
          });

        if (uploadError) {
          await load();
          setEditing(eventId);
          setError(`L’événement est bien enregistré, mais l’affiche n’a pas pu être envoyée : ${uploadError.message}. Tu peux réessayer sans recréer l’événement.`);
          return;
        }

        const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
        const { error: urlError } = await supabase
          .from('university_events')
          .update({ banner_url: data.publicUrl })
          .eq('id', eventId);

        if (urlError) {
          await supabase.storage.from(BUCKET).remove([path]);
          throw urlError;
        }

        const oldPath = oldBanner ? storagePathFromPublicUrl(oldBanner) : null;
        if (oldPath) await supabase.storage.from(BUCKET).remove([oldPath]);
      } else if (!banner && oldBanner && eventId) {
        const { error: clearError } = await supabase
          .from('university_events')
          .update({ banner_url: null })
          .eq('id', eventId);
        if (clearError) throw clearError;
        const oldPath = storagePathFromPublicUrl(oldBanner);
        if (oldPath) await supabase.storage.from(BUCKET).remove([oldPath]);
      }

      await load();
      reset();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(id: string, status: EventRow['status']) {
    const { error: statusError } = await supabase
      .from('university_events')
      .update({ status })
      .eq('id', id);
    if (statusError) setError('Impossible de modifier le statut.');
    else await load();
  }

  async function remove(id: string) {
    if (!window.confirm('Supprimer définitivement cet événement ?')) return;
    const { error: deleteError } = await supabase
      .from('university_events')
      .delete()
      .eq('id', id);
    if (deleteError) setError('Impossible de supprimer cet événement.');
    else await load();
  }

  const input = 'mt-1 w-full rounded-lg border border-white/10 bg-ink-950 px-3 py-3 text-sm text-bone-100 outline-none focus:border-gold-400';

  return (
    <section className="space-y-7">
      <header>
        <p className="text-xs uppercase tracking-[0.35em] text-gold-300">Sterling University</p>
        <h1 className="mt-3 text-3xl font-semibold text-bone-100">Gestion des événements</h1>
        <p className="mt-2 text-sm text-bone-400">Crée, programme et pilote les événements du campus.</p>
      </header>

      <form onSubmit={save} className="space-y-4 rounded-2xl border border-gold-500/30 bg-ink-900/70 p-5">
        <h2 className="text-xl font-semibold text-gold-300">{editing ? 'Modifier un événement' : 'Créer un événement'}</h2>
        <label className="block text-sm text-bone-200">
          Titre
          <input className={input} value={title} onChange={event => setTitle(event.target.value)} maxLength={100} required placeholder="Ex. Bal de l’hiver" />
        </label>
        <label className="block text-sm text-bone-200">
          Description
          <textarea className={input} rows={4} value={description} onChange={event => setDescription(event.target.value)} placeholder="Présente l’événement aux étudiants…" />
        </label>

        <div className="space-y-3">
          <label className="block text-sm text-bone-200">
            Affiche de l’événement
            <input
              className={input + ' file:mr-3 file:rounded-lg file:border-0 file:bg-gold-500 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-ink-950'}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={chooseImage}
            />
          </label>
          <p className="text-xs text-bone-400">JPG, PNG ou WEBP · 10 Mo maximum. L’image sera préparée puis stockée directement sur Sterling.</p>
          {preview && (
            <div className="space-y-2">
              <img src={getDiscordCompatibleImageUrl(preview)} alt="Aperçu de l’affiche" className="max-h-64 w-full rounded-xl border border-gold-500/20 object-cover" />
              <button
                type="button"
                onClick={() => {
                  setImage(null);
                  setBanner('');
                  setPreview('');
                }}
                className="rounded-lg border border-red-500/30 px-3 py-2 text-xs text-red-300"
              >
                Supprimer l’affiche
              </button>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm text-bone-200">
            Date et heure de début
            <input className={input} type="datetime-local" value={start} onChange={event => setStart(event.target.value)} required />
          </label>
          <label className="block text-sm text-bone-200">
            Date et heure de fin
            <input className={input} type="datetime-local" value={end} onChange={event => setEnd(event.target.value)} />
          </label>
        </div>
        <label className="block text-sm text-bone-200">
          Lieu
          <input className={input} value={location} onChange={event => setLocation(event.target.value)} placeholder="Grand hall de Sterling…" />
        </label>

        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button disabled={saving} className="rounded-xl bg-gold-500 px-5 py-3 text-sm font-semibold text-ink-950 disabled:opacity-50">
            {saving ? 'Enregistrement…' : editing ? 'Enregistrer les modifications' : 'Programmer l’événement'}
          </button>
          {editing && (
            <button type="button" onClick={reset} className="rounded-xl border border-white/20 px-5 py-3 text-sm text-bone-200">
              Annuler
            </button>
          )}
        </div>
      </form>

      <div>
        <h2 className="mb-4 text-xl font-semibold text-gold-300">Événements programmés et archives</h2>
        {loading ? (
          <p className="text-sm text-bone-400">Chargement…</p>
        ) : events.length === 0 ? (
          <p className="rounded-xl border border-white/10 p-5 text-sm text-bone-400">Aucun événement enregistré.</p>
        ) : (
          <div className="space-y-3">
            {events.map(event => (
              <article key={event.id} className="rounded-xl border border-gold-500/20 bg-ink-900/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 gap-3">
                    {event.banner_url && <img src={getDiscordCompatibleImageUrl(event.banner_url)} alt="" className="h-16 w-16 rounded-lg object-cover" />}
                    <div>
                      <p className="font-semibold text-bone-100">{event.title}</p>
                      <p className="mt-1 text-xs text-bone-400">{new Date(event.starts_at).toLocaleString('fr-FR')} · {event.location || 'Lieu à préciser'}</p>
                      <p className="mt-2 text-xs text-gold-300">
                        {event.status === 'scheduled' ? 'À venir' : event.status === 'active' ? 'En cours' : event.status === 'completed' ? 'Archivé' : 'Annulé'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => edit(event)} className="rounded-lg border border-gold-500/30 px-3 py-2 text-xs text-gold-300">Modifier</button>
                    {event.status !== 'active' && event.status !== 'completed' && (
                      <button onClick={() => void setStatus(event.id, 'active')} className="rounded-lg border border-green-500/30 px-3 py-2 text-xs text-green-300">Activer</button>
                    )}
                    {event.status !== 'completed' && (
                      <button onClick={() => void setStatus(event.id, 'completed')} className="rounded-lg border border-white/20 px-3 py-2 text-xs text-bone-300">Clôturer</button>
                    )}
                    {event.status !== 'cancelled' && (
                      <button onClick={() => void setStatus(event.id, 'cancelled')} className="rounded-lg border border-red-500/30 px-3 py-2 text-xs text-red-300">Annuler</button>
                    )}
                    <button onClick={() => void remove(event.id)} className="rounded-lg border border-red-500/30 px-3 py-2 text-xs text-red-300">Supprimer</button>
                  </div>
                </div>
                <details className="mt-4">
                  <summary className="cursor-pointer rounded-lg border border-gold-500/20 px-3 py-3 text-sm font-semibold text-gold-300">Ouvrir la gestion des votes</summary>
                  <UniversityEventVotingAdmin eventId={event.id} endsAt={event.ends_at} votingOpen={event.voting_open} onChanged={() => void load()} />
                </details>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
