import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';

type Category = 'king' | 'queen' | 'staff';
type CharacterOption = { id: string; first_name: string | null; name: string; character_type: string | null; gender: string | null };
type VoteRow = { id: string; category: Category; voter_character_id: string; candidate_character_id: string; created_at: string };
type ExclusionRow = { category: Category; character_id: string };
const categories: { id: Category; label: string }[] = [
  { id: 'king', label: 'Roi' },
  { id: 'queen', label: 'Reine' },
  { id: 'staff', label: 'Meilleur personnel' },
];
const label = (character?: CharacterOption) => character ? [character.first_name, character.name].filter(Boolean).join(' ') : 'Personnage inconnu';

export default function UniversityEventVotingAdmin({ eventId, endsAt, votingOpen, onChanged }: {
  eventId: string; endsAt: string | null; votingOpen: boolean; onChanged: () => void;
}) {
  const [characters, setCharacters] = useState<CharacterOption[]>([]);
  const [votes, setVotes] = useState<VoteRow[]>([]);
  const [exclusions, setExclusions] = useState<ExclusionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [genderDrafts, setGenderDrafts] = useState<Record<string, string>>({});
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const revealAt = endsAt ? new Date(endsAt).getTime() - 24 * 60 * 60 * 1000 : null;
  const deadlinePassed = revealAt !== null && now >= revealAt;
  const canOpen = revealAt !== null && now < revealAt;

  async function load() {
    setLoading(true);
    const [charactersResult, votesResult, exclusionsResult] = await Promise.all([
      supabase.from('characters').select('id,first_name,name,character_type,gender').order('first_name'),
      supabase.from('university_event_votes').select('id,category,voter_character_id,candidate_character_id,created_at').eq('event_id', eventId).order('created_at'),
      supabase.from('university_event_vote_exclusions').select('category,character_id').eq('event_id', eventId),
    ]);
    if (charactersResult.error) setError('Impossible de charger les personnages.');
    else {
      const loadedCharacters = (charactersResult.data || []) as CharacterOption[];
      setCharacters(loadedCharacters);
      setGenderDrafts(current => Object.fromEntries(loadedCharacters.filter(character => !character.gender).map(character => [character.id, current[character.id] || ''])));
    }
    if (votesResult.error) setError('Impossible de charger le détail des votes.');
    else setVotes((votesResult.data || []) as VoteRow[]);
    if (exclusionsResult.error) setError('Impossible de charger les exclusions de candidats.');
    else setExclusions((exclusionsResult.data || []) as ExclusionRow[]);
    setLoading(false);
  }

  useEffect(() => { void load(); }, [eventId]);

  const candidateMap = useMemo(() => new Map(characters.map(character => [character.id, character])), [characters]);
  const missingGender = characters.filter(character => !character.gender).length;

  function candidatesFor(category: Category) {
    return characters.filter(character => {
      if (category === 'king') return character.character_type === 'Étudiant(e)' && character.gender === 'Masculin';
      if (category === 'queen') return character.character_type === 'Étudiant(e)' && character.gender === 'Féminin';
      return character.character_type === 'Membre du personnel';
    });
  }

  async function saveGender(characterId: string) {
    const gender = genderDrafts[characterId];
    if (!gender || busy) return;
    setBusy(true); setError(''); setMessage('');
    const { error: saveError } = await supabase.rpc('admin_set_character_gender', {
      p_character_id: characterId,
      p_gender: gender,
    });
    if (saveError) setError(saveError.message);
    else { setMessage('Genre du personnage enregistré.'); await load(); }
    setBusy(false);
  }

  async function setOpen(open: boolean) {
    if (busy) return;
    if (open && !canOpen) {
      setError('Impossible d’ouvrir les votes : vérifie que la date de fin est renseignée et qu’il reste plus de 24 heures avant la fin.');
      return;
    }
    setBusy(true); setError(''); setMessage('');
    const { error: updateError } = await supabase.from('university_events').update({ voting_open: open }).eq('id', eventId);
    if (updateError) setError(updateError.message);
    else { setMessage(open ? 'Les trois catégories de vote sont ouvertes.' : 'Les votes ont été fermés.'); await load(); onChanged(); }
    setBusy(false);
  }

  async function toggleExclusion(category: Category, characterId: string) {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    const isExcluded = exclusions.some(item => item.category === category && item.character_id === characterId);
    const result = isExcluded
      ? await supabase.from('university_event_vote_exclusions').delete().eq('event_id', eventId).eq('category', category).eq('character_id', characterId)
      : await supabase.from('university_event_vote_exclusions').insert({ event_id: eventId, category, character_id: characterId });
    if (result.error) setError(result.error.message);
    else { setMessage(isExcluded ? 'Candidat réintégré.' : 'Candidat retiré du scrutin.'); await load(); }
    setBusy(false);
  }

  async function resetAndRelaunch() {
    if (busy || !window.confirm('Réinitialiser tous les votes de cet événement et rouvrir les trois scrutins ? Cette action est irréversible.')) return;
    if (!canOpen) { setError('Impossible de relancer les votes : il faut rester à plus de 24 heures de la fin de l’événement.'); return; }
    setBusy(true); setError(''); setMessage('');
    const { error: deleteError } = await supabase.from('university_event_votes').delete().eq('event_id', eventId);
    if (deleteError) setError(deleteError.message);
    else {
      const { error: updateError } = await supabase.from('university_events').update({ voting_open: true }).eq('id', eventId);
      if (updateError) setError(updateError.message);
      else { setMessage('Les votes ont été remis à zéro et les trois scrutins sont de nouveau ouverts.'); await load(); onChanged(); }
    }
    setBusy(false);
  }

  if (loading) return <p className="mt-4 text-sm text-bone-400">Chargement de la gestion des votes…</p>;

  return (
    <section className="mt-5 space-y-4 rounded-xl border border-gold-500/20 bg-ink-950/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-gold-300">Gestion des élections</h3>
          <p className="mt-1 text-xs text-bone-400">Les trois catégories sont ouvertes et fermées ensemble.</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${votingOpen && !deadlinePassed ? 'bg-green-500/10 text-green-300' : 'bg-white/10 text-bone-300'}`}>
          {deadlinePassed ? 'Votes clôturés automatiquement' : votingOpen ? 'Votes ouverts' : 'Votes fermés'}
        </span>
      </div>
      {endsAt ? <p className="text-xs text-bone-400">Clôture et révélation automatiques : {new Date(revealAt as number).toLocaleString('fr-FR')}</p> : <p className="text-xs text-amber-200">Ajoute une date de fin à l’événement pour programmer la clôture automatique.</p>}
      {missingGender > 0 && <>
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-200">{missingGender} personnage(s) n’ont pas encore de genre renseigné. Renseigne leur genre ci-dessous pour les classer dans les candidatures Roi/Reine.</p>
        <div className="rounded-lg border border-white/10 p-3">
          <h4 className="mb-3 text-sm font-semibold text-bone-100">Personnages à classer ({missingGender})</h4>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {characters.filter(character => !character.gender).map(character => <div key={character.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-ink-900/70 p-2">
              <span className="min-w-0 flex-1 text-sm text-bone-200">{label(character)}</span>
              <select value={genderDrafts[character.id] || ''} onChange={event => setGenderDrafts(current => ({ ...current, [character.id]: event.target.value }))} className="rounded-lg border border-white/10 bg-ink-950 px-2 py-2 text-xs text-bone-100">
                <option value="">Genre…</option>
                <option value="Masculin">Masculin</option>
                <option value="Féminin">Féminin</option>
              </select>
              <button type="button" disabled={busy || !genderDrafts[character.id]} onClick={() => void saveGender(character.id)} className="rounded-lg bg-gold-500 px-3 py-2 text-xs font-semibold text-ink-950 disabled:opacity-40">Enregistrer</button>
            </div>)}
          </div>
        </div>
      </>}
      <div className="flex flex-wrap gap-2">
        {!votingOpen && <button type="button" disabled={busy || !canOpen} onClick={() => void setOpen(true)} className="rounded-lg bg-gold-500 px-3 py-2 text-xs font-semibold text-ink-950 disabled:opacity-40">Ouvrir les votes</button>}
        {votingOpen && !deadlinePassed && <button type="button" disabled={busy} onClick={() => void setOpen(false)} className="rounded-lg border border-amber-500/40 px-3 py-2 text-xs text-amber-200 disabled:opacity-40">Fermer les votes</button>}
        <button type="button" disabled={busy || !canOpen} onClick={() => void resetAndRelaunch()} className="rounded-lg border border-red-500/40 px-3 py-2 text-xs text-red-200 disabled:opacity-40">Réinitialiser et relancer</button>
        <button type="button" disabled={busy} onClick={() => void load()} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-bone-300 disabled:opacity-40">Actualiser</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {message && <p role="status" className="text-sm text-green-200">{message}</p>}

      <div className="space-y-4">
        {categories.map(category => {
          const candidates = candidatesFor(category.id);
          const categoryVotes = votes.filter(vote => vote.category === category.id);
          const excluded = exclusions.filter(item => item.category === category.id).map(item => item.character_id);
          const counts = new Map<string, number>();
          categoryVotes.forEach(vote => counts.set(vote.candidate_character_id, (counts.get(vote.candidate_character_id) || 0) + 1));
          return <article key={category.id} className="rounded-lg border border-white/10 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold text-bone-100">{category.label}</h4>
              <span className="text-xs text-gold-300">{categoryVotes.length} vote(s) · {candidates.length - excluded.length} candidat(s) actifs</span>
            </div>
            <div className="mt-3 space-y-2">
              {candidates.map(candidate => {
                const isExcluded = excluded.includes(candidate.id);
                return <div key={candidate.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ink-900/70 p-2">
                  <div className="min-w-0">
                    <p className={`text-sm ${isExcluded ? 'text-bone-500 line-through' : 'text-bone-100'}`}>{label(candidate)}</p>
                    <p className="text-xs text-bone-500">{counts.get(candidate.id) || 0} voix{categoryVotes.length ? '' : ''}</p>
                  </div>
                  <button type="button" disabled={busy || categoryVotes.some(vote => vote.candidate_character_id === candidate.id)} onClick={() => void toggleExclusion(category.id, candidate.id)} className="rounded-md border border-white/15 px-2 py-1 text-xs text-bone-300 disabled:opacity-40">
                    {categoryVotes.some(vote => vote.candidate_character_id === candidate.id) ? 'A déjà reçu des votes' : isExcluded ? 'Réintégrer' : 'Retirer'}
                  </button>
                </div>;
              })}
              {candidates.length === 0 && <p className="text-xs text-bone-500">Aucun candidat renseigné dans cette catégorie.</p>}
            </div>
          </article>;
        })}
      </div>

      <div className="space-y-3">
        <h4 className="font-semibold text-gold-300">Détail confidentiel des votes — administration uniquement</h4>
        {votes.length === 0 ? <p className="text-sm text-bone-400">Aucun vote enregistré pour le moment.</p> : <div className="max-h-80 space-y-2 overflow-y-auto">
          {votes.map(vote => <div key={vote.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-ink-900/70 p-3">
            <div className="min-w-0"><p className="text-sm font-medium text-bone-100">{label(candidateMap.get(vote.voter_character_id))}</p><p className="text-xs text-bone-500">{categories.find(item => item.id === vote.category)?.label}</p></div>
            <span className="text-xs text-gold-300">→ {label(candidateMap.get(vote.candidate_character_id))}</span>
          </div>)}
        </div>}
      </div>
    </section>
  );
}
