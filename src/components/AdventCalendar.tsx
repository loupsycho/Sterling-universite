import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, Lock, Sparkles, Star, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Opening = {
  player_id: string;
  day_number: number;
  answer_text: string | null;
  is_correct: boolean | null;
  display_name: string;
  opened_at: string;
};

type AdventItem = {
  day: number;
  kind: 'inspiration' | 'quote' | 'question' | 'quiz' | 'greeting';
  title: string;
  text: string;
  options?: string[];
  correctAnswer?: string;
};

const ITEMS: AdventItem[] = [
  { day: 1, kind: 'inspiration', title: 'Une pensée pour commencer', text: 'Tu n’as pas besoin d’être parfait pour être fier de la personne que tu deviens. Chaque petit pas compte.' },
  { day: 2, kind: 'question', title: 'Ta saga préférée', text: 'Quelle est ta saga préférée ?', options: ['Harry Potter', 'Star Wars', 'Le Seigneur des Anneaux', 'Autre'] },
  { day: 3, kind: 'quiz', title: 'Un peu de géographie', text: 'Quelle est la capitale de l’Australie ?', options: ['Sydney', 'Melbourne', 'Canberra', 'Perth'], correctAnswer: 'Canberra' },
  { day: 4, kind: 'quote', title: 'Les petits instants', text: 'Les plus beaux souvenirs ne sont pas toujours les plus grands événements, mais ces petits instants qui nous font sourire longtemps après.' },
  { day: 5, kind: 'inspiration', title: 'Le courage', text: 'Le courage, ce n’est pas de ne jamais avoir peur. C’est de continuer malgré ses peurs.' },
  { day: 6, kind: 'quiz', title: 'Géométrie', text: 'Combien de côtés possède un hexagone ?', options: ['5', '6', '7', '8'], correctAnswer: '6' },
  { day: 7, kind: 'question', title: 'Une destination de rêve', text: 'Si tu pouvais voyager n’importe où dans le monde, quelle destination choisirais-tu et pourquoi ?' },
  { day: 8, kind: 'quote', title: 'L’amitié', text: 'L’amitié, c’est trouver quelqu’un avec qui même les silences deviennent agréables.' },
  { day: 9, kind: 'quiz', title: 'Les océans', text: 'Quel est le plus grand océan du monde ?', options: ['Atlantique', 'Indien', 'Arctique', 'Pacifique'], correctAnswer: 'Pacifique' },
  { day: 10, kind: 'inspiration', title: 'Croire en soi', text: 'Ne laisse jamais les doutes des autres te faire oublier tout ce dont tu es capable.' },
  { day: 11, kind: 'quote', title: 'L’amour', text: 'Aimer, c’est parfois simplement trouver une personne auprès de qui l’on peut être pleinement soi-même.' },
  { day: 12, kind: 'question', title: 'Ton film incontournable', text: 'Quel est ton film préféré, celui que tu pourrais regarder encore et encore sans jamais te lasser ?' },
  { day: 13, kind: 'quiz', title: 'Histoire de l’art', text: 'Qui a peint La Joconde ?', options: ['Vincent van Gogh', 'Pablo Picasso', 'Léonard de Vinci', 'Claude Monet'], correctAnswer: 'Léonard de Vinci' },
  { day: 14, kind: 'inspiration', title: 'Garder espoir', text: 'Même les plus longues nuits finissent par laisser place au lever du soleil. Ne perds jamais espoir.' },
  { day: 15, kind: 'quote', title: 'Le bonheur', text: 'Le bonheur se cache souvent dans les choses les plus simples : un rire, une attention, un moment partagé.' },
  { day: 16, kind: 'quiz', title: 'Dans l’espace', text: 'Quelle planète est surnommée la planète rouge ?', options: ['Vénus', 'Mars', 'Jupiter', 'Mercure'], correctAnswer: 'Mars' },
  { day: 17, kind: 'question', title: 'Ta chanson du moment', text: 'Quelle chanson pourrais-tu écouter en boucle sans jamais t’en lasser ?' },
  { day: 18, kind: 'inspiration', title: 'Ta propre valeur', text: 'Ta valeur ne dépend pas du regard des autres. Tu mérites de prendre ta place sans avoir à t’excuser d’exister.' },
  { day: 19, kind: 'quote', title: 'Les belles rencontres', text: 'Les plus belles rencontres sont celles qui nous apportent quelque chose que nous ne savions même pas chercher.' },
  { day: 20, kind: 'quiz', title: 'Les Jeux olympiques', text: 'Quel pays est à l’origine des Jeux olympiques antiques ?', options: ['Italie', 'Grèce', 'Égypte', 'Turquie'], correctAnswer: 'Grèce' },
  { day: 21, kind: 'inspiration', title: 'Une nouvelle journée', text: 'Chaque nouvelle journée est une occasion de recommencer, d’apprendre et de devenir un peu plus proche de la personne que tu souhaites être.' },
  { day: 22, kind: 'question', title: 'Un souvenir précieux', text: 'Quel est ton plus beau souvenir de cette année ?' },
  { day: 23, kind: 'quote', title: 'Les petits bonheurs', text: 'La vie est faite de petits bonheurs qui, mis bout à bout, deviennent les plus beaux souvenirs.' },
  { day: 24, kind: 'greeting', title: 'Joyeux Noël à toute la communauté Sterling University !', text: 'Voilà que notre calendrier de l’Avent touche à sa fin et que les fêtes de Noël sont enfin arrivées !\n\nNous espérons que ces petites surprises quotidiennes vous auront apporté quelques sourires et de jolis moments de partage.\n\nToute l’équipe vous souhaite de merveilleuses fêtes de fin d’année, remplies de bonheur, de douceur, de rires et de beaux souvenirs auprès des personnes qui vous sont chères. ❤️\n\nProfitez pleinement de cette petite pause, prenez soin de vous et de vos proches.\n\nNous avons hâte de vous retrouver après les fêtes, tous ensemble, pour reprendre nos aventures, faire évoluer nos personnages et continuer à écrire de belles histoires au sein de Sterling University !\n\nJoyeuses fêtes à tous ! ✨\n\nAvec toute notre affection,\nL’équipe de Sterling University 💛' },
];

