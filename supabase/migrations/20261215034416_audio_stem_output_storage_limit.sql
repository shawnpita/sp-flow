-- Allow larger lossless WAV stems while keeping the source upload capped at 50 MB in the client.
update storage.buckets
set file_size_limit = 104857600
where id = 'sp-audio-stems';
