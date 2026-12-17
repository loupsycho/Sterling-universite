import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { getDiscordCompatibleImageUrl } from '@/lib/imageUrls';

type EventRow = {
  id: string;
  title: string;
  ends_at: string | null;
  status: 'scheduled' | 'active' | 'completed' | 'cancelled';
  voting_open: boolean;
};
type Category = 'king' | 'queen' | 'staff';
type CharacterOption = {
  id: string;
  first_name: string | null;
  name: string;
  character_type: string | null;
  gender: string | null;
  avatar_url: string | null;
};
type VoteRow = { category: Category; candidate_character_id: string };
type ResultRow = { category: Category; candidate_character_id: string; vote_count: number };

const categories: { id: Category; label: string; symbol: string; description: string }[] = [
  { id: 'king', label: 'Roi', symbol: '♔', description: 'Étudiants masculins' },
  { id: 'queen', label: 'Reine', symbol: '♕', description: 'Étudiantes féminines' },
  { id: 'staff', label: 'Meilleur personnel', symbol: '★', description: 'Professeurs et membres du personnel' },
];

function characterLabel(character?: CharacterOption | null) {
  return character ? [character.first_name, character.name].filter(Boolean).join(' ') : 'Personnage';
}

export default function UniversityEventVoting({ event, characterId }: { event: EventRow; characterId: string }) {
  const [category, setCategory] = useState<Category>('king');
  const [characters, setCharacters] = useState<CharacterOption[]>([]);
  const [votes, setVotes] = useState<VoteRow[]>([]);
  const [exclusions, setExclusions] = useState<{ category: Category; character_id: string }[]>([]);
  const [results, setResults] = useState<ResultRow[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<CharacterOption | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [now, setNow] = useState(Date.now());

  const revealAt = event.ends_at ? new Date(event.ends_at).getTime() - 24 * 60 * 60 * 1000 : null;
  const resultsRevealed = revealAt !== null && now >= revealAt;
  const votingAvailable = event.voting_open && revealAt !== null && now < revealAt && event.status !== 'completed' && event.status !== 'cancelled';

  async function load() {
    setLoading(true);
    const [charactersResult, votesResult, exclusionsResult] = await Promise.all([
      supabase.from('characters').select('id,first_name,name,character_type,gender,avatar_url').order('first_name'),
      supabase.from('university_event_votes').select('category,candidate_character_id').eq('event_id', event.id).eq('voter_character_id', characterId),
      supabase.from('university_event_vote_exclusions').select('category,character_id').eq('event_id', event.id),
    ]);
    if (charactersResult.error) setError('Impossible de charger les candidats.');
    else setCharacters((charactersResult.data || []) as CharacterOption[]);
    if (votesResult.error) setError('Impossible de vérifier tes votes.');
    else setVotes((votesResult.data || []) as VoteRow[]);
    if (exclusionsResult.error) setError('Impossible de charger la liste des candidats.');
    else setExclusions((exclusionsResult.data || []) as { category: Category; character_id: string }[]);

    setLoading(false);
  }

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [event.id, characterId, event.ends_at, event.voting_open]);

  useEffect(() => {
    if (!resultsRevealed) return;
    let active = true;
    supabase.rpc('get_university_event_vote_results', { p_event_id: event.id }).then(({ data, error: resultError }) => {
      if (!active) return;
      if (resultError) setError('Les résultats ne peuvent pas être chargés pour le moment.');
      else setResults((data || []) as ResultRow[]);
    });
    return () => { active = false; };
  }, [event.id, resultsRevealed]);

  const eligibleCandidates = useMemo(() => characters.filter(character => {
    if (exclusions.some(item => item.category === category && item.character_id === character.id)) return false;
    if (category === 'king') return character.character_type === 'Étudiant(e)' && character.gender === 'Masculin';
    if (category === 'queen') return character.character_type === 'Étudiant(e)' && character.gender === 'Féminin';
    return character.character_type === 'Membre du personnel';
  }), [characters, category, exclusions]);
  const candidates = eligibleCandidates.filter(character => character.id !== characterId);

  const myVote = votes.find(vote => vote.category === category);
  const myCandidate = myVote ? characters.find(character => character.id === myVote.candidate_character_id) : null;
  const categoryResults = eligibleCandidates.map(candidate => ({
    candidate,
    count: Number(results.find(result => result.category === category && result.candidate_character_id === candidate.id)?.vote_count || 0),
  })).sort((a, b) => b.count - a.count || characterLabel(a.candidate).localeCompare(characterLabel(b.candidate), 'fr'));
  const highestCount = categoryResults[0]?.count || 0;
  const winners = highestCount > 0 ? categoryResults.filter(item => item.count === highestCount) : [];

  async function confirmVote() {
    if (!selectedCandidate || busy || !votingAvailable || myVote) return;
    setBusy(true);
    setError('');
    setMessage('');
    const { error: voteError } = await supabase.from('university_event_votes').insert({
      event_id: event.id,
      voter_character_id: characterId,
      category,
      candidate_character_id: selectedCandidate.id,
    });
    if (voteError) {
      setError(voteError.code === '23505' ? 'Tu as déjà voté dans cette catégorie.' : voteError.message || 'Ton vote n’a pas pu être enregistré.');
    } else {
      setMessage('Ton vote a bien été enregistré. Il est définitif.');
      setSelectedCandidate(null);
      await load();
    }
    setBusy(false);
  }

  if (loading) return <p className="py-8 text-center text-sm text-bone-300">Chargement des élections…</p>;

  return (
    <section className="space-y-5">
      <header className="text-center">
        <p className="text-xs uppercase tracking-[0.3em] text-gold-300">Élections de l’événement</p>
        <h2 className="mt-2 text-2xl font-semibold text-bone-100">{event.title}</h2>
        <p className="mt-2 text-sm text-bone-400">Choisis une catégorie pour découvrir les candidats.</p>
      </header>

      <nav className="grid grid-cols-3 gap-1 rounded-xl border border-gold-500/20 bg-ink-950/70 p-1">
        {categories.map(item => (
          <button key={item.id} type="button" onClick={() => { setCategory(item.id); setMessage(''); setError(''); }}
            className={`rounded-lg px-2 py-3 text-xs font-semibold sm:text-sm ${category === item.id ? 'bg-gold-500 text-ink-950' : 'text-bone-300 hover:bg-white/5'}`}>
            <span className="block text-lg">{item.symbol}</span>{item.label}
          </button>
        ))}
      </nav>

      <article className="rounded-xl border border-gold-500/20 bg-ink-900/60 p-4">
        <h3 className="font-semibold text-gold-300">Règlement des élections</h3>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-bone-300">
          <li>Tous les personnages peuvent voter.</li>
          <li>Seuls les étudiants peuvent être élus Roi ou Reine ; le personnel et les professeurs peuvent être élus dans « Meilleur personnel ».</li>
          <li>Un vote par catégorie et par personnage. Il est interdit de voter pour son propre personnage.</li>
          <li>Les votes restent anonymes entre les membres ; seuls les administrateurs peuvent consulter qui a voté pour qui. Les votes sont définitifs et ne peuvent pas être modifiés.</li>
          <li>Les résultats seront dévoilés un jour avant la fin de l’événement. Les votes seront alors clôturés.</li>
        </ul>
      </article>

      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-sm text-red-300">{error}</p>}
      {message && <p role="status" className="rounded-lg border border-green-500/30 bg-green-500/5 p-3 text-sm text-green-200">{message}</p>}

      {!event.ends_at && <p className="rounded-xl border border-amber-500/30 p-4 text-sm text-amber-200">La date de fin de l’événement doit être définie pour activer les votes et programmer la révélation.</p>}
      {!event.voting_open && !resultsRevealed && <p className="rounded-xl border border-gold-500/20 bg-ink-900/60 p-4 text-sm text-bone-300">Les votes ne sont pas encore ouverts par l’administration.</p>}
      {event.voting_open && !resultsRevealed && !votingAvailable && <p className="rounded-xl border border-gold-500/20 bg-ink-900/60 p-4 text-sm text-bone-300">Les votes sont clôturés.</p>}

      {resultsRevealed ? (
        <section className="space-y-4">
          <div className="rounded-xl border border-gold-500/30 bg-gold-500/5 p-4 text-center">
            <p className="text-xs uppercase tracking-[0.2em] text-gold-300">Résultats dévoilés</p>
            <h3 className="mt-2 text-lg font-semibold text-bone-100">{categories.find(item => item.id === category)?.label}</h3>
            <p className="mt-1 text-sm text-bone-300">Le scrutin est clôturé. Merci à tous les participants !</p>
          </div>
          {winners.length > 0 && <div className="rounded-xl border border-gold-500/30 bg-ink-900 p-4 text-center">
            <p className="text-xs uppercase tracking-[0.2em] text-gold-300">{winners.length > 1 ? 'Égalité en tête' : 'Élu(e)'}</p>
            <p className="mt-2 text-xl font-semibold text-bone-100">{winners.map(item => characterLabel(item.candidate)).join(' · ')}</p>
            <p className="mt-1 text-sm text-gold-300">{highestCount} voix</p>
          </div>}
          <div className="space-y-2">
            {categoryResults.map(({ candidate, count }) => <div key={candidate.id} className="flex items-center gap-3 rounded-xl border border-gold-500/15 bg-ink-900/60 p-3">
              {candidate.avatar_url ? <img src={getDiscordCompatibleImageUrl(candidate.avatar_url)} alt="" className="h-14 w-14 rounded-full object-cover" /> : <div className="flex h-14 w-14 items-center justify-center rounded-full bg-ink-950 text-xl text-gold-300">✦</div>}
              <p className="min-w-0 flex-1 text-sm font-medium text-bone-100">{characterLabel(candidate)}</p>
              <p className="text-sm font-semibold text-gold-300">{count} voix</p>
            </div>)}
          </div>
        </section>
      ) : (
        <>
          {myVote ? (
            <div className="rounded-xl border border-green-500/30 bg-green-500/5 p-4">
              <p className="font-semibold text-green-200">Ton vote est enregistré</p>
              <p className="mt-1 text-sm text-bone-300">Tu as voté pour {characterLabel(myCandidate)}. Tu ne peux plus modifier ton choix dans cette catégorie.</p>
            </div>
          ) : votingAvailable ? (
            <div>
              <div className="mb-3"><h3 className="text-lg font-semibold text-gold-300">{categories.find(item => item.id === category)?.label} — candidats</h3><p className="text-sm text-bone-400">{categories.find(item => item.id === category)?.description}. Appuie sur une photo pour sélectionner ton vote.</p></div>
              {candidates.length === 0 ? <p className="rounded-xl border border-white/10 p-4 text-sm text-bone-400">Aucun candidat disponible dans cette catégorie pour le moment.</p> : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {candidates.map(candidate => <button key={candidate.id} type="button" onClick={() => setSelectedCandidate(candidate)} className="overflow-hidden rounded-xl border border-gold-500/20 bg-ink-900 text-left transition hover:border-gold-400/70 focus:outline-none focus:ring-2 focus:ring-gold-400">
                  {candidate.avatar_url ? <img src={getDiscordCompatibleImageUrl(candidate.avatar_url)} alt={`Portrait de ${characterLabel(candidate)}`} className="h-44 w-full object-cover" /> : <div className="flex h-44 items-center justify-center bg-ink-950 text-4xl text-gold-300">✦</div>}
                  <div className="p-3"><p className="text-sm font-semibold text-bone-100">{characterLabel(candidate)}</p><p className="mt-1 text-xs text-gold-300">Voter pour cette personne</p></div>
                </button>)}
              </div>}
            </div>
          ) : null}
        </>
      )}

      {selectedCandidate && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-labelledby="event-vote-confirm-title">
        <div className="w-full max-w-sm rounded-2xl border border-gold-500/30 bg-ink-950 p-5 shadow-2xl">
          <p className="text-xs uppercase tracking-[0.2em] text-gold-300">Confirmation du vote</p>
          <h3 id="event-vote-confirm-title" className="mt-3 text-xl font-semibold text-bone-100">Je valide mon vote pour {characterLabel(selectedCandidate)}</h3>
          <p className="mt-2 text-sm text-bone-300">Ce choix sera définitif et ne pourra plus être modifié.</p>
          <div className="mt-5 flex gap-3">
            <button type="button" onClick={() => setSelectedCandidate(null)} disabled={busy} className="flex-1 rounded-xl border border-white/20 px-3 py-3 text-sm text-bone-200">Annuler</button>
            <button type="button" onClick={() => void confirmVote()} disabled={busy} className="flex-1 rounded-xl bg-gold-500 px-3 py-3 text-sm font-semibold text-ink-950 disabled:opacity-50">{busy ? 'Enregistrement…' : 'Valider mon vote'}</button>
          </div>
        </div>
      </div>}
    </section>
  );
}
