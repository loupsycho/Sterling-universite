import { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock3, RefreshCw, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Character={id:string;name:string;first_name:string|null};
type Player={id:string;discord_username:string|null;characters:Character[]};
type Participant={id:string;character_id:string|null;character_name:string;first_name:string|null;player_id:string|null;discord_username:string|null;joined_at:string;left_at:string|null};
type EventRow={id:string;action:'begin'|'change'|'finish';actor_character_name:string;actor_first_name:string|null;details:Record<string,unknown>;created_at:string};
type RpSession={id:string;rp_type:'normal'|'event';status:'active'|'finished';location:string;created_at:string;updated_at:string;finished_at:string|null;participants:Participant[];events:EventRow[]};
type AdminData={players:Player[];sessions:RpSession[]};
const label=(p:{first_name:string|null;character_name?:string;name?:string})=>[p.first_name,p.character_name||p.name].filter(Boolean).join(' ');
const dateLabel=(v:string)=>new Date(v).toLocaleString('fr-FR',{dateStyle:'medium',timeStyle:'short'});
const people=(v:unknown)=>Array.isArray(v)?v as Array<{first_name?:string|null;character_name?:string|null}>:[];
const peopleLabel=(v:unknown)=>people(v).map(p=>[p.first_name,p.character_name].filter(Boolean).join(' ')).join(', ')||'—';

export default function ListingRPAdmin(){
  const [data,setData]=useState<AdminData>({players:[],sessions:[]});
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [search,setSearch]=useState('');
  const [expanded,setExpanded]=useState<string|null>(null);
  const load=useCallback(async()=>{
    const {data:result,error:e}=await supabase.rpc('get_admin_rp_listing');
    if(e){console.error(e);setError('Impossible de charger le Listing RP administratif.');}
    else{setData((result||{players:[],sessions:[]}) as AdminData);setError('');}
    setLoading(false);
  },[]);
  useEffect(()=>{void load();const focus=()=>{void load();};window.addEventListener('focus',focus);const timer=window.setInterval(()=>{void load();},30000);return()=>{window.removeEventListener('focus',focus);window.clearInterval(timer);};},[load]);
  const summaries=useMemo(()=>data.players.map(player=>{
    const sessions=data.sessions.filter(s=>s.participants.some(p=>p.player_id===player.id));
    const active=sessions.filter(s=>s.status==='active'&&s.participants.some(p=>p.player_id===player.id&&!p.left_at));
    const archives=sessions.filter(s=>!active.some(a=>a.id===s.id));
    const latest=sessions.flatMap(s=>s.events.map(e=>e.created_at)).sort((a,b)=>b.localeCompare(a))[0]||null;
    return {player,sessions,active,archives,latest};
  }).sort((a,b)=>(a.player.discord_username||'').localeCompare(b.player.discord_username||'','fr',{sensitivity:'base'})),[data]);
  const filtered=summaries.filter(item=>{const q=search.trim().toLocaleLowerCase('fr');return !q||(item.player.discord_username||'').toLocaleLowerCase('fr').includes(q)||item.player.characters.some(c=>[c.first_name,c.name].filter(Boolean).join(' ').toLocaleLowerCase('fr').includes(q));});
  function sessionCard(s:RpSession,playerId:string){
    const own=s.participants.filter(p=>p.player_id===playerId);
    const active=s.status==='active'&&own.some(p=>!p.left_at);
    const shown=s.status==='active'&&active?s.participants.filter(p=>!p.left_at):s.participants;
    const changes=s.events.filter(e=>e.action==='change');
    return <article key={s.id} className="rounded-xl border border-white/10 bg-ink-950/70 p-4">
      <div className="flex flex-wrap justify-between gap-3"><div><span className={`rounded-full border px-2.5 py-1 text-[10px] ${active?'border-emerald-500/30 text-emerald-200':'border-white/15 text-bone-300'}`}>{active?'En cours':'Archivé'} · {s.rp_type==='event'?'RP événement':'RP normal'}</span><p className="mt-2 text-sm font-semibold text-bone-100">{shown.map(label).join(', ')}</p><p className="mt-1 text-xs text-bone-400">📍 {s.location}</p><p className="mt-1 text-[11px] text-bone-500">Début : {dateLabel(s.created_at)} · {changes.length} changement(s)</p></div>{s.finished_at&&<span className="text-[11px] text-bone-500">Fin : {dateLabel(s.finished_at)}</span>}</div>
      <details className="mt-3 border-t border-white/10 pt-3"><summary className="cursor-pointer text-xs font-medium text-gold-200">Voir l’historique complet ({s.events.length})</summary><div className="mt-3 space-y-2">{s.events.map(e=>{const d=e.details||{};const actor=[e.actor_first_name,e.actor_character_name].filter(Boolean).join(' ');const n=changes.findIndex(c=>c.id===e.id)+1;return <div key={e.id} className="rounded-lg border border-white/5 p-3"><div className="flex flex-wrap justify-between gap-2"><p className="text-xs font-semibold text-bone-100">{e.action==='begin'?'Début du RP':e.action==='finish'?'Fin du RP':`Changement ${n}`}</p><span className="text-[10px] text-bone-500">{dateLabel(e.created_at)}</span></div><p className="mt-1 text-[11px] text-bone-500">Par {actor||'Personnage'}</p>{e.action==='begin'&&<p className="mt-1 text-xs text-bone-300">Participants : {peopleLabel(d.participants)} · Lieu : {String(d.location||s.location)}</p>}{e.action==='change'&&<div className="mt-1 space-y-1 text-xs text-bone-300">{people(d.added).length>0&&<p>Ajout : {peopleLabel(d.added)}</p>}{people(d.removed).length>0&&<p>Départ : {peopleLabel(d.removed)}</p>}<p>Nouveau lieu : {String(d.location||s.location)}</p></div>}{e.action==='finish'&&<p className="mt-1 text-xs text-bone-300">Lieu : {String(d.location||s.location)}</p>}</div>;})}</div></details>
    </article>;
  }
  if(loading)return <div className="flex min-h-48 items-center justify-center text-sm text-gold-300">Chargement du suivi des RP…</div>;
  return <section className="space-y-6">
    <header><p className="text-xs uppercase tracking-[0.3em] text-gold-300">Sterling University</p><h1 className="mt-2 text-3xl font-semibold text-bone-100">Listing RP</h1><p className="mt-2 text-sm text-bone-400">Suivi des scènes classé par pseudo Discord, avec les RP en cours et les archives de chaque joueur.</p></header>
    {error&&<p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
    <div className="flex flex-wrap items-end gap-3"><label className="min-w-[220px] flex-1 text-xs text-bone-400">Rechercher un joueur ou un personnage<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Pseudo Discord, Emma…" className="mt-2 w-full rounded-lg border border-white/10 bg-ink-950 px-3 py-3 text-sm text-bone-100"/></label><button onClick={()=>void load()} className="inline-flex items-center gap-2 rounded-lg border border-gold-500/30 px-3 py-3 text-xs text-gold-200"><RefreshCw size={14}/>Actualiser</button></div>
    <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl border border-white/10 bg-ink-900/60 p-4"><p className="text-xs text-bone-400">Joueurs suivis</p><p className="mt-1 text-2xl font-semibold">{summaries.length}</p></div><div className="rounded-xl border border-emerald-500/20 bg-ink-900/60 p-4"><p className="text-xs text-bone-400">RP en cours</p><p className="mt-1 text-2xl font-semibold text-emerald-200">{data.sessions.filter(s=>s.status==='active').length}</p></div><div className="rounded-xl border border-white/10 bg-ink-900/60 p-4"><p className="text-xs text-bone-400">RP archivés</p><p className="mt-1 text-2xl font-semibold">{data.sessions.filter(s=>s.status==='finished').length}</p></div></div>
    <div className="space-y-3">{!filtered.length?<p className="rounded-xl border border-white/10 p-5 text-sm text-bone-400">Aucun joueur ne correspond à cette recherche.</p>:filtered.map(item=><article key={item.player.id} className="overflow-hidden rounded-2xl border border-gold-500/20 bg-ink-900/70">
      <button onClick={()=>setExpanded(expanded===item.player.id?null:item.player.id)} className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-ink-800/50"><div className="min-w-0"><p className="font-semibold text-bone-100">{item.player.discord_username||'Joueur sans pseudo Discord'}</p><p className="mt-1 text-xs text-bone-400">{item.player.characters.map(c=>[c.first_name,c.name].filter(Boolean).join(' ')).join(' · ')}</p><p className="mt-1 text-[11px] text-bone-500">Dernière activité RP : {item.latest?dateLabel(item.latest):'Aucun RP enregistré'}</p></div><div className="flex flex-wrap items-center gap-2 text-xs"><span className="rounded-full border border-emerald-500/30 px-2.5 py-1 text-emerald-200">{item.active.length} en cours</span><span className="rounded-full border border-white/15 px-2.5 py-1 text-bone-300">{item.archives.length} archives</span><span className="text-gold-300">{expanded===item.player.id?'−':'+'}</span></div></button>
      {expanded===item.player.id&&<div className="space-y-5 border-t border-white/10 p-4"><section><h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-emerald-200"><Clock3 size={15}/>RP en cours ({item.active.length})</h3>{item.active.length?<div className="space-y-3">{item.active.map(s=>sessionCard(s,item.player.id))}</div>:<p className="rounded-lg border border-white/5 p-3 text-xs text-bone-500">Aucun RP en cours.</p>}</section><section><h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gold-200"><Users size={15}/>RP terminés / participations archivées ({item.archives.length})</h3>{item.archives.length?<div className="space-y-3">{item.archives.map(s=>sessionCard(s,item.player.id))}</div>:<p className="rounded-lg border border-white/5 p-3 text-xs text-bone-500">Aucune archive.</p>}</section></div>}
    </article>)}</div>
  </section>;
}
