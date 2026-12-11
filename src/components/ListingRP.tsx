import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Check, Clock3, MapPin, Plus, Search, Users, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getDiscordCompatibleImageUrl } from '@/lib/imageUrls';

type Person = { id: string; character_id: string | null; character_name: string; first_name: string | null; player_id: string | null; discord_username: string | null; joined_at: string; left_at: string | null };
type CharacterOption = { id: string; name: string; first_name: string | null; avatar_url: string | null; discord_username: string | null };
type EventRow = { id: string; action: 'begin' | 'change' | 'finish'; actor_character_name: string; actor_first_name: string | null; details: Record<string, unknown>; created_at: string };
type RpSession = { id: string; rp_type: 'normal' | 'event'; status: 'active' | 'finished'; location: string; created_at: string; updated_at: string; finished_at: string | null; participants: Person[]; events: EventRow[] };
type ListingData = { available_characters: CharacterOption[]; sessions: RpSession[] };
const personName = (p: {first_name:string|null;character_name?:string;name?:string}) => [p.first_name,p.character_name||p.name].filter(Boolean).join(' ');
const dateLabel = (v:string) => new Date(v).toLocaleString('fr-FR',{dateStyle:'medium',timeStyle:'short'});
const people = (v:unknown) => Array.isArray(v) ? v as Array<{first_name?:string|null;character_name?:string|null}> : [];
const peopleLabel = (v:unknown) => people(v).map(p=>[p.first_name,p.character_name].filter(Boolean).join(' ')).join(', ') || '—';

