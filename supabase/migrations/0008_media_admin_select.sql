-- Storage only lets you delete a picture you're also allowed to look up. Let the admin look up
-- pictures in the media bucket (fans still view them by their public links; nobody else can list them),
-- so replacing a cover deletes the old file.
create policy media_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'media' and (select private.is_admin()));
