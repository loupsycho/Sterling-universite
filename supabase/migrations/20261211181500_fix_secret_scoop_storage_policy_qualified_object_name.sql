DROP POLICY IF EXISTS scoop_private_upload ON storage.objects;
DROP POLICY IF EXISTS scoop_private_read ON storage.objects;
DROP POLICY IF EXISTS scoop_private_update ON storage.objects;
DROP POLICY IF EXISTS scoop_private_delete ON storage.objects;

CREATE POLICY scoop_private_upload
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'secret-scoop-private'
  AND EXISTS (
    SELECT 1
    FROM public.characters c
    JOIN public.players p ON p.id = c.player_id
    WHERE c.id::text = (storage.foldername(objects.name))[1]
      AND c.player_id = (SELECT auth.uid())
      AND p.registration_status = 'approved'
  )
);

CREATE POLICY scoop_private_read
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'secret-scoop-private'
  AND (
    public.is_scoop_admin()
    OR EXISTS (
      SELECT 1 FROM public.characters c
      WHERE c.id::text = (storage.foldername(objects.name))[1]
        AND c.player_id = (SELECT auth.uid())
    )
  )
);

CREATE POLICY scoop_private_update
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'secret-scoop-private'
  AND (
    public.is_scoop_admin()
    OR EXISTS (
      SELECT 1 FROM public.characters c
      WHERE c.id::text = (storage.foldername(objects.name))[1]
        AND c.player_id = (SELECT auth.uid())
    )
  )
)
WITH CHECK (
  bucket_id = 'secret-scoop-private'
  AND (
    public.is_scoop_admin()
    OR EXISTS (
      SELECT 1 FROM public.characters c
      WHERE c.id::text = (storage.foldername(objects.name))[1]
        AND c.player_id = (SELECT auth.uid())
    )
  )
);

CREATE POLICY scoop_private_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'secret-scoop-private'
  AND (
    public.is_scoop_admin()
    OR EXISTS (
      SELECT 1 FROM public.characters c
      WHERE c.id::text = (storage.foldername(objects.name))[1]
        AND c.player_id = (SELECT auth.uid())
    )
  )
);
