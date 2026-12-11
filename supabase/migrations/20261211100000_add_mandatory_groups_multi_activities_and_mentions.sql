alter table public.characters
  add column if not exists extracurricular_activities text[] not null default '{}',
  add column if not exists sonority text;

update public.characters
set extracurricular_activities = case
  when extracurricular_activity is null or extracurricular_activity = 'Aucune activité' then '{}'
  else array[extracurricular_activity]
end
where cardinality(extracurricular_activities) = 0 and extracurricular_activity is not null;

update public.characters set sonority = housing
where sonority is null and housing in ('Kappa Gold','Alpha King','Omega Crow');

alter table public.group_conversations
  add column if not exists group_type text not null default 'personal',
  add column if not exists category_key text,
  add column if not exists image_url text,
  add column if not exists last_message_at timestamptz;
alter table public.group_conversations drop constraint if exists group_conversations_group_type_check;
alter table public.group_conversations add constraint group_conversations_group_type_check check (group_type in ('personal','mandatory'));
create unique index if not exists group_conversations_mandatory_category_uidx on public.group_conversations(group_type,category_key) where group_type='mandatory';
alter table public.group_messages add column if not exists mentioned_character_ids uuid[] not null default '{}';

create table if not exists public.group_conversation_reads (
  group_id uuid not null references public.group_conversations(id) on delete cascade,
  character_id uuid not null references public.characters(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key(group_id,character_id)
);
alter table public.group_conversation_reads enable row level security;
drop policy if exists "Characters can read own group read markers" on public.group_conversation_reads;
create policy "Characters can read own group read markers" on public.group_conversation_reads for select using (public.is_admin() or character_id=public.current_active_character_id());
drop policy if exists "Characters can update own group read markers" on public.group_conversation_reads;
create policy "Characters can update own group read markers" on public.group_conversation_reads for insert with check (public.is_admin() or character_id=public.current_active_character_id());
drop policy if exists "Characters can change own group read markers" on public.group_conversation_reads;
create policy "Characters can change own group read markers" on public.group_conversation_reads for update using (public.is_admin() or character_id=public.current_active_character_id()) with check (public.is_admin() or character_id=public.current_active_character_id());

create or replace function public.sync_sterling_mandatory_groups()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_creator uuid; v_activity text;
begin
 select id into v_creator from public.characters where status='approved' order by created_at,id limit 1;
 if v_creator is null then v_creator := case when TG_OP='DELETE' then null else NEW.id end; end if;
 if v_creator is not null then
  insert into public.group_conversations(name,created_by_character_id,group_type,category_key,image_url)
  values ('Tous les étudiants',v_creator,'mandatory','students','/group-logos/students.svg'),
   ('Membres du personnel',v_creator,'mandatory','staff','/group-logos/staff.svg'),
   ('Kappa Gold',v_creator,'mandatory','sonority:kappa-gold','/group-logos/kappa-gold.png'),
   ('Alpha King',v_creator,'mandatory','sonority:alpha-king','/group-logos/alpha-king.png'),
   ('Omega Crow',v_creator,'mandatory','sonority:omega-crow','/group-logos/omega-crow.png')
  on conflict (group_type,category_key) where group_type='mandatory' do update set name=excluded.name,image_url=excluded.image_url;
  for v_activity in select distinct unnest(c.extracurricular_activities) from public.characters c where c.character_type='Étudiant(e)' and c.status='approved'
  loop
   insert into public.group_conversations(name,created_by_character_id,group_type,category_key,image_url)
   values(v_activity,v_creator,'mandatory','activity:'||v_activity,'/group-logos/activity.svg')
   on conflict (group_type,category_key) where group_type='mandatory' do update set name=excluded.name;
  end loop;
  delete from public.group_conversation_members m using public.group_conversations g where m.group_id=g.id and g.group_type='mandatory';
  insert into public.group_conversation_members(group_id,character_id)
  select g.id,c.id from public.group_conversations g join public.characters c on c.status='approved'
  where g.group_type='mandatory' and (
   (g.category_key='students' and c.character_type='Étudiant(e)')
   or (g.category_key='staff' and c.character_type='Membre du personnel')
   or (g.category_key like 'activity:%' and c.character_type='Étudiant(e)' and exists(select 1 from unnest(c.extracurricular_activities) a where g.category_key='activity:'||a))
   or (g.category_key='sonority:kappa-gold' and c.sonority='Kappa Gold')
   or (g.category_key='sonority:alpha-king' and c.sonority='Alpha King')
   or (g.category_key='sonority:omega-crow' and c.sonority='Omega Crow')
  ) on conflict do nothing;
 end if;
 return case when TG_OP='DELETE' then OLD else NEW end;
end; $$;

drop trigger if exists sync_sterling_mandatory_groups_trigger on public.characters;
create trigger sync_sterling_mandatory_groups_trigger after insert or update or delete on public.characters for each row execute function public.sync_sterling_mandatory_groups();

create or replace function public.notify_group_message_members()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_group_name text;
begin
 select name into v_group_name from public.group_conversations where id=NEW.group_id;
 update public.group_conversations set last_message_at=NEW.created_at where id=NEW.group_id;
 insert into public.notifications(recipient_character_id,source_app,notification_type,title,body,related_id,actor_character_id,is_read)
 select m.character_id,'messages',
  case when m.character_id=any(NEW.mentioned_character_ids) then 'group_mention' else 'group_message' end,
  case when m.character_id=any(NEW.mentioned_character_ids) then 'Vous avez été mentionné(e)' else 'Nouveau message' end,
  case when m.character_id=any(NEW.mentioned_character_ids) then 'Vous avez été mentionné(e) dans '||coalesce(v_group_name,'un groupe') else 'Nouveau message dans '||coalesce(v_group_name,'un groupe') end,
  NEW.group_id,NEW.sender_character_id,false
 from public.group_conversation_members m where m.group_id=NEW.group_id and m.character_id<>NEW.sender_character_id;
 return NEW;
end; $$;
drop trigger if exists notify_group_message_members_trigger on public.group_messages;
create trigger notify_group_message_members_trigger after insert on public.group_messages for each row execute function public.notify_group_message_members();

create or replace function public.admin_update_character(
 p_character_id uuid,p_name text,p_first_name text,p_age integer,p_character_type text,
 p_course_position text,p_housing text,p_extracurricular_activity text,p_study_program text,
 p_university_responsibility text,p_staff_job text,p_extracurricular_activities text[],p_sonority text
)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'Accès réservé à l’administration.'; end if;
 update public.characters set name=p_name,first_name=p_first_name,age=p_age,character_type=p_character_type,
 course_position=null,housing=p_housing,extracurricular_activity=p_extracurricular_activity,
 extracurricular_activities=coalesce(p_extracurricular_activities,'{}'),sonority=p_sonority,
 study_program=p_study_program,university_responsibility=p_university_responsibility,staff_job=p_staff_job
 where id=p_character_id;
 if not found then raise exception 'Personnage introuvable.'; end if;
end; $$;

update public.characters set extracurricular_activities=extracurricular_activities
where id=(select id from public.characters order by created_at limit 1);