const DOOR_ORDER = [8, 1, 16, 5, 21, 3, 12, 24, 7, 18, 2, 14, 10, 23, 4, 19, 6, 15, 11, 22, 9, 17, 13, 20];
const QUESTION_DAYS = new Set([2, 7, 12, 17, 22]);
const QUIZ_DAYS = new Set([3, 6, 9, 13, 16, 20]);

const kindLabel: Record<AdventItem['kind'], string> = {
  inspiration: 'Citation inspirante',
  quote: 'Belle citation',
  question: 'Question aux joueurs',
  quiz: 'Petit quiz',
  greeting: 'Message de Noël',
};

type Props = {
  playerId: string;
  displayName: string;
  onBack: () => void;
};

export default function AdventCalendar({ playerId, displayName, onBack }: Props) {
  const [openings, setOpenings] = useState<Opening[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [activeDay, setActiveDay] = useState<number | null>(null);
  const [answer, setAnswer] = useState('');
  const [otherSaga, setOtherSaga] = useState('');
  const [answerSaved, setAnswerSaved] = useState(false);

  const now = new Date();
  const isDecember2026 = now.getFullYear() === 2026 && now.getMonth() === 11;
  const currentDay = isDecember2026 ? Math.min(now.getDate(), 24) : 0;

  const openingMap = useMemo(
    () => new Map(openings.filter((item) => item.player_id === playerId).map((item) => [item.day_number, item])),
    [openings, playerId]
  );

  const activeItem = activeDay ? ITEMS.find((item) => item.day === activeDay) ?? null : null;
  const ownOpening = activeDay ? openingMap.get(activeDay) ?? null : null;
  const otherAnswers = activeDay
    ? openings.filter((item) => item.day_number === activeDay && item.player_id !== playerId && item.answer_text)
    : [];

  const loadOpenings = async () => {
    const { data, error: loadError } = await supabase
      .from('advent_calendar_openings')
      .select('player_id, day_number, answer_text, is_correct, display_name, opened_at')
      .order('opened_at', { ascending: true });

    if (loadError) {
      console.error('Chargement du calendrier impossible :', loadError);
      setError('Impossible de charger le calendrier pour le moment. Réessaie dans un instant.');
    } else {
      setOpenings((data ?? []) as Opening[]);
      setError('');
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadOpenings();
    // Les réponses sont rechargées à chaque ouverture de case.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerId]);

  const openDoor = async (day: number) => {
    if (day > currentDay || day < 1 || day > 24) return;
    setError('');
    setBusy(true);
    setAnswer('');
    setOtherSaga('');
    setAnswerSaved(false);

    const existing = openingMap.get(day);
    if (!existing) {
      const { error: insertError } = await supabase
        .from('advent_calendar_openings')
        .insert({ player_id: playerId, day_number: day, display_name: displayName });

      if (insertError && insertError.code !== '23505') {
        console.error('Ouverture de case impossible :', insertError);
        setError('Cette case n’a pas pu être ouverte. Réessaie.');
        setBusy(false);
        return;
      }
    }

    await loadOpenings();
    setActiveDay(day);
    setBusy(false);
  };

  const submitAnswer = async () => {
    if (!activeItem || !ownOpening || (!QUESTION_DAYS.has(activeItem.day) && !QUIZ_DAYS.has(activeItem.day))) return;
    const finalAnswer = activeItem.day === 2 && answer === 'Autre'
      ? otherSaga.trim()
      : answer.trim();

    if (!finalAnswer) {
      setError('Choisis ou écris une réponse avant de valider.');
      return;
    }

    setBusy(true);
    setError('');
    const { data, error: submitError } = await supabase.rpc('submit_advent_answer', {
      p_day_number: activeItem.day,
      p_answer: finalAnswer,
    });

    if (submitError || data !== true) {
      console.error('Enregistrement de la réponse impossible :', submitError);
      setError('Ta réponse n’a pas pu être enregistrée. Si tu as déjà répondu, elle ne peut pas être modifiée.');
    } else {
      setAnswerSaved(true);
      await loadOpenings();
    }
    setBusy(false);
  };

  const closeDetail = () => {
    setActiveDay(null);
    setAnswer('');
    setOtherSaga('');
    setAnswerSaved(false);
    setError('');
  };

  const renderAnswerForm = () => {
    if (!activeItem || !ownOpening || ownOpening.answer_text) return null;
    if (QUESTION_DAYS.has(activeItem.day)) {
      return (
        <div className="mt-6 rounded-2xl border border-gold-500/25 bg-black/20 p-4 sm:p-5">
          <p className="text-sm font-semibold text-gold-200">Ta réponse</p>
          {activeItem.day === 2 ? (
            <div className="mt-3 space-y-2">
              {activeItem.options?.map((option) => (
                <label key={option} className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 text-sm transition ${answer === option ? 'border-gold-400 bg-gold-500/10 text-gold-100' : 'border-white/10 bg-black/20 text-bone-200'}`}>
                  <input type="radio" name="advent-answer" value={option} checked={answer === option} onChange={() => setAnswer(option)} className="accent-yellow-500" />
                  {option}
                </label>
              ))}
              {answer === 'Autre' && (
                <input value={otherSaga} onChange={(event) => setOtherSaga(event.target.value)} placeholder="Précise ta saga préférée..." maxLength={180} className="mt-2 w-full rounded-xl border border-white/15 bg-ink-950 px-4 py-3 text-sm text-bone-100 placeholder:text-bone-500" />
              )}
            </div>
          ) : (
            <textarea value={answer} onChange={(event) => setAnswer(event.target.value)} rows={3} maxLength={600} placeholder="Écris ta réponse ici..." className="mt-3 w-full resize-y rounded-xl border border-white/15 bg-ink-950 px-4 py-3 text-sm text-bone-100 placeholder:text-bone-500" />
          )}
          <button type="button" disabled={busy} onClick={() => void submitAnswer()} className="mt-4 w-full rounded-xl bg-gold-400 px-5 py-3 text-sm font-semibold text-ink-950 transition hover:bg-gold-300 disabled:opacity-50">
            {busy ? 'Enregistrement...' : 'Valider définitivement ma réponse'}
          </button>
          <p className="mt-2 text-xs text-bone-500">Attention : après validation, ta réponse ne pourra plus être modifiée.</p>
        </div>
      );
    }

    if (QUIZ_DAYS.has(activeItem.day)) {
      return (
        <div className="mt-6 rounded-2xl border border-gold-500/25 bg-black/20 p-4 sm:p-5">
          <p className="text-sm font-semibold text-gold-200">Choisis ta réponse</p>
          <div className="mt-3 space-y-2">
            {activeItem.options?.map((option) => (
              <label key={option} className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 text-sm transition ${answer === option ? 'border-gold-400 bg-gold-500/10 text-gold-100' : 'border-white/10 bg-black/20 text-bone-200'}`}>
                <input type="radio" name="advent-quiz" value={option} checked={answer === option} onChange={() => setAnswer(option)} className="accent-yellow-500" />
                {option}
              </label>
            ))}
          </div>
          <button type="button" disabled={busy || !answer} onClick={() => void submitAnswer()} className="mt-4 w-full rounded-xl bg-gold-400 px-5 py-3 text-sm font-semibold text-ink-950 transition hover:bg-gold-300 disabled:opacity-50">
            {busy ? 'Vérification...' : 'Valider ma réponse'}
          </button>
        </div>
      );
    }
    return null;
  };

  return (
    <section className="min-h-full flex-1 px-4 py-7 sm:px-8 sm:py-10">
      <div className="mx-auto w-full max-w-5xl">
        <button onClick={onBack} className="mb-6 inline-flex items-center gap-2 rounded-xl border border-gold-500/30 px-4 py-2.5 text-sm text-gold-200 transition hover:bg-gold-500/10">
          <ArrowLeft className="h-4 w-4" /> Retour
        </button>

        <div className="relative overflow-hidden rounded-[2rem] border border-gold-400/35 bg-[#10141b] px-4 py-8 shadow-2xl sm:px-8 sm:py-10">
          <div className="pointer-events-none absolute inset-0 opacity-30" style={{ backgroundImage: 'radial-gradient(circle at 15% 12%, rgba(234,211,154,.25) 0 1px, transparent 2px), radial-gradient(circle at 80% 30%, rgba(234,211,154,.3) 0 1px, transparent 2px), radial-gradient(circle at 60% 85%, rgba(255,255,255,.25) 0 1px, transparent 2px)', backgroundSize: '65px 65px, 90px 90px, 110px 110px' }} />
          <div className="relative text-center">
            <div className="flex items-center justify-center gap-2 text-xs font-medium uppercase tracking-[0.35em] text-gold-200"><Star className="h-3 w-3" /> Sterling University <Star className="h-3 w-3" /></div>
            <h1 className="mt-4 font-display text-3xl font-semibold text-[#f4e7c6] sm:text-5xl">Calendrier de l’Avent</h1>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-bone-300 sm:text-base">24 petites surprises pour patienter jusqu’à Noël. À toi de retrouver la bonne case du jour…</p>
            <div className="mx-auto mt-5 flex items-center justify-center gap-2 text-xs text-gold-200/80"><Sparkles className="h-4 w-4" /> Décembre 2026 <Sparkles className="h-4 w-4" /></div>
          </div>

          <div className="relative mt-8 rounded-3xl border border-gold-300/30 bg-gradient-to-br from-[#1b2935] via-[#14202a] to-[#11151c] p-3 shadow-inner sm:p-6">
            <div className="mb-4 flex items-center justify-center gap-3 text-[10px] uppercase tracking-[0.3em] text-gold-200/70"><span>✦</span><span>Un mois de magie à Sterling</span><span>✦</span></div>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 sm:gap-3">
              {DOOR_ORDER.map((day, index) => {
                const opened = openingMap.has(day);
                const available = day <= currentDay;
                return (
                  <button
                    key={day}
                    type="button"
                    disabled={!available || busy || loading}
                    onClick={() => void openDoor(day)}
                    aria-label={`Case ${day}${opened ? ', déjà ouverte' : available ? ', à découvrir' : ', pas encore disponible'}`}
                    className={`group relative flex aspect-square min-h-[58px] flex-col items-center justify-center overflow-hidden rounded-xl border text-xl font-display font-semibold shadow-lg transition duration-300 sm:min-h-[82px] sm:rounded-2xl sm:text-2xl ${opened ? 'border-emerald-300/60 bg-gradient-to-br from-[#345947] to-[#203c31] text-[#f6e8c4]' : available ? 'border-gold-300/45 bg-gradient-to-br from-[#d6bd83] via-[#9b7944] to-[#604a31] text-[#201a13] hover:-translate-y-1 hover:brightness-110' : 'cursor-not-allowed border-white/10 bg-[#252a30] text-bone-500 opacity-55'}`}
                    style={{ transform: opened ? 'scale(.98)' : undefined, animationDelay: `${index * 18}ms` }}
                  >
                    <span className="absolute inset-1 rounded-lg border border-white/20 sm:rounded-xl" />
                    {opened ? <Check className="absolute right-1.5 top-1.5 h-3.5 w-3.5 text-emerald-100" /> : available ? <span className="absolute right-2 top-1.5 text-[9px] text-[#f9edcf]/80">✦</span> : <Lock className="absolute right-1.5 top-1.5 h-3 w-3 opacity-60" />}
                    <span className="relative">{day}</span>
                    {opened && <span className="relative mt-0.5 text-[8px] font-sans uppercase tracking-wider text-emerald-100/80">Ouverte</span>}
                  </button>
                );
              })}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-4 text-[11px] text-bone-300/80">
              <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-gold-200 bg-[#9b7944]" /> À découvrir</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-emerald-200 bg-[#345947]" /> Déjà ouverte</span>
              <span className="inline-flex items-center gap-1.5"><Lock className="h-3 w-3" /> Case future</span>
            </div>
          </div>

          {currentDay === 0 && (
            <p className="relative mt-5 text-center text-sm text-gold-200">Le calendrier de l’Avent sera disponible du 1er au 31 décembre 2026.</p>
          )}
          <p className="relative mt-5 text-center text-xs text-bone-400">Chaque compte Discord participe une seule fois par case, quel que soit le nombre de personnages.</p>
        </div>
      </div>

      {activeItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-labelledby="advent-detail-title">
          <div className="relative max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[#b99a61]/55 bg-gradient-to-br from-[#171b20] via-[#11151b] to-[#17231f] p-5 shadow-[0_25px_90px_rgba(0,0,0,0.75)] sm:p-7">
            <div className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-[#d7bd83] to-transparent" />
            <div className="mb-5 flex items-center justify-center gap-3 rounded-2xl border border-emerald-800/50 bg-gradient-to-r from-[#172b24] via-[#24362b] to-[#172b24] px-3 py-2.5 text-sm text-[#f3e4bf] shadow-inner">
              <span aria-hidden="true" className="text-lg">🎄</span>
              <span className="text-[10px] font-semibold uppercase tracking-[0.22em] sm:text-xs">La magie de Noël à Sterling</span>
              <span aria-hidden="true" className="text-lg">✨</span>
              <span aria-hidden="true" className="text-lg">🎁</span>
            </div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-[0.25em] text-gold-300">Case {activeItem.day} · {kindLabel[activeItem.kind]}</p>
                <h2 id="advent-detail-title" className="mt-2 font-display text-2xl font-semibold text-[#f4e7c6]">{activeItem.title}</h2>
              </div>
              <button onClick={closeDetail} aria-label="Fermer" className="rounded-full border border-white/15 p-2 text-bone-300 hover:bg-white/10"><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-5 whitespace-pre-line rounded-2xl border border-[#b99a61]/30 bg-gradient-to-br from-[#1b2b30] via-[#18242a] to-[#17251f] p-5 text-sm leading-7 text-bone-100 shadow-inner sm:text-base">
              <div className="mb-3 flex justify-center gap-2 text-sm" aria-hidden="true"><span>❄️</span><span>✦</span><span>🎄</span><span>✦</span><span>❄️</span></div>
              {activeItem.text}
              <div className="mt-4 flex justify-center gap-2 text-sm" aria-hidden="true"><span>🎁</span><span>✨</span><span>🎁</span></div>
            </div>

            {activeItem.kind === 'quiz' && ownOpening?.answer_text && (
              <div className={`mt-5 rounded-2xl border p-4 ${ownOpening.is_correct ? 'border-emerald-400/40 bg-emerald-950/30' : 'border-amber-400/40 bg-amber-950/25'}`}>
                <p className="font-semibold text-bone-100">{ownOpening.is_correct ? 'Bravo, bonne réponse ! 🎉' : 'Ce n’est pas la bonne réponse, mais ce n’est pas grave !'}</p>
                <p className="mt-2 text-sm text-bone-200">Ta réponse : {ownOpening.answer_text}</p>
                <p className="mt-1 text-sm text-gold-200">La bonne réponse était : <strong>{activeItem.correctAnswer}</strong>.</p>
              </div>
            )}

            {activeItem.kind === 'question' && ownOpening?.answer_text && (
              <div className="mt-5 rounded-2xl border border-emerald-400/25 bg-emerald-950/20 p-4">
                <p className="text-xs uppercase tracking-wider text-emerald-200">Ta réponse enregistrée</p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-bone-100">{ownOpening.answer_text}</p>
                <p className="mt-2 text-xs text-bone-400">Cette réponse est définitive.</p>
              </div>
            )}

            {renderAnswerForm()}

            {activeItem.kind === 'question' && (
              <section className="mt-7 border-t border-gold-500/20 pt-6">
                <div className="rounded-2xl border border-gold-400/25 bg-[#201d18] p-4 sm:p-5">
                  <p className="text-sm font-semibold text-gold-200">💛 Un petit mot avant de lire les réponses</p>
                  <p className="mt-2 text-sm leading-relaxed text-bone-200">Ici, chacun est libre de partager ses goûts, ses opinions et ses réponses. Nous sommes tous différents et c’est justement ce qui rend notre communauté unique. Merci de respecter les réponses de chacun, de ne pas juger et de toujours faire preuve de bienveillance. ❤️</p>
                </div>
                <div className="mt-5 flex items-center justify-between gap-3">
                  <h3 className="font-display text-xl text-[#f4e7c6]">Point de vue des autres joueurs</h3>
                  <span className="rounded-full border border-gold-500/25 px-2.5 py-1 text-xs text-gold-200">{otherAnswers.length} réponse{otherAnswers.length > 1 ? 's' : ''}</span>
                </div>
                {otherAnswers.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-bone-400">Aucune autre réponse pour le moment. Tu peux être le premier à partager ton point de vue !</p>
                ) : (
                  <div className="mt-3 space-y-3">
                    {otherAnswers.map((item) => (
                      <article key={item.player_id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                        <p className="text-xs font-semibold uppercase tracking-wider text-gold-300">{item.display_name || 'Membre de Sterling'}</p>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-bone-100">{item.answer_text}</p>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {activeItem.kind !== 'question' && activeItem.kind !== 'quiz' && (
              <div className="mt-5 flex items-center gap-2 text-xs text-emerald-200"><Check className="h-4 w-4" /> Cette case est enregistrée comme découverte.</div>
            )}
            {error && <p role="alert" className="mt-4 rounded-xl border border-red-400/25 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
            <button onClick={closeDetail} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl border border-gold-500/30 px-5 py-3 text-sm font-medium text-gold-200 transition hover:bg-gold-500/10">Fermer <ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      )}
    </section>
  );
}