export default function ListingRP({characterId}:{characterId:string}) {
  const [data,setData] = useState<ListingData>({available_characters:[],sessions:[]});
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [tab,setTab] = useState<'active'|'archives'>('active');
  const [selectedActiveSessionId,setSelectedActiveSessionId] = useState<string|null>(null);
  const [creatingType,setCreatingType] = useState<'normal'|'event'|null>(null);
  const [selected,setSelected] = useState<string[]>([]);
  const [searchStart,setSearchStart] = useState('');
  const [searchAdded,setSearchAdded] = useState('');
  const [location,setLocation] = useState('');
  const [changing,setChanging] = useState(false);
  const [changeLocation,setChangeLocation] = useState('');
  const [added,setAdded] = useState<string[]>([]);
  const [removed,setRemoved] = useState<string[]>([]);

  const load = useCallback(async () => {
    const {data:result,error:loadError} = await supabase.rpc('get_character_rp_listing',{p_character_id:characterId});
    if(loadError){console.error(loadError);setError('Impossible de charger ton Listing RP.');}
    else{setData((result||{available_characters:[],sessions:[]}) as ListingData);setError('');}
    setLoading(false);
  },[characterId]);

  useEffect(()=>{
    setLoading(true);void load();
    const focus=()=>{void load();};window.addEventListener('focus',focus);
    const timer=window.setInterval(()=>{void load();},20000);
    return()=>{window.removeEventListener('focus',focus);window.clearInterval(timer);};
  },[load]);

  const activeSessions = useMemo(()=>data.sessions.filter(s=>s.status==='active'&&s.participants.some(p=>p.character_id===characterId&&!p.left_at)),[data.sessions,characterId]);
  const normalActive = activeSessions.some(s=>s.rp_type==='normal');
  const eventActive = activeSessions.some(s=>s.rp_type==='event');
  const active = useMemo(()=>activeSessions.find(s=>s.id===selectedActiveSessionId)||activeSessions[0]||null,[activeSessions,selectedActiveSessionId]);
  const archives = useMemo(()=>data.sessions.filter(s=>s.status==='finished'||!s.participants.some(p=>p.character_id===characterId&&!p.left_at)),[data.sessions,characterId]);
  const activeIds = useMemo(()=>new Set(active?.participants.filter(p=>!p.left_at).map(p=>p.character_id).filter(Boolean) as string[]||[]),[active]);
  const filterCharacters = (query:string, selectedIds:string[], excludedIds:Set<string> = new Set()) => {
    const q=query.trim().toLocaleLowerCase('fr');
    return [...data.available_characters]
      .filter(p=>!excludedIds.has(p.id))
      .filter(p=>!q||[p.first_name,p.name,p.discord_username].filter(Boolean).join(' ').toLocaleLowerCase('fr').includes(q))
      .sort((a,b)=>Number(selectedIds.includes(b.id))-Number(selectedIds.includes(a.id)) || [a.first_name,a.name].filter(Boolean).join(' ').localeCompare([b.first_name,b.name].filter(Boolean).join(' '),'fr',{sensitivity:'base'}));
  };
  const startOptions = useMemo(()=>filterCharacters(searchStart,selected),[data.available_characters,searchStart,selected]);
  const addOptions = useMemo(()=>filterCharacters(searchAdded,added,activeIds),[data.available_characters,searchAdded,added,activeIds]);
  const toggle=(id:string,values:string[],setter:(v:string[])=>void)=>setter(values.includes(id)?values.filter(v=>v!==id):[...values,id]);

  async function start(rpType:'normal'|'event'){
    if(!selected.length||!location.trim())return;
    setSaving(true);setError('');setNotice('');
    const {data:sessionId,error:e}=await supabase.rpc('start_rp',{p_character_id:characterId,p_participant_character_ids:selected,p_location:location.trim(),p_rp_type:rpType});
    if(e)setError(e.message);else{setSelected([]);setLocation('');setCreatingType(null);setSelectedActiveSessionId(sessionId as string);setNotice('RP enregistré et synchronisé avec tous les participants.');await load();}
    setSaving(false);
  }
  function openChange(){if(!active)return;setChangeLocation(active.location);setAdded([]);setRemoved([]);setChanging(true);setError('');}
  async function saveChange(){
    if(!active||!changeLocation.trim())return;
    if(!added.length&&!removed.length&&changeLocation.trim()===active.location){setError('Effectue au moins une modification.');return;}
    setSaving(true);setError('');setNotice('');
    const {error:e}=await supabase.rpc('change_rp',{p_session_id:active.id,p_character_id:characterId,p_added_character_ids:added,p_removed_character_ids:removed,p_location:changeLocation.trim()});
    if(e)setError(e.message);else{setChanging(false);setNotice('Changement enregistré pour tous les participants.');await load();}
    setSaving(false);
  }
  async function finish(){
    if(!active||saving)return;
    if(!window.confirm('Terminer définitivement ce RP ? Il sera archivé pour tous et ne pourra plus être modifié ni rouvert.'))return;
    setSaving(true);setError('');setNotice('');
    const {error:e}=await supabase.rpc('finish_rp',{p_session_id:active.id,p_character_id:characterId});
    if(e)setError(e.message);else{setChanging(false);setTab('archives');setNotice('RP terminé et archivé.');await load();}
    setSaving(false);
  }

  function history(session:RpSession){
    const changes=session.events.filter(e=>e.action==='change');
    return <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
      <h4 className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-300">Historique du RP</h4>
      {session.events.map(event=>{
        const d=event.details||{};const actor=[event.actor_first_name,event.actor_character_name].filter(Boolean).join(' ');
        const number=changes.findIndex(e=>e.id===event.id)+1;
        return <div key={event.id} className="rounded-xl border border-white/10 bg-ink-950/70 p-3">
          <div className="flex flex-wrap justify-between gap-2"><p className="text-sm font-semibold text-bone-100">{event.action==='begin'?'Début du RP':event.action==='finish'?'Fin du RP':`Changement ${number}`}</p><span className="text-[11px] text-bone-500">{dateLabel(event.created_at)}</span></div>
          <p className="mt-1 text-xs text-bone-400">Par {actor||'Personnage'}</p>
          {event.action==='begin'&&<p className="mt-2 text-sm text-bone-300">Lieu : {String(d.location||session.location)}</p>}
          {event.action==='change'&&<div className="mt-2 space-y-1 text-sm text-bone-300">{people(d.added).length>0&&<p><span className="text-emerald-300">Nouveau(x) personnage(s) :</span> {peopleLabel(d.added)}</p>}{people(d.removed).length>0&&<p><span className="text-amber-200">Personnage(s) parti(s) :</span> {peopleLabel(d.removed)}</p>}<p><span className="text-gold-200">Nouveau lieu :</span> {String(d.location||session.location)}</p></div>}
          {event.action==='finish'&&<p className="mt-2 text-sm text-bone-300">RP terminé · {String(d.location||session.location)}</p>}
        </div>;
      })}
    </div>;
  }

  if(loading)return <div className="flex min-h-48 items-center justify-center text-sm text-gold-300">Chargement du Listing RP…</div>;
  return <section className="space-y-6">
    <header><p className="text-xs uppercase tracking-[0.3em] text-gold-300">Sterling University</p><h1 className="mt-2 text-3xl font-semibold text-bone-100">Listing RP</h1><p className="mt-2 text-sm text-bone-400">Déclare tes scènes, conserve leur historique et retrouve tes RP terminés.</p></header>
    {error&&<p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
    {notice&&<p className="rounded-xl border border-gold-500/25 bg-gold-500/10 p-3 text-sm text-gold-200">{notice}</p>}
    <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-ink-950 p-1">
      <button onClick={()=>setTab('active')} className={`rounded-lg px-3 py-2.5 text-sm ${tab==='active'?'bg-gold-500 text-ink-950':'text-bone-300'}`}>RP en cours</button>
      <button onClick={()=>setTab('archives')} className={`rounded-lg px-3 py-2.5 text-sm ${tab==='archives'?'bg-gold-500 text-ink-950':'text-bone-300'}`}>Archives ({archives.length})</button>
    </div>

    {tab==='active'&&<>
    {activeSessions.length>1&&<div className="flex flex-wrap gap-2">{activeSessions.map(s=><button key={s.id} onClick={()=>setSelectedActiveSessionId(s.id)} className={`rounded-xl border px-3 py-2 text-xs font-semibold ${active?.id===s.id?'border-gold-500/50 bg-gold-500/10 text-gold-200':'border-white/10 text-bone-300'}`}>{s.rp_type==='event'?'RP événement':'RP normal'} · {s.location}</button>)}</div>}
    {active&&<article className="rounded-2xl border border-emerald-500/25 bg-ink-900/70 p-4 sm:p-5">
      <div className="flex flex-wrap justify-between gap-3"><div><span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-200"><Clock3 size={13}/> {active.rp_type==='event'?'RP événement':'RP normal'} · En cours</span><h2 className="mt-3 text-xl font-semibold text-bone-100">RP en cours</h2></div><span className="text-xs text-bone-500">Début : {dateLabel(active.created_at)}</span></div>
      <div className="mt-4 space-y-3 text-sm"><p className="flex gap-2 text-bone-200"><Users size={17} className="shrink-0 text-gold-300"/><span><b className="text-gold-200">Avec :</b> {active.participants.filter(p=>!p.left_at&&p.character_id!==characterId).map(personName).join(', ')||'Aucun autre personnage'}</span></p><p className="flex gap-2 text-bone-200"><MapPin size={17} className="shrink-0 text-gold-300"/><span><b className="text-gold-200">Lieu :</b> {active.location}</span></p></div>
      {!changing?<div className="mt-5 flex flex-wrap gap-2"><button onClick={openChange} disabled={saving} className="rounded-xl border border-gold-500/40 px-4 py-2.5 text-sm font-semibold text-gold-200">Changement</button><button onClick={()=>void finish()} disabled={saving} className="rounded-xl border border-red-500/40 px-4 py-2.5 text-sm font-semibold text-red-200">Fin du RP</button></div>:<div className="mt-5 space-y-4 rounded-xl border border-gold-500/25 bg-ink-950 p-4">
        <h3 className="font-semibold text-gold-200">Enregistrer un changement</h3>
        <label className="block text-sm text-bone-300">Nouveau lieu<input value={changeLocation} onChange={e=>setChangeLocation(e.target.value)} maxLength={160} className="mt-2 w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-3 text-sm text-bone-100"/></label>
        <div><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium text-bone-200">Ajouter des personnages</p><span className="text-xs text-gold-200">{added.length} sélectionné(s)</span></div><div className="relative mt-2"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-bone-500"/><input value={searchAdded} onChange={e=>setSearchAdded(e.target.value)} placeholder="Rechercher un personnage ou un joueur…" className="w-full rounded-lg border border-white/10 bg-ink-900 py-3 pl-9 pr-10 text-sm text-bone-100 placeholder:text-bone-500"/>{searchAdded&&<button type="button" onClick={()=>setSearchAdded('')} aria-label="Effacer la recherche" className="absolute right-3 top-1/2 -translate-y-1/2 text-bone-400">×</button>}</div><div className="mt-2 grid max-h-72 gap-2 overflow-y-auto sm:grid-cols-2">{addOptions.map(p=><label key={p.id} className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm text-bone-200 ${added.includes(p.id)?'border-gold-500/50 bg-gold-500/10':'border-white/10 bg-ink-900'}`}><input type="checkbox" checked={added.includes(p.id)} onChange={()=>toggle(p.id,added,setAdded)} className="accent-yellow-500"/>{p.avatar_url?<img src={getDiscordCompatibleImageUrl(p.avatar_url)} alt="" className="h-9 w-9 rounded-full object-cover"/>:<span className="flex h-9 w-9 items-center justify-center rounded-full bg-gold-500/10">♙</span>}<span className="min-w-0"><span className="block">{[p.first_name,p.name].filter(Boolean).join(' ')}</span><span className="block truncate text-[11px] text-bone-500">{p.discord_username||'Joueur'}</span></span></label>)}</div>{!addOptions.length&&<p className="mt-2 text-xs text-bone-500">Aucun personnage trouvé.</p>}</div>
        <div><p className="text-sm font-medium text-bone-200">Retirer un personnage</p><div className="mt-2 grid gap-2 sm:grid-cols-2">{active.participants.filter(p=>!p.left_at&&p.character_id!==characterId).map(p=><label key={p.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-white/10 bg-ink-900 p-3 text-sm text-bone-200"><input type="checkbox" checked={removed.includes(p.character_id||'')} onChange={()=>p.character_id&&toggle(p.character_id,removed,setRemoved)} className="accent-yellow-500"/><span>{personName(p)}</span></label>)}</div></div>
        <div className="flex flex-wrap gap-2"><button onClick={()=>void saveChange()} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-gold-500 px-4 py-2.5 text-sm font-semibold text-ink-950"><Check size={16}/>{saving?'Enregistrement…':'Enregistrer le changement'}</button><button onClick={()=>setChanging(false)} disabled={saving} className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-sm text-bone-300"><X size={16}/>Annuler</button></div>
      </div>}
      {history(active)}
    </article>}
    <article className="rounded-2xl border border-gold-500/25 bg-ink-900/70 p-4 sm:p-5">
      <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl border border-gold-500/25 bg-gold-500/10 text-gold-200"><Plus/></span><div><h2 className="font-semibold text-bone-100">Commencer un RP</h2><p className="text-xs text-bone-400">Choisis d’abord le type de RP à déclarer.</p></div></div>
      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={()=>{setCreatingType('normal');setSelected([]);setLocation('');setError('');}} disabled={saving||normalActive} className="rounded-xl bg-gold-500 px-4 py-3 text-sm font-semibold text-ink-950 disabled:cursor-not-allowed disabled:opacity-30">+ Nouveau RP normal{normalActive?' · Déjà en cours':''}</button>
        <button type="button" onClick={()=>{setCreatingType('event');setSelected([]);setLocation('');setError('');}} disabled={saving||eventActive} className="rounded-xl border border-gold-500/50 bg-gold-500/10 px-4 py-3 text-sm font-semibold text-gold-200 disabled:cursor-not-allowed disabled:opacity-30">+ Nouveau RP événement{eventActive?' · Déjà en cours':''}</button>
      </div>
      {creatingType&&<div className="mt-5 space-y-4 border-t border-white/10 pt-5"><div className="flex items-center justify-between gap-3"><h3 className="font-semibold text-gold-200">{creatingType==='normal'?'Nouveau RP normal':'Nouveau RP événement'}</h3><button type="button" onClick={()=>setCreatingType(null)} className="text-xs text-bone-400 underline">Fermer</button></div><div><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium text-bone-200">Avec qui ? <span className="font-normal text-bone-500">(plusieurs choix possibles)</span></p><span className="text-xs text-gold-200">{selected.length} sélectionné(s)</span></div><div className="relative mt-2"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-bone-500"/><input value={searchStart} onChange={e=>setSearchStart(e.target.value)} placeholder="Rechercher un personnage ou un joueur…" className="w-full rounded-lg border border-white/10 bg-ink-950 py-3 pl-9 pr-10 text-sm text-bone-100 placeholder:text-bone-500"/>{searchStart&&<button type="button" onClick={()=>setSearchStart('')} aria-label="Effacer la recherche" className="absolute right-3 top-1/2 -translate-y-1/2 text-bone-400">×</button>}</div>{selected.length>0&&<div className="mt-2 flex flex-wrap gap-1.5">{data.available_characters.filter(p=>selected.includes(p.id)).map(p=><span key={p.id} className="rounded-full border border-gold-500/30 bg-gold-500/10 px-2.5 py-1 text-[11px] text-gold-200">{[p.first_name,p.name].filter(Boolean).join(' ')}</span>)}</div>}<div className="mt-2 grid max-h-80 gap-2 overflow-y-auto sm:grid-cols-2">{startOptions.map(p=><label key={p.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm text-bone-200 ${selected.includes(p.id)?'border-gold-500/50 bg-gold-500/10':'border-white/10 bg-ink-950'}`}><input type="checkbox" checked={selected.includes(p.id)} onChange={()=>toggle(p.id,selected,setSelected)} className="accent-yellow-500"/>{p.avatar_url?<img src={getDiscordCompatibleImageUrl(p.avatar_url)} alt="" className="h-10 w-10 rounded-full object-cover"/>:<span className="flex h-10 w-10 items-center justify-center rounded-full bg-gold-500/10">♙</span>}<span className="min-w-0"><span className="block font-medium">{[p.first_name,p.name].filter(Boolean).join(' ')}</span><span className="block truncate text-[11px] text-bone-500">{p.discord_username||'Joueur'}</span></span></label>)}</div>{!startOptions.length&&<p className="text-xs text-bone-500">Aucun personnage trouvé.</p>}{!data.available_characters.length&&<p className="text-xs text-bone-500">Aucun autre personnage disponible.</p>}</div>
      <label className="block text-sm text-bone-300">Lieu<input value={location} onChange={e=>setLocation(e.target.value)} maxLength={160} placeholder="Ex. Couloir de l’université" className="mt-2 w-full rounded-lg border border-white/10 bg-ink-950 px-3 py-3 text-sm text-bone-100"/></label>
      <button onClick={()=>void start(creatingType)} disabled={saving||!selected.length||!location.trim()} className="w-full rounded-xl bg-gold-500 px-4 py-3 text-sm font-semibold text-ink-950 disabled:opacity-40">{saving?'Enregistrement…':creatingType==='normal'?'Créer le RP normal':'Créer le RP événement'}</button></div></div>}
    </article>
    </>}

    {tab==='archives'&&<div className="space-y-4">{!archives.length?<div className="rounded-2xl border border-white/10 bg-ink-900/60 p-6 text-center"><Archive className="mx-auto h-8 w-8 text-gold-300/70"/><h2 className="mt-3 font-semibold text-bone-100">Aucune archive</h2><p className="mt-1 text-sm text-bone-400">Tes RP terminés apparaîtront ici.</p></div>:archives.map(s=>{const own=s.participants.filter(p=>p.character_id===characterId).sort((a,b)=>b.joined_at.localeCompare(a.joined_at))[0];return <article key={s.id} className="rounded-2xl border border-white/10 bg-ink-900/70 p-4"><div className="flex flex-wrap justify-between gap-3"><div><span className="rounded-full border border-white/15 px-2.5 py-1 text-[11px] text-bone-300">{s.status==='finished'?'RP terminé':'Participation terminée'}</span><h3 className="mt-3 text-lg font-semibold text-bone-100">Avec {s.participants.filter(p=>p.character_id!==characterId).map(personName).join(', ')||'—'}</h3></div><span className="text-xs text-bone-500">{dateLabel(s.finished_at||own?.left_at||s.updated_at)}</span></div><p className="mt-2 flex items-center gap-2 text-sm text-bone-300"><MapPin size={15} className="text-gold-300"/>{s.location}</p>{history(s)}<p className="mt-3 text-[11px] text-bone-500">Archive consultable uniquement · aucune modification ni réouverture possible.</p></article>;})}</div>}
  </section>;
}
