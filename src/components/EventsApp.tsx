import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { getDiscordCompatibleImageUrl } from '@/lib/imageUrls';

type EventRow = {
  id: string; title: string; description: string | null; banner_url: string | null;
  starts_at: string; ends_at: string | null; location: string | null;
  status: 'scheduled' | 'active' | 'completed' | 'cancelled';
};
type Invitation = {
  id: string; event_id: string; inviter_character_id: string; invitee_character_id: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
};
type CharacterOption = { id: string; first_name: string | null; name: string; character_type: string | null; avatar_url: string | null };
type Outfit = { id: string; event_id: string; character_id: string; image_url: string; caption: string | null; characters?: { first_name: string | null; name: string } | null };
type Props = { characterId: string; characterType: string | null };

function dateLabel(value: string) {
  return new Date(value).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' });
}
function countdown(value: string, now: number) {
  const ms = Math.max(0, new Date(value).getTime() - now);
  return { days: Math.floor(ms / 86400000), hours: Math.floor(ms % 86400000 / 3600000), minutes: Math.floor(ms % 3600000 / 60000), seconds: Math.floor(ms % 60000 / 1000) };
}
function characterLabel(character?: CharacterOption | null) {
  return character ? [character.first_name, character.name].filter(Boolean).join(' ') : 'Personnage';
}
function storagePath(url: string) {
  const marker = '/storage/v1/object/public/university-event-outfits/';
  const index = url.indexOf(marker);
  return index < 0 ? null : decodeURIComponent(url.slice(index + marker.length).split('?')[0]);
}

