DROP POLICY IF EXISTS "Players can submit secrets" ON public.scoop_submissions;

CREATE POLICY "Players can submit secrets"
ON public.scoop_submissions
FOR INSERT
TO authenticated
WITH CHECK (
  submission_source IN ('character', 'player')
  AND EXISTS (
    SELECT 1
    FROM public.characters AS c
    WHERE c.id = character_id
      AND c.player_id = (SELECT auth.uid())
  )
  AND public.is_approved_character_owner((SELECT auth.uid()))
);
