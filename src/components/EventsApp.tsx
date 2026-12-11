import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';

type EventRow = {
  id: string; title: string; description: string | null; banner_url: string | null;
  starts_at: string; ends_at: string | null; location: string | null;
  status: 'scheduled' | 'active' | 'completed' | 'cancelled';
  features: { voting?: boolean; werewolf?: boolean };
};
type Candidate = { id: string; first_name: string | null; name: string; avatar_url: string | null };
type Vote = { category: string; candidate_character_id: string };

function dateLabel(value: string) {
  return new Date(value).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' });
}
function countdown(value: string, now: number) {
  const ms = Math.max(0, new Date(value).getTime() - now);
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor(ms % 86400000 / 3600000);
  const minutes = Math.floor(ms % 3600000 / 60000);
  const seconds = Math.floor(ms % 60000 / 1000);
  return { days, hours, minutes, seconds };
}

export default function EventsApp({ playerId }: { playerId: string }) {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true); setError('');
      const [eventResult, candidateResult, voteResult] = await Promise.all([
        supabase.from('university_events').select('*').neq('status', 'cancelled').order('starts_at'),
        supabase.from('characters').select('id,first_name,name,avatar_url').ilike('character_type', '%étudiant%').order('first_name'),
        supabase.from('university_event_votes').select('category,candidate_character_id').eq('voter_player_id', playerId),
      ]);
      if (!alive) return;
      if (eventResult.error) setError('Impossible de charger les événements.');
      else setEvents((eventResult.data || []) as EventRow[]);
      if (candidateResult.error) console.error(candidateResult.error);
      else setCandidates((candidateResult.data || []) as Candidate[]);
      if (voteResult.error) console.error(voteResult.error);
      else setVotes((voteResult.data || []) as Vote[]);
      setLoading(false);
    }
    void load();
    const channel = supabase.channel('university-events-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'university_events' }, () => { void load(); })
      .subscribe();
    return () => { alive = false; supabase.removeChannel(channel); };
  }, [playerId]);

  const activeEvent = useMemo(() => events.find(event => {
    if (event.status === 'completed') return false;
    const start = new Date(event.starts_at).getTime();
    const end = event.ends_at ? new Date(event.ends_at).getTime() : Number.POSITIVE_INFINITY;
    return event.status === 'active' || (now >= start && now <= end);
  }), [events, now]);
  const upcoming = events.filter(event => event.status === 'scheduled' && new Date(event.starts_at).getTime() > now && event.id !== activeEvent?.id);
  const archives = events.filter(event => event.status === 'completed' || (event.ends_at && new Date(event.ends_at).getTime() < now));

  async function castVote(event: EventRow, category: 'plus_beau' | 'plus_belle') {
    const candidate = selected[category];
    if (!candidate || saving) return;
    setSaving(category); setMessage('');
    const { error: voteError } = await supabase.from('university_event_votes').insert({
      event_id: event.id, voter_player_id: playerId, category, candidate_character_id: candidate
    });
    if (voteError) setMessage(voteError.code === '23505' ? 'Tu as déjà voté dans cette catégorie.' : 'Ton vote n’a pas pu être enregistré.');
    else {
      setVotes(current => [...current, { category, candidate_character_id: candidate }]);
      setMessage('Ton vote a bien été enregistré. Merci !');
    }
    setSaving(null);
  }

  function eventCard(event: EventRow, isActive = false) {
    const time = countdown(event.starts_at, now);
    return <article key={event.id} className="overflow-hidden rounded-2xl border border-gold-500/30 bg-ink-900/70">
      {event.banner_url && <img src={event.banner_url} alt="" className="h-48 w-full object-cover" />}
      <div className="p-5">
        <p className="text-[10px] uppercase tracking-[0.3em] text-gold-300">{isActive ? 'Événement en cours' : 'À venir'}</p>
        <h2 className="mt-2 font-display text-2xl font-semibold text-bone-100">{event.title}</h2>
        {event.description && <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-bone-300">{event.description}</p>}
        <div className="mt-4 space-y-1 text-sm text-bone-300"><p>📅 {dateLabel(event.starts_at)}</p>{event.location && <p>📍 {event.location}</p>}</div>
        {!isActive && <div className="mt-5 grid grid-cols-4 gap-2 text-center">{[['Jours',time.days],['Heures',time.hours],['Minutes',time.minutes],['Secondes',time.seconds]].map(([label,n]) => <div key={String(label)} className="rounded-xl border border-gold-500/20 bg-ink-950 p-2"><p className="text-xl font-semibold text-gold-300">{String(n).padStart(2,'0')}</p><p className="text-[10px] text-bone-400">{label}</p></div>)}</div>}
        {event.features?.voting && <section className="mt-6 rounded-xl border border-gold-500/20 bg-ink-950 p-4">
          <h3 className="font-semibold text-gold-300">🏆 Concours de Sterling</h3>
          <p className="mt-1 text-xs text-bone-400">Vote une fois pour chaque distinction.</p>
          {(['plus_beau','plus_belle'] as const).map(category => {
            const already = votes.some(vote => vote.category === category);
            return <div key={category} className="mt-4"><p className="text-sm font-medium text-bone-100">{category === 'plus_beau' ? 'Le plus beau étudiant' : 'La plus belle étudiante'}</p>
              {already ? <p className="mt-2 text-xs text-green-300">Vote enregistré ✓</p> : <div className="mt-2 flex gap-2"><select value={selected[category] || ''} onChange={e => setSelected(current => ({...current,[category]:e.target.value}))} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-ink-900 px-2 py-2 text-sm text-bone-100"><option value="">Choisir un personnage</option>{candidates.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.first_name} {candidate.name}</option>)}</select><button disabled={!selected[category] || saving !== null} onClick={() => void castVote(event,category)} className="rounded-lg bg-gold-500 px-3 py-2 text-xs font-semibold text-ink-950 disabled:opacity-40">Voter</button></div>}
            </div>;
          })}
          {message && <p className="mt-3 text-xs text-bone-300">{message}</p>}
        </section>}
        {event.features?.werewolf && <div className="mt-5 rounded-xl border border-gold-500/20 bg-ink-950 p-4"><h3 className="font-semibold text-gold-300">🐺 Bal des loups</h3><p className="mt-1 text-sm text-bone-300">Les informations et inscriptions aux parties seront publiées ici par l’administration.</p></div>}
      </div>
    </article>;
  }

  if (loading) return <p className="py-12 text-center text-sm text-bone-300">Chargement des événements…</p>;
  return <section className="space-y-7">
    <header><p className="text-xs uppercase tracking-[0.35em] text-gold-300">Sterling University</p><h1 className="mt-3 text-3xl font-semibold text-bone-100">Événements</h1><p className="mt-2 text-sm text-bone-400">Les rendez-vous qui font vivre le campus.</p></header>
    {error && <p className="rounded-xl border border-red-500/30 p-4 text-sm text-red-300">{error}</p>}
    {!activeEvent && upcoming.length === 0 && <div className="rounded-2xl border border-gold-500/20 bg-ink-900/60 p-8 text-center"><span className="text-4xl">📅</span><h2 className="mt-4 text-xl font-semibold text-bone-100">Pas d’événement en cours</h2><p className="mt-2 text-sm text-bone-400">Aucun événement n’est actuellement programmé. Revenez prochainement !</p></div>}
    {activeEvent && eventCard(activeEvent,true)}
    {upcoming.length > 0 && <section><h2 className="mb-4 text-xl font-semibold text-gold-300">À venir</h2><div className="space-y-4">{upcoming.map(event => eventCard(event))}</div></section>}
    {archives.length > 0 && <section><h2 className="mb-4 text-xl font-semibold text-gold-300">Archives</h2><div className="space-y-4">{archives.map(event => eventCard(event,true))}</div></section>}
  </section>;
}
