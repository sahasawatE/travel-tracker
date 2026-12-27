-- The hosted project has a CDN before its storage server. Before every load it asks for object.get_authenticated_info, in the name of the person, and without an answer to that no photo comes.
-- Seen in the logs only: the local stack has no CDN. The rule of who may see a file is as before.
alter policy "photos: who reads the trip" on storage.objects
  using (bucket_id = 'photos' and storage.allow_any_operation(array['object.get_authenticated', 'object.get_authenticated_info', 'object.delete_many']) and private.photo_of(name) is not null);
