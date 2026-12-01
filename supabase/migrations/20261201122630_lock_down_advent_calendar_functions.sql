-- Verrouille explicitement les fonctions internes du calendrier de l'Avent
revoke all on function public.set_advent_display_name() from public, anon, authenticated;
revoke all on function public.can_view_advent_day(smallint) from public, anon, authenticated;
grant execute on function public.can_view_advent_day(smallint) to authenticated;
revoke all on function public.submit_advent_answer(smallint, text) from public, anon, authenticated;
grant execute on function public.submit_advent_answer(smallint, text) to authenticated;
revoke all on function public.claim_advent_new_year_message() from public, anon, authenticated;
grant execute on function public.claim_advent_new_year_message() to authenticated;