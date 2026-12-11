CREATE OR REPLACE FUNCTION public.can_submit_scoop_secret(p_character_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.characters AS c
    JOIN public.players AS p ON p.id = c.player_id
    WHERE c.id = p_character_id
      AND c.player_id = (SELECT auth.uid())
      AND p.registration_status = 'approved'
  );
$$;

REVOKE ALL ON FUNCTION public.can_submit_scoop_secret(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_submit_scoop_secret(uuid) TO authenticated;

DROP POLICY IF EXISTS "Players can submit secrets" ON public.scoop_submissions;

CREATE POLICY "Players can submit secrets"
ON public.scoop_submissions
FOR INSERT
TO authenticated
WITH CHECK (
  submission_source IN ('character', 'player')
  AND public.can_submit_scoop_secret(character_id)
);
