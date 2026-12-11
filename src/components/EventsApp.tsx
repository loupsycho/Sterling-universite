import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { getDiscordCompatibleImageUrl } from '@/lib/imageUrls';

type EventRow = {
  id: string; title: string; description: string | null; banner_url: string | null;
  starts_at: string; ends_at: string | null; location: string | null;
  status: 'scheduled' | 'active' | 'completed' | 'cancelled';
};
function dateLabel(value: string) {
  return new Date(value).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' });
}
function countdown(value: string, now: number) {
  const ms = Math.max(0, new Date(value).getTime() - now);
  return { days: Math.floor(ms / 86400000), hours: Math.floor(ms % 86400000 / 3600000), minutes: Math.floor(ms % 3600000 / 60000), seconds: Math.floor(ms % 60000 / 1000) };
}
export default function EventsApp() {
  const [events,setEvents]=useState<EventRow[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer);},[]);
  useEffect(()=>{
    let alive=true;
    async function load(){setLoading(true);const {data,error:loadError}=await supabase.from('university_events').select('id,title,description,banner_url,starts_at,ends_at,location,status').neq('status','cancelled').order('starts_at');if(!alive)return;if(loadError)setError('Impossible de charger les événements.');else{setError('');setEvents((data||[]) as EventRow[]);}setLoading(false);}
    void load();
    const channel=supabase.channel('university-events-live').on('postgres_changes',{event:'*',schema:'public',table:'university_events'},()=>{void load();}).subscribe();
    return()=>{alive=false;supabase.removeChannel(channel);};
  },[]);
  const activeEvent=useMemo(()=>events.find(event=>{if(event.status==='completed')return false;const start=new Date(event.starts_at).getTime();const end=event.ends_at?new Date(event.ends_at).getTime():Number.POSITIVE_INFINITY;return event.status==='active'||(now>=start&&now<=end);}),[events,now]);
  const upcoming=events.filter(event=>event.status==='scheduled'&&new Date(event.starts_at).getTime()>now&&event.id!==activeEvent?.id);
  const archives=events.filter(event=>event.status==='completed'||(event.ends_at&&new Date(event.ends_at).getTime()<now));
  function card(event:EventRow,isActive=false){const time=countdown(event.starts_at,now);return <article key={event.id} className="overflow-hidden rounded-2xl border border-gold-500/30 bg-ink-900/70">{event.banner_url&&<img src={getDiscordCompatibleImageUrl(event.banner_url)} alt="" className="h-48 w-full object-cover"/>}<div className="p-5"><p className="text-[10px] uppercase tracking-[0.3em] text-gold-300">{isActive?'Événement en cours':'À venir'}</p><h2 className="mt-2 font-display text-2xl font-semibold text-bone-100">{event.title}</h2>{event.description&&<p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-bone-300">{event.description}</p>}<div className="mt-4 space-y-1 text-sm text-bone-300"><p>📅 {dateLabel(event.starts_at)}</p>{event.location&&<p>📍 {event.location}</p>}</div>{!isActive&&<div className="mt-5 grid grid-cols-4 gap-2 text-center">{[['Jours',time.days],['Heures',time.hours],['Minutes',time.minutes],['Secondes',time.seconds]].map(([label,n])=><div key={String(label)} className="rounded-xl border border-gold-500/20 bg-ink-950 p-2"><p className="text-xl font-semibold text-gold-300">{String(n).padStart(2,'0')}</p><p className="text-[10px] text-bone-400">{label}</p></div>)}</div>}</div></article>;}
  if(loading)return <p className="py-12 text-center text-sm text-bone-300">Chargement des événements…</p>;
  return <section className="space-y-7"><header><p className="text-xs uppercase tracking-[0.35em] text-gold-300">Sterling University</p><h1 className="mt-3 text-3xl font-semibold text-bone-100">Événements</h1><p className="mt-2 text-sm text-bone-400">Les rendez-vous qui font vivre le campus.</p></header>{error&&<p className="rounded-xl border border-red-500/30 p-4 text-sm text-red-300">{error}</p>}{!activeEvent&&upcoming.length===0&&<div className="rounded-2xl border border-gold-500/20 bg-ink-900/60 p-8 text-center"><span className="text-4xl">📅</span><h2 className="mt-4 text-xl font-semibold text-bone-100">Pas d’événement en cours</h2><p className="mt-2 text-sm text-bone-400">Aucun événement n’est actuellement programmé. Revenez prochainement !</p></div>}{activeEvent&&card(activeEvent,true)}{upcoming.length>0&&<section><h2 className="mb-4 text-xl font-semibold text-gold-300">À venir</h2><div className="space-y-4">{upcoming.map(event=>card(event))}</div></section>}{archives.length>0&&<section><h2 className="mb-4 text-xl font-semibold text-gold-300">Archives</h2><div className="space-y-4">{archives.map(event=>card(event,true))}</div></section>}</section>;
}