export default function EventsApp({ characterId, characterType }: Props) {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [tab, setTab] = useState<'upcoming' | 'preparation' | 'archives'>('upcoming');
  const [characters, setCharacters] = useState<CharacterOption[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [selectedPartner, setSelectedPartner] = useState('');
  const [partnerBusy, setPartnerBusy] = useState(false);
  const [outfitBusy, setOutfitBusy] = useState(false);
  const [outfitError, setOutfitError] = useState('');
  const [outfitMessage, setOutfitMessage] = useState('');
  const [caption, setCaption] = useState('');
  const [currentOutfit, setCurrentOutfit] = useState<Outfit | null>(null);
  const [preparationSubtab, setPreparationSubtab] = useState<'invitation' | 'outfit' | 'vote'>('invitation');
  const [selectedOutfitCharacter, setSelectedOutfitCharacter] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function loadEventData() {
    const [{ data: eventData, error: eventError }, { data: characterData }, { data: invitationData }, { data: outfitData }] = await Promise.all([
      supabase.from('university_events').select('id,title,description,banner_url,starts_at,ends_at,location,status').neq('status','cancelled').order('starts_at'),
      supabase.from('characters').select('id,first_name,name,character_type,avatar_url').order('first_name'),
      supabase.from('event_partner_invitations').select('id,event_id,inviter_character_id,invitee_character_id,status'),
      supabase.from('event_outfits').select('id,event_id,character_id,image_url,caption,order_index').order('order_index', { ascending: true }),
    ]);
    if (eventError) setError('Impossible de charger les événements.');
    else { setError(''); setEvents((eventData || []) as EventRow[]); }
    setCharacters((characterData || []) as CharacterOption[]);
    setInvitations((invitationData || []) as Invitation[]);
    setOutfits((outfitData || []) as Outfit[]);
    setLoading(false);
  }

  useEffect(() => {
    let alive = true;
    async function load() {
      if (!alive) return;
      await loadEventData();
    }
    void load();
    const channel = supabase.channel('university-events-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'university_events' }, () => { void load(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_partner_invitations' }, () => { void loadEventData(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_outfits' }, () => { void loadEventData(); })
      .subscribe();
    return () => { alive = false; supabase.removeChannel(channel); };
  }, [characterType]);

  const activeEvent = useMemo(() => events.find(event => {
    if (event.status === 'completed') return false;
    const start = new Date(event.starts_at).getTime();
    const end = event.ends_at ? new Date(event.ends_at).getTime() : Number.POSITIVE_INFINITY;
    return now >= start && now <= end;
  }), [events, now]);
  const upcoming = events.filter(event => event.status !== 'completed' && (event.status === 'active' || !event.ends_at || new Date(event.ends_at).getTime() >= now) && new Date(event.starts_at).getTime() > now || event.id === activeEvent?.id);
  const archives = events.filter(event => event.status === 'completed' || (event.ends_at && new Date(event.ends_at).getTime() < now));
  const preparationEvent = upcoming.find(event => new Date(event.starts_at).getTime() > now) || activeEvent || null;

  const myInvitations = invitations.filter(item => item.event_id === preparationEvent?.id && (item.inviter_character_id === characterId || item.invitee_character_id === characterId));
  const accepted = myInvitations.find(item => item.status === 'accepted');
  const acceptedPartnerId = accepted ? (accepted.inviter_character_id === characterId ? accepted.invitee_character_id : accepted.inviter_character_id) : null;
  const acceptedPartnerships = invitations.filter(item => item.event_id === preparationEvent?.id && item.status === 'accepted');
  const acceptedPartner = characters.find(item => item.id === acceptedPartnerId);
  const canChoosePartner = !!preparationEvent && new Date(preparationEvent.starts_at).getTime() > now && preparationEvent.status !== 'completed';
  const canSubmitOutfit = !!activeEvent && now >= new Date(activeEvent.starts_at).getTime() && (!activeEvent.ends_at || now <= new Date(activeEvent.ends_at).getTime());
  const myOutfits = outfits.filter(item => item.event_id === activeEvent?.id && item.character_id === characterId).sort((a, b) => a.order_index - b.order_index);
  const eventOutfits = outfits.filter(item => item.event_id === activeEvent?.id);
  const outfitCharacters = [...new Set(eventOutfits.map(item => item.character_id))].map(id => ({ character: characters.find(item => item.id === id), photos: eventOutfits.filter(item => item.character_id === id).sort((a, b) => a.order_index - b.order_index) })).filter(item => item.character);

  async function savePartner(partnerId: string | null) {
    if (!preparationEvent || partnerBusy) return;
    setPartnerBusy(true);
    setError('');
    const { error: saveError } = await supabase.rpc('set_event_partner', {
      p_event_id: preparationEvent.id,
      p_character_id: characterId,
      p_partner_character_id: partnerId,
    });
    if (saveError) setError(saveError.message);
    else {
      setSelectedPartner('');
      await loadEventData();
    }
    setPartnerBusy(false);
  }

  async function submitOutfit(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    if (!files.length || !activeEvent || !canSubmitOutfit) return;
    setOutfitError(''); setOutfitMessage('');
    const remaining = 4 - myOutfits.length;
    if (files.length > remaining) { setOutfitError('Tu peux encore ajouter ' + remaining + ' photo(s) maximum.'); event.target.value = ''; return; }
    if (files.some(file => !['image/jpeg','image/png','image/webp'].includes(file.type))) { setOutfitError('Choisis uniquement des images JPG, PNG ou WEBP.'); event.target.value = ''; return; }
    if (files.some(file => file.size > 10 * 1024 * 1024)) { setOutfitError('Chaque photo ne doit pas dépasser 10 Mo.'); event.target.value = ''; return; }
    setOutfitBusy(true);
    const uploadedPaths: string[] = [];
    const rows: { event_id: string; character_id: string; image_url: string; caption: null; order_index: number }[] = [];
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      const path = activeEvent.id + '/' + characterId + '/' + crypto.randomUUID() + '.' + extension;
      const { error: uploadError } = await supabase.storage.from('university-event-outfits').upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) { if (uploadedPaths.length) await supabase.storage.from('university-event-outfits').remove(uploadedPaths); setOutfitError(uploadError.message); setOutfitBusy(false); event.target.value = ''; return; }
      uploadedPaths.push(path);
      const { data } = supabase.storage.from('university-event-outfits').getPublicUrl(path);
      rows.push({ event_id: activeEvent.id, character_id: characterId, image_url: data.publicUrl, caption: null, order_index: myOutfits.length + index });
    }
    const { error: saveError } = await supabase.from('event_outfits').insert(rows);
    if (saveError) { await supabase.storage.from('university-event-outfits').remove(uploadedPaths); setOutfitError(saveError.message); }
    else { setOutfitMessage('Tes photos ont bien été déposées !'); await loadEventData(); }
    setOutfitBusy(false); event.target.value = '';
  }

  async function deleteOutfit(outfit: Outfit) {
    if (outfit.character_id !== characterId || outfitBusy) return;
    setOutfitBusy(true); setOutfitError('');
    const { error: deleteError } = await supabase.from('event_outfits').delete().eq('id', outfit.id);
    if (deleteError) setOutfitError(deleteError.message);
    else { const path = storagePath(outfit.image_url); if (path) await supabase.storage.from('university-event-outfits').remove([path]); setOutfitMessage('Photo supprimée.'); await loadEventData(); }
    setOutfitBusy(false);
  }

  function card(event: EventRow, isActive = false) {
    const time = countdown(event.starts_at, now);
    return <article key={event.id} className="overflow-hidden rounded-2xl border border-gold-500/30 bg-ink-900/70">
      {event.banner_url && <img src={getDiscordCompatibleImageUrl(event.banner_url)} alt="" className="h-48 w-full object-cover" />}
      <div className="p-5">
        <p className="text-[10px] uppercase tracking-[0.3em] text-gold-300">{isActive ? 'Événement en cours' : 'À venir'}</p>
        <h2 className="mt-2 font-display text-2xl font-semibold text-bone-100">{event.title}</h2>
        {event.description && <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-bone-300">{event.description}</p>}
        <div className="mt-4 space-y-1 text-sm text-bone-300">
          <p>📅 Début : {dateLabel(event.starts_at)}</p>
          <p>🏁 Fin : {event.ends_at ? dateLabel(event.ends_at) : 'Date de fin non définie'}</p>
          {event.location && <p>📍 {event.location}</p>}
        </div>
        {!isActive && <div className="mt-5 grid grid-cols-4 gap-2 text-center">{[['Jours',time.days],['Heures',time.hours],['Minutes',time.minutes],['Secondes',time.seconds]].map(([label,n])=><div key={String(label)} className="rounded-xl border border-gold-500/20 bg-ink-950 p-2"><p className="text-xl font-semibold text-gold-300">{String(n).padStart(2,'0')}</p><p className="text-[10px] text-bone-400">{label}</p></div>)}</div>}
      </div>
    </article>;
  }

  if (loading) return <p className="py-12 text-center text-sm text-bone-300">Chargement des événements…</p>;

  return <section className="space-y-6">
    <header>
      <p className="text-xs uppercase tracking-[0.35em] text-gold-300">Sterling University</p>
      <h1 className="mt-3 text-3xl font-semibold text-bone-100">Événements</h1>
      <p className="mt-2 text-sm text-bone-400">Les rendez-vous qui font vivre le campus.</p>
    </header>
    <nav className="grid grid-cols-3 gap-2 rounded-xl border border-gold-500/20 bg-ink-900/60 p-1">
      {([{id:'upcoming',label:'À venir'},{id:'preparation',label:'Préparation'},{id:'archives',label:'Archives'}] as const).map(item =>
        <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`rounded-lg px-2 py-3 text-xs font-semibold sm:text-sm ${tab===item.id?'bg-gold-500 text-ink-950':'text-bone-300 hover:bg-white/5'}`}>{item.label}</button>
      )}
    </nav>
    {error && <p className="rounded-xl border border-red-500/30 p-4 text-sm text-red-300">{error}</p>}

    {tab === 'upcoming' && <>
      {!activeEvent && upcoming.length === 0 && <div className="rounded-2xl border border-gold-500/20 bg-ink-900/60 p-8 text-center"><span className="text-4xl">📅</span><h2 className="mt-4 text-xl font-semibold text-bone-100">Pas d’événement en cours</h2><p className="mt-2 text-sm text-bone-400">Aucun événement n’est actuellement programmé. Revenez prochainement !</p></div>}
      {activeEvent && card(activeEvent,true)}
      {upcoming.filter(event => event.id !== activeEvent?.id).length > 0 && <section><h2 className="mb-4 text-xl font-semibold text-gold-300">Prochainement</h2><div className="space-y-4">{upcoming.filter(event => event.id !== activeEvent?.id).map(event => card(event))}</div></section>}
    </>}

    {tab === 'preparation' && <>
      {!preparationEvent && <div className="rounded-2xl border border-gold-500/20 bg-ink-900/60 p-8 text-center"><span className="text-4xl">✨</span><h2 className="mt-4 text-xl font-semibold text-bone-100">Aucune préparation pour le moment</h2><p className="mt-2 text-sm text-bone-400">Les préparatifs apparaîtront ici lorsqu’un événement sera programmé.</p></div>}
      {preparationEvent && <div className="space-y-5">
        <div><p className="text-xs uppercase tracking-[0.3em] text-gold-300">Préparatifs</p><h2 className="mt-2 text-2xl font-semibold text-bone-100">{preparationEvent.title}</h2><p className="mt-1 text-sm text-bone-400">{canChoosePartner ? 'Tu peux préparer ton accompagnement dès maintenant.' : 'L’événement a commencé : les préparatifs du partenaire sont clos.'}</p></div>
        <article className="rounded-2xl border border-gold-500/25 bg-ink-900/70 p-5 space-y-4">
          <div><h3 className="text-lg font-semibold text-gold-300">🤝 Choisir avec qui venir au bal</h3><p className="mt-2 text-sm leading-relaxed text-bone-300">Tu peux venir seul(e) ou choisir directement un personnage avec qui ton personnage vient au bal. Mettez-vous d’accord en RP : l’application sert uniquement à afficher votre duo. Un étudiant choisit un étudiant ; un membre du personnel choisit un autre membre du personnel.</p></div>
          {acceptedPartner && <p className="rounded-xl border border-green-500/30 bg-green-500/5 p-3 text-sm text-green-200">Tu as choisi : <strong>{characterLabel(acceptedPartner)}</strong></p>}
          {canChoosePartner && <div className="space-y-3">
            <label className="block text-sm text-bone-200">Personnages disponibles ({characterType === 'Étudiant(e)' ? 'étudiants' : 'professionnels'} uniquement)
              <select value={selectedPartner} onChange={event => setSelectedPartner(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-ink-950 px-3 py-3 text-sm text-bone-100">
                <option value="">Choisir un personnage…</option>
                {characters.filter(character => character.id !== characterId && character.character_type === characterType && !acceptedPartnerships.some(pair => pair.inviter_character_id === character.id || pair.invitee_character_id === character.id)).map(character => <option key={character.id} value={character.id}>{characterLabel(character)}</option>)}
              </select>
            </label>
            <button type="button" disabled={!selectedPartner || partnerBusy} onClick={() => void savePartner(selectedPartner)} className="rounded-xl bg-gold-500 px-4 py-3 text-sm font-semibold text-ink-950 disabled:cursor-not-allowed disabled:opacity-40">{partnerBusy ? 'Enregistrement…' : acceptedPartner ? 'Modifier mon choix' : 'Enregistrer mon choix'}</button>
            {acceptedPartner && <button type="button" disabled={partnerBusy} onClick={() => void savePartner(null)} className="rounded-xl border border-white/20 px-4 py-3 text-sm text-bone-200 disabled:opacity-50">Supprimer mon partenaire</button>}
          </div>}
          {!canChoosePartner && <p className="text-sm text-bone-400">La période de choix du partenaire est terminée. Tu peux participer seul(e).</p>}
        </article>
        <article className="rounded-2xl border border-gold-500/25 bg-ink-900/70 p-5 space-y-3">
          <div><h3 className="text-lg font-semibold text-gold-300">🤝 Les duos du bal</h3><p className="text-sm text-bone-400">Liste visible par tous les membres : les personnages indiqués ici sont ceux qui ont choisi de venir ensemble.</p></div>
          {acceptedPartnerships.length === 0 ? <p className="text-sm text-bone-400">Aucun duo confirmé pour le moment.</p> : <div className="space-y-2">{acceptedPartnerships.map(pair => {
            const first = characters.find(item => item.id === pair.inviter_character_id);
            const second = characters.find(item => item.id === pair.invitee_character_id);
            return <div key={pair.id} className="flex items-center justify-between gap-3 rounded-xl border border-gold-500/15 bg-ink-950/60 p-3"><span className="text-sm font-medium text-bone-100">{characterLabel(first)}</span><span className="text-gold-300">♥</span><span className="text-right text-sm font-medium text-bone-100">{characterLabel(second)}</span></div>;
          })}</div>}
        </article>
        <article className="rounded-2xl border border-gold-500/25 bg-ink-900/70 p-5 space-y-2">
          <h3 className="text-lg font-semibold text-gold-300">👗 Préparer sa tenue</h3>
          <p className="text-sm leading-relaxed text-bone-300">Choisis ta tenue pour le grand soir ! Tu pourras la déposer dans l’application à partir du début de l’événement afin de préparer la galerie des participants et les votes du Roi et de la Reine.</p>
          {canSubmitOutfit ? <p className="text-sm text-green-200">Le dépôt des tenues est ouvert.</p> : <p className="text-sm text-bone-400">Le dépôt des tenues sera disponible uniquement à partir du début de l’événement.</p>}
        </article>
      </div>}
    </>}

    {tab === 'archives' && <>
      {archives.length === 0 ? <p className="rounded-xl border border-white/10 p-5 text-sm text-bone-400">Aucun événement archivé pour le moment.</p> : <div className="space-y-4">{archives.map(event => card(event,true))}</div>}
    </>}

    {canSubmitOutfit && activeEvent && tab === 'preparation' && <section className="space-y-4 rounded-2xl border border-gold-500/25 bg-ink-900/70 p-5">
      <div><h3 className="text-lg font-semibold text-gold-300">📸 Déposer sa tenue</h3><p className="mt-1 text-sm text-bone-300">Les tenues seront visibles dans la galerie de l’événement. Les votes pour le Roi et la Reine seront anonymes et indépendants du choix du partenaire.</p></div>
      {myOutfit && <div className="space-y-2"><p className="text-sm text-green-200">Ta tenue est déjà déposée. Tu peux la remplacer.</p><img src={getDiscordCompatibleImageUrl(myOutfit.image_url)} alt="Ta tenue" className="max-h-72 w-full rounded-xl object-contain bg-ink-950"/></div>}
      <label className="block text-sm text-bone-200">Photo de ta tenue<input type="file" accept="image/jpeg,image/png,image/webp" onChange={submitOutfit} disabled={outfitBusy} className="mt-2 block w-full text-sm text-bone-300 file:mr-3 file:rounded-lg file:border-0 file:bg-gold-500 file:px-3 file:py-2 file:font-semibold file:text-ink-950"/></label>
      <input value={caption} onChange={event => setCaption(event.target.value)} maxLength={180} placeholder="Légende facultative…" className="w-full rounded-lg border border-white/10 bg-ink-950 px-3 py-3 text-sm text-bone-100"/>
      {outfitBusy && <p className="text-sm text-bone-300">Envoi de la tenue…</p>}{outfitError && <p role="alert" className="text-sm text-red-300">{outfitError}</p>}{outfitMessage && <p className="text-sm text-green-200">{outfitMessage}</p>}
    </section>}
    {canSubmitOutfit && tab === 'preparation' && outfits.filter(item => item.event_id === activeEvent?.id).length > 0 && <section className="space-y-3"><h3 className="text-lg font-semibold text-gold-300">Galerie des tenues</h3><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{outfits.filter(item => item.event_id === activeEvent?.id).map(item => <article key={item.id} className="overflow-hidden rounded-xl border border-gold-500/20 bg-ink-900"><img src={getDiscordCompatibleImageUrl(item.image_url)} alt="Tenue d’un participant" className="h-48 w-full object-cover"/><p className="p-2 text-xs text-bone-300">{item.character_id === characterId ? 'Ta tenue' : 'Participant'}</p></article>)}</div></section>}
  </section>;
}
