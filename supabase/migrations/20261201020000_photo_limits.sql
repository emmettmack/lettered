-- Profile photos: up to 10 MB each, images only. A high-quality phone photo is 2-8 MB.
-- The app also compresses on the phone, so most uploads are 1-3 MB.
update storage.buckets
set file_size_limit = 10485760,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'photos';